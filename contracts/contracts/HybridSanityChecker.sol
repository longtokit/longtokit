// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";
import {LongToOracle} from "./LongToOracle.sol";

/// @title HybridSanityChecker (Idea #6)
/// @notice Cross-checks a long-tail token's USD price against an independent path:
///         token/ETH pool price (CoinGecko onchain, via LongToOracle)  x  ETH/USD (official Chainlink Data Feed).
///         A large gap means the pool is being manipulated, the quote asset is depegging, or the data is broken.
contract HybridSanityChecker {
    LongToOracle public immutable oracle;
    AggregatorV3Interface public immutable nativeUsdFeed; // Chainlink ETH/USD
    uint256 public immutable maxDeviationBps;
    uint256 public immutable maxFeedStaleness;

    error StaleChainlinkFeed(uint256 updatedAt);
    error BadChainlinkAnswer(int256 answer);

    constructor(LongToOracle _oracle, AggregatorV3Interface _feed, uint256 _maxDeviationBps, uint256 _maxFeedStaleness) {
        oracle = _oracle;
        nativeUsdFeed = _feed;
        maxDeviationBps = _maxDeviationBps;
        maxFeedStaleness = _maxFeedStaleness;
    }

    /// @return reportedUsdE8 price reported by CoinGecko (USD path)
    /// @return impliedUsdE8 priceNative * Chainlink ETH/USD (independent path)
    /// @return deviationBps |reported - implied| / implied, in basis points
    /// @return ok deviation within threshold
    function check(address token)
        public
        view
        returns (uint256 reportedUsdE8, uint256 impliedUsdE8, uint256 deviationBps, bool ok)
    {
        LongToOracle.TokenUpdate memory u = oracle.latest(token);
        (, int256 answer,, uint256 updatedAt,) = nativeUsdFeed.latestRoundData();
        if (answer <= 0) revert BadChainlinkAnswer(answer);
        if (block.timestamp > updatedAt + maxFeedStaleness) revert StaleChainlinkFeed(updatedAt);

        uint8 feedDecimals = nativeUsdFeed.decimals();
        // implied (8 dec) = priceNative(18 dec) * answer(feedDecimals) / 10^(18 + feedDecimals - 8)
        impliedUsdE8 = (u.priceNativeE18 * uint256(answer)) / (10 ** (18 + uint256(feedDecimals) - 8));
        reportedUsdE8 = u.priceUsdE8;
        if (impliedUsdE8 == 0) return (reportedUsdE8, 0, type(uint256).max, false);
        uint256 diff = reportedUsdE8 > impliedUsdE8 ? reportedUsdE8 - impliedUsdE8 : impliedUsdE8 - reportedUsdE8;
        deviationBps = (diff * 10_000) / impliedUsdE8;
        ok = deviationBps <= maxDeviationBps;
    }

    /// @notice Revert-style helper for integrators: use the price only if both paths agree.
    function safePriceUsdE8(address token) external view returns (uint256) {
        (uint256 reported,, uint256 dev, bool ok) = check(token);
        require(ok, string.concat("PRICE_DEVIATION_BPS:", _toString(dev)));
        return reported;
    }

    function _toString(uint256 v) private pure returns (string memory) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) len++;
        bytes memory b = new bytes(len);
        while (v != 0) {
            b[--len] = bytes1(uint8(48 + (v % 10)));
            v /= 10;
        }
        return string(b);
    }
}
