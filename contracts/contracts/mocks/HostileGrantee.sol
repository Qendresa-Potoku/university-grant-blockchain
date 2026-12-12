// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {GrantApplicationRegistry} from "../GrantApplicationRegistry.sol";
import {GrantManagement} from "../GrantManagement.sol";

/// Test only: a grantee contract that misbehaves when it receives a payment.
contract HostileGrantee {
    enum Behaviour {
        Accept,
        Reject,
        Reenter
    }

    Behaviour public behaviour;
    uint256 public attempts;
    /// Error returned by the nested call; empty if it succeeded.
    bytes public reentryError;

    function setBehaviour(Behaviour next) external {
        behaviour = next;
    }

    function submitTo(GrantApplicationRegistry registry, uint256 callId, bytes32 documentHash, uint256 amount) external {
        registry.submitApplication(callId, "Hostile project", "offchain://hostile", documentHash, amount);
    }

    receive() external payable {
        require(behaviour != Behaviour.Reject, "Payment refused");
        if (behaviour == Behaviour.Reenter && attempts == 0) {
            attempts++;
            // Ask for the stage that is being paid right now.
            try GrantManagement(payable(msg.sender)).releaseStage(1, 0) {} catch (bytes memory reason) {
                reentryError = reason;
            }
        }
    }
}
