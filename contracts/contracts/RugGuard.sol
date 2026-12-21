// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {LongToOracle} from "./LongToOracle.sol";

/// @title RugGuard (Idea #3)
/// @notice Pre-trade guard for AI agents: a trade into a long-tail token only goes through if the
///         consensus-verified risk data from LongToOracle is fresh and below the agent's risk budget.
///         Agents route swaps through `guardedCall`, so a hallucinating / compromised agent cannot
///         ape into a honeypot even if its offchain logic is wrong.
contract RugGuard {
    LongToOracle public immutable oracle;
    address public owner;

    uint16 public maxRiskScore = 60;        // reject if riskScore > this
    uint256 public minLiquidityUsd = 50_000;// reject if top-pool liquidity below this
    uint256 public maxStaleness = 1 hours;  // reject if data older than this
    uint32 public blockingFlags;            // any of these flags => hard reject (e.g. HONEYPOT)

    event PolicyUpdated(uint16 maxRiskScore, uint256 minLiquidityUsd, uint256 maxStaleness, uint32 blockingFlags);
    event TradeAllowed(address indexed agent, address indexed token, address target, uint16 riskScore);

    error NotOwner();
    error TradeBlocked(address token, string reason);
    error CallFailed(bytes returnData);

    constructor(LongToOracle _oracle, uint32 _blockingFlags) {
        oracle = _oracle;
        owner = msg.sender;
        blockingFlags = _blockingFlags;
    }

    function setPolicy(uint16 _maxRisk, uint256 _minLiq, uint256 _maxStale, uint32 _blocking) external {
        if (msg.sender != owner) revert NotOwner();
        (maxRiskScore, minLiquidityUsd, maxStaleness, blockingFlags) = (_maxRisk, _minLiq, _maxStale, _blocking);
        emit PolicyUpdated(_maxRisk, _minLiq, _maxStale, _blocking);
    }

    /// @notice View check — agents can simulate before sending a tx.
    function check(address token) public view returns (bool ok, string memory reason) {
        LongToOracle.TokenUpdate memory u;
        try oracle.latest(token) returns (LongToOracle.TokenUpdate memory x) {
            u = x;
        } catch {
            return (false, "NO_DATA");
        }
        if (block.timestamp > u.observedAt + maxStaleness) return (false, "STALE_DATA");
        if (u.riskFlags & blockingFlags != 0) return (false, "BLOCKING_FLAG");
        if (u.riskScore > maxRiskScore) return (false, "RISK_TOO_HIGH");
        if (u.liquidityUsd < minLiquidityUsd) return (false, "LOW_LIQUIDITY");
        return (true, "OK");
    }

    /// @notice Executes `data` on `target` (e.g. a DEX router swap) only if `token` passes the guard.
    function guardedCall(address token, address target, bytes calldata data) external payable returns (bytes memory) {
        (bool ok, string memory reason) = check(token);
        if (!ok) revert TradeBlocked(token, reason);
        (bool success, bytes memory ret) = target.call{value: msg.value}(data);
        if (!success) revert CallFailed(ret);
        emit TradeAllowed(msg.sender, token, target, oracle.latest(token).riskScore);
        return ret;
    }
}
