// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEbool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract AttendanceProof is ZamaEthereumConfig {
    struct Session {
        bytes32 courseId;
        address instructor;
        bytes32 policyHash; // optional: hash of geofence/time policy or params commitment
        bool exists;
    }

    event SessionCreated(bytes32 indexed sessionId, bytes32 indexed courseId, address indexed instructor, bytes32 policyHash);
    event AttendanceSubmitted(bytes32 indexed sessionId, address indexed student);
    event AggregateUpdated(bytes32 indexed sessionId);

    mapping(bytes32 => Session) public sessions;
    mapping(bytes32 => mapping(address => ebool)) private encryptedAttendance;
    mapping(bytes32 => mapping(address => bool)) private hasSubmitted; // plaintext guard for idempotency
    mapping(bytes32 => euint64) private encryptedAttendanceCount;

    modifier onlyInstructor(bytes32 sessionId) {
        require(sessions[sessionId].exists, "Session not found");
        require(sessions[sessionId].instructor == msg.sender, "Not instructor");
        _;
    }

    function createSession(
        bytes32 sessionId,
        bytes32 courseId,
        bytes32 policyHash
    ) external {
        require(!sessions[sessionId].exists, "Session exists");
        sessions[sessionId] = Session({
            courseId: courseId,
            instructor: msg.sender,
            policyHash: policyHash,
            exists: true
        });

        // initialize encrypted count to zero
        euint64 zero = FHE.asEuint64(0);
        encryptedAttendanceCount[sessionId] = zero;
        FHE.allowThis(encryptedAttendanceCount[sessionId]);
        FHE.allow(encryptedAttendanceCount[sessionId], msg.sender);

        emit SessionCreated(sessionId, courseId, msg.sender, policyHash);
    }

    function submitAttendance(
        bytes32 sessionId,
        externalEbool encInArea,
        externalEbool encInTime,
        bytes calldata inputProof
    ) external {
        require(sessions[sessionId].exists, "Session not found");
        require(!hasSubmitted[sessionId][msg.sender], "Already submitted");

        // Import encrypted inputs
        ebool isInArea = FHE.fromExternal(encInArea, inputProof);
        ebool isInTime = FHE.fromExternal(encInTime, inputProof);

        // eligible = isInArea && isInTime
        ebool eligible = FHE.and(isInArea, isInTime);

        // Store personal encrypted attendance
        encryptedAttendance[sessionId][msg.sender] = eligible;
        FHE.allowThis(encryptedAttendance[sessionId][msg.sender]);
        // Allow the user to decrypt their own record
        FHE.allow(encryptedAttendance[sessionId][msg.sender], msg.sender);
        // Also allow the dapp contract address; required by mock relayer's userDecrypt verification
        FHE.allow(encryptedAttendance[sessionId][msg.sender], address(this));

        // Aggregate: count += eligible ? 1 : 0
        euint64 cur = encryptedAttendanceCount[sessionId];
        euint64 one = FHE.asEuint64(1);
        euint64 inc = FHE.add(cur, one);
        euint64 nextCount = FHE.select(eligible, inc, cur);
        encryptedAttendanceCount[sessionId] = nextCount;
        FHE.allowThis(encryptedAttendanceCount[sessionId]);
        FHE.allow(encryptedAttendanceCount[sessionId], sessions[sessionId].instructor);

        // Idempotency guard
        hasSubmitted[sessionId][msg.sender] = true;

        emit AttendanceSubmitted(sessionId, msg.sender);
        emit AggregateUpdated(sessionId);
    }

    function myAttendance(bytes32 sessionId) external view returns (ebool) {
        require(sessions[sessionId].exists, "Session not found");
        return encryptedAttendance[sessionId][msg.sender];
    }

    function sessionAggregate(bytes32 sessionId) external view returns (euint64) {
        require(sessions[sessionId].exists, "Session not found");
        return encryptedAttendanceCount[sessionId];
    }
}


