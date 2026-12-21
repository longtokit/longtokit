// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IReceiver, IERC165Like} from "./interfaces/IReceiver.sol";

/// @title LongToOracle (Idea #1)
/// @notice Self-serve price + risk oracle for long-tail tokens that have no official Chainlink Data Feed.
///         A Chainlink CRE workflow fetches CoinGecko onchain (GeckoTerminal) data on every node, reaches
///         consensus (median per field) and delivers a signed report through the Chainlink Forwarder.
/// @dev Report payload: abi.encode(TokenUpdate[]).
contract LongToOracle is IReceiver {
    struct TokenUpdate {
        address token;        // token address on the source network (as seen by CoinGecko)
        uint256 priceUsdE8;    // token price in USD, 8 decimals (same scale as Chainlink USD feeds)
        uint256 priceNativeE18;// token price in the chain's native asset (e.g. ETH), 18 decimals
        uint256 liquidityUsd;  // USD liquidity of the top pool (whole dollars)
        uint256 volume24hUsd;  // 24h volume (whole dollars)
        uint16 riskScore;      // 0 (safe) .. 100 (very risky), computed by LongToKit risk model
        uint32 riskFlags;      // bitmask of triggered risk rules (see core/risk.ts)
        uint64 observedAt;     // unix seconds of the observation
    }

    /// @dev Packed storage: 2 slots per token. New storage slots are expensive on Sepolia (state gas),
    ///      so we store 2 instead of 7 and avoid a separate "tracked" mapping.
    struct Packed {
        uint128 priceUsdE8;
        uint128 priceNativeE18;
        uint80 liquidityUsd;
        uint80 volume24hUsd;
        uint16 riskScore;
        uint32 riskFlags;
        uint40 observedAt;
    }

    address public owner;
    address public forwarder; // Chainlink KeystoneForwarder (or MockForwarder for `cre workflow simulate`)
    mapping(address => Packed) private s_latest;
    address[] public trackedTokens;

    event ForwarderUpdated(address forwarder);
    event TokenUpdated(address indexed token, uint256 priceUsdE8, uint16 riskScore, uint32 riskFlags, uint64 observedAt);

    error NotOwner();
    error NotForwarder(address sender);
    error UnknownToken(address token);

    constructor(address _forwarder) {
        owner = msg.sender;
        forwarder = _forwarder;
    }

    function setForwarder(address _forwarder) external {
        if (msg.sender != owner) revert NotOwner();
        forwarder = _forwarder;
        emit ForwarderUpdated(_forwarder);
    }

    /// @inheritdoc IReceiver
    function onReport(bytes calldata, bytes calldata report) external override {
        if (msg.sender != forwarder) revert NotForwarder(msg.sender);
        TokenUpdate[] memory updates = abi.decode(report, (TokenUpdate[]));
        for (uint256 i = 0; i < updates.length; i++) {
            TokenUpdate memory u = updates[i];
            Packed storage p = s_latest[u.token];
            uint40 prev = p.observedAt;
            // discard stale / out-of-order observations
            if (u.observedAt <= prev) continue;
            if (prev == 0) trackedTokens.push(u.token);
            s_latest[u.token] = Packed({
                priceUsdE8: _u128(u.priceUsdE8),
                priceNativeE18: _u128(u.priceNativeE18),
                liquidityUsd: _u80(u.liquidityUsd),
                volume24hUsd: _u80(u.volume24hUsd),
                riskScore: u.riskScore,
                riskFlags: u.riskFlags,
                observedAt: uint40(u.observedAt)
            });
            emit TokenUpdated(u.token, u.priceUsdE8, u.riskScore, u.riskFlags, u.observedAt);
        }
    }

    function latest(address token) public view returns (TokenUpdate memory u) {
        Packed memory p = s_latest[token];
        if (p.observedAt == 0) revert UnknownToken(token);
        u = TokenUpdate({
            token: token,
            priceUsdE8: p.priceUsdE8,
            priceNativeE18: p.priceNativeE18,
            liquidityUsd: p.liquidityUsd,
            volume24hUsd: p.volume24hUsd,
            riskScore: p.riskScore,
            riskFlags: p.riskFlags,
            observedAt: p.observedAt
        });
    }

    function _u128(uint256 v) private pure returns (uint128) {
        return v > type(uint128).max ? type(uint128).max : uint128(v);
    }

    function _u80(uint256 v) private pure returns (uint80) {
        return v > type(uint80).max ? type(uint80).max : uint80(v);
    }

    /// @notice AggregatorV3-style getter so existing DeFi code can read long-tail prices the familiar way.
    function latestRoundData(address token)
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        TokenUpdate memory u = latest(token);
        return (uint80(u.observedAt), int256(u.priceUsdE8), u.observedAt, u.observedAt, uint80(u.observedAt));
    }

    function decimals() external pure returns (uint8) {
        return 8;
    }

    function trackedCount() external view returns (uint256) {
        return trackedTokens.length;
    }

    function supportsInterface(bytes4 interfaceId) external pure override returns (bool) {
        return interfaceId == type(IReceiver).interfaceId || interfaceId == type(IERC165Like).interfaceId;
    }
}
