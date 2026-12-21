// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Subset of Chainlink's KeystoneForwarder / MockKeystoneForwarder used by the relay.
interface IKeystoneForwarderLike {
    struct TransmissionInfo {
        bytes32 transmissionId;
        uint8 state;
        address transmitter;
        bool invalidReceiver;
        bool success;
        uint80 gasLimit;
    }

    function report(address receiver, bytes calldata rawReport, bytes calldata reportContext, bytes[] calldata signatures) external;

    function getTransmissionInfo(address receiver, bytes32 workflowExecutionId, bytes2 reportId)
        external
        view
        returns (TransmissionInfo memory);
}

/// @title ReportRelay
/// @notice Pushes a CRE-format report through the Chainlink forwarder and REVERTS if the receiver did not
///         accept it. The forwarder itself swallows receiver failures (it only emits ReportProcessed(false)),
///         which makes wallet gas estimation pick a limit that is too low. Reverting here makes every
///         estimator (MetaMask, smart accounts, viem) find the real gas the receiver needs.
contract ReportRelay {
    error ReportNotDelivered(uint8 state, bool invalidReceiver);

    function relay(address forwarder, address receiver, bytes calldata rawReport, bytes calldata reportContext) external {
        IKeystoneForwarderLike(forwarder).report(receiver, rawReport, reportContext, new bytes[](0));
        bytes32 executionId = bytes32(rawReport[1:33]);
        bytes2 reportId = bytes2(rawReport[107:109]);
        IKeystoneForwarderLike.TransmissionInfo memory t =
            IKeystoneForwarderLike(forwarder).getTransmissionInfo(receiver, executionId, reportId);
        if (!t.success) revert ReportNotDelivered(t.state, t.invalidReceiver);
    }
}
