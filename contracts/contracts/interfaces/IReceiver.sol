// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal copy of Chainlink CRE / Keystone IReceiver.
/// The Chainlink KeystoneForwarder calls onReport() with a DON-signed workflow report.
interface IERC165Like {
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}

interface IReceiver is IERC165Like {
    function onReport(bytes calldata metadata, bytes calldata report) external;
}
