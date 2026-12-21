// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VRFConsumerBaseV2Plus} from "@chainlink/contracts/src/v0.8/vrf/dev/VRFConsumerBaseV2Plus.sol";
import {VRFV2PlusClient} from "@chainlink/contracts/src/v0.8/vrf/dev/libraries/VRFV2PlusClient.sol";

/// @title FairAirdrop (Idea #8) — public, self-service
/// @dev Anyone can create a round for their community and request the draw. The caller pays the Chainlink VRF
///      cost by sending `drawFee` (native ETH), which is forwarded straight into the shared VRF subscription.
/// @notice Provably fair winner selection for long-tail token communities.
///         1) LongToKit agent builds the eligible list offchain from CoinGecko onchain data
///            (holders, traders, volume) and commits it here (+ the dataset hash for auditability).
///         2) Chainlink VRF v2.5 provides verifiable randomness.
///         3) Winners are drawn onchain with a partial Fisher–Yates shuffle (no duplicates).
contract FairAirdrop is VRFConsumerBaseV2Plus {
    struct Round {
        address creator;
        bytes32 datasetHash;   // keccak256 of the offchain eligibility dataset (CoinGecko snapshot)
        address[] eligible;
        address[] winners;
        uint32 numWinners;
        uint256 requestId;
        uint256 randomWord;
        bool fulfilled;
    }

    bytes32 public keyHash;
    uint256 public subscriptionId;
    uint32 public callbackGasLimit = 2_500_000;
    uint256 public drawFee = 0.003 ether;
    uint256 public constant MAX_ELIGIBLE = 100;
    uint16 public requestConfirmations = 3;
    bool public payInNative;

    uint256 public roundCount;
    mapping(uint256 => Round) private s_rounds;
    mapping(uint256 => uint256) public requestToRound;

    event RoundCreated(uint256 indexed roundId, bytes32 datasetHash, uint256 eligibleCount, uint32 numWinners);
    event RoundCreatedBy(uint256 indexed roundId, address indexed creator);
    event DrawRequested(uint256 indexed roundId, uint256 requestId);
    event WinnersDrawn(uint256 indexed roundId, address[] winners, uint256 randomWord);

    error InvalidRound();
    error AlreadyRequested();
    error TooManyWinners();
    error TooManyEligible();
    error NotRoundCreator();
    error FeeTooLow(uint256 required);

    constructor(address coordinator, bytes32 _keyHash, uint256 _subId, bool _payInNative)
        VRFConsumerBaseV2Plus(coordinator)
    {
        keyHash = _keyHash;
        subscriptionId = _subId;
        payInNative = _payInNative;
    }

    function setVrfConfig(bytes32 _keyHash, uint256 _subId, uint32 _gasLimit, uint16 _confirmations, bool _native)
        external
        onlyOwner
    {
        (keyHash, subscriptionId, callbackGasLimit, requestConfirmations, payInNative) =
            (_keyHash, _subId, _gasLimit, _confirmations, _native);
    }

    function setDrawFee(uint256 fee) external onlyOwner {
        drawFee = fee;
    }

    function createRound(bytes32 datasetHash, address[] calldata eligible, uint32 numWinners)
        external
        returns (uint256 roundId)
    {
        if (numWinners == 0 || numWinners > eligible.length) revert TooManyWinners();
        if (eligible.length > MAX_ELIGIBLE) revert TooManyEligible();
        roundId = ++roundCount;
        Round storage r = s_rounds[roundId];
        r.creator = msg.sender;
        r.datasetHash = datasetHash;
        r.eligible = eligible;
        r.numWinners = numWinners;
        emit RoundCreated(roundId, datasetHash, eligible.length, numWinners);
        emit RoundCreatedBy(roundId, msg.sender);
    }

    function requestDraw(uint256 roundId) external payable returns (uint256 requestId) {
        Round storage r = s_rounds[roundId];
        if (r.numWinners == 0) revert InvalidRound();
        if (msg.sender != r.creator && msg.sender != owner()) revert NotRoundCreator();
        if (r.requestId != 0) revert AlreadyRequested();
        if (msg.value < drawFee) revert FeeTooLow(drawFee);
        // the requester pays for their own randomness: top up the shared VRF subscription
        if (msg.value > 0) s_vrfCoordinator.fundSubscriptionWithNative{value: msg.value}(subscriptionId);
        requestId = s_vrfCoordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subscriptionId,
                requestConfirmations: requestConfirmations,
                callbackGasLimit: callbackGasLimit,
                numWords: 1,
                extraArgs: VRFV2PlusClient._argsToBytes(VRFV2PlusClient.ExtraArgsV1({nativePayment: payInNative}))
            })
        );
        r.requestId = requestId;
        requestToRound[requestId] = roundId;
        emit DrawRequested(roundId, requestId);
    }

    function fulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) internal override {
        uint256 roundId = requestToRound[requestId];
        Round storage r = s_rounds[roundId];
        if (roundId == 0 || r.fulfilled) return;
        r.fulfilled = true;
        r.randomWord = randomWords[0];

        address[] memory pool = r.eligible; // copy to memory and shuffle in place
        uint256 n = pool.length;
        for (uint256 i = 0; i < r.numWinners; i++) {
            uint256 j = i + (uint256(keccak256(abi.encode(randomWords[0], i))) % (n - i));
            (pool[i], pool[j]) = (pool[j], pool[i]);
            r.winners.push(pool[i]);
        }
        emit WinnersDrawn(roundId, r.winners, randomWords[0]);
    }

    function getRound(uint256 roundId)
        external
        view
        returns (bytes32 datasetHash, uint256 eligibleCount, uint32 numWinners, bool fulfilled, address[] memory winners)
    {
        Round storage r = s_rounds[roundId];
        return (r.datasetHash, r.eligible.length, r.numWinners, r.fulfilled, r.winners);
    }

    function creatorOf(uint256 roundId) external view returns (address) {
        return s_rounds[roundId].creator;
    }
}
