// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VRFV2PlusClient} from "@chainlink/contracts/src/v0.8/vrf/dev/libraries/VRFV2PlusClient.sol";

/// @dev Test-only mocks (local network). Testnet deploys use the real Chainlink contracts.
contract MockAggregator {
    uint8 public decimals;
    int256 public answer;
    uint256 public updatedAt;

    constructor(uint8 _decimals, int256 _answer) {
        decimals = _decimals;
        answer = _answer;
        updatedAt = block.timestamp;
    }

    function setAnswer(int256 _answer) external {
        answer = _answer;
        updatedAt = block.timestamp;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

interface IRawFulfill {
    function rawFulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) external;
}

contract MockVRFCoordinator {
    uint256 public nextId = 1;
    uint256 public nextSub = 1;
    mapping(uint256 => address) public consumerOf;
    mapping(uint256 => uint256) public nativeBalance;
    event SubscriptionCreated(uint256 indexed subId, address owner);

    function createSubscription() external returns (uint256 subId) {
        subId = nextSub++;
        emit SubscriptionCreated(subId, msg.sender);
    }

    function fundSubscriptionWithNative(uint256 subId) external payable {
        nativeBalance[subId] += msg.value;
    }

    function addConsumer(uint256, address) external {}

    function requestRandomWords(VRFV2PlusClient.RandomWordsRequest calldata) external returns (uint256 id) {
        id = nextId++;
        consumerOf[id] = msg.sender;
    }

    function fulfill(uint256 id, uint256 word) external {
        uint256[] memory words = new uint256[](1);
        words[0] = word;
        IRawFulfill(consumerOf[id]).rawFulfillRandomWords(id, words);
    }
}

/// @dev Stand-in for a DEX router in tests.
contract MockRouter {
    event Swapped(address token, uint256 amount);

    function swap(address token, uint256 amount) external payable returns (uint256) {
        emit Swapped(token, amount);
        return amount * 2;
    }
}

interface IReceiverLike {
    function onReport(bytes calldata metadata, bytes calldata report) external;
    function supportsInterface(bytes4) external view returns (bool);
}

/// @dev Local stand-in for Chainlink's MockKeystoneForwarder: same raw-report layout and routing
///      as KeystoneForwarder.report(), minus DON signature verification.
contract MockKeystoneForwarderLike {
    uint256 internal constant METADATA_LENGTH = 109;
    uint256 internal constant FORWARDER_METADATA_LENGTH = 45;
    mapping(bytes32 => bool) public done;
    struct TransmissionInfo { bytes32 transmissionId; uint8 state; address transmitter; bool invalidReceiver; bool success; uint80 gasLimit; }
    mapping(bytes32 => TransmissionInfo) internal s_info;

    function getTransmissionInfo(address receiver, bytes32 executionId, bytes2 reportId) external view returns (TransmissionInfo memory) {
        return s_info[keccak256(bytes.concat(bytes20(uint160(receiver)), executionId, reportId))];
    }
    event ReportProcessed(address indexed receiver, bytes32 indexed workflowExecutionId, bytes2 indexed reportId, bool result);
    error InvalidReport();
    error AlreadyAttempted(bytes32 transmissionId);

    function report(address receiver, bytes calldata rawReport, bytes calldata, bytes[] calldata) external {
        if (rawReport.length < METADATA_LENGTH) revert InvalidReport();
        bytes memory r = rawReport;
        bytes32 executionId;
        bytes2 reportId;
        assembly {
            executionId := mload(add(r, 33))
            reportId := mload(add(r, 139))
        }
        bytes32 tid = keccak256(bytes.concat(bytes20(uint160(receiver)), executionId, reportId));
        if (done[tid]) revert AlreadyAttempted(tid);
        bool ok;
        if (IReceiverLike(receiver).supportsInterface(0x805f2132)) {
            (ok, ) = receiver.call(abi.encodeCall(IReceiverLike.onReport, (rawReport[FORWARDER_METADATA_LENGTH:METADATA_LENGTH], rawReport[METADATA_LENGTH:])));
        }
        if (ok) done[tid] = true;
        s_info[tid] = TransmissionInfo(tid, ok ? 1 : 3, msg.sender, false, ok, uint80(gasleft()));
        emit ReportProcessed(receiver, executionId, reportId, ok);
    }
}
