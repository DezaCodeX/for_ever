const { initializeApp, getApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { AccessToken } = require("livekit-server-sdk");
const { defineString, defineSecret } = require("firebase-functions/params");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { isSecureWebSocketUrl, isValidCallRoomId } = require("./roomValidation");

initializeApp();

const LIVEKIT_URL = defineString("LIVEKIT_URL");
const FIRESTORE_DATABASE_ID = defineString("FIRESTORE_DATABASE_ID");
const LIVEKIT_API_KEY = defineSecret("LIVEKIT_API_KEY");
const LIVEKIT_API_SECRET = defineSecret("LIVEKIT_API_SECRET");

exports.issueLiveKitToken = onCall(
  {
    region: "asia-south1",
    secrets: [LIVEKIT_API_KEY, LIVEKIT_API_SECRET],
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Sign in before requesting a call token.");
    }

    const roomId = request.data?.roomId;
    if (!isValidCallRoomId(roomId)) {
      throw new HttpsError("invalid-argument", "A valid call room ID is required.");
    }

    const databaseId = FIRESTORE_DATABASE_ID.value();
    if (!databaseId.trim()) {
      throw new HttpsError("failed-precondition", "FIRESTORE_DATABASE_ID is not configured.");
    }
    const roomSnapshot = await getFirestore(getApp(), databaseId)
      .collection("call_rooms")
      .doc(roomId)
      .get();
    const room = roomSnapshot.data();
    if (
      !roomSnapshot.exists ||
      room?.status !== "active" ||
      !Array.isArray(room.memberUids) ||
      !room.memberUids.includes(uid)
    ) {
      throw new HttpsError("permission-denied", "You are not an active member of this call room.");
    }

    const livekitUrl = LIVEKIT_URL.value().trim();
    if (!isSecureWebSocketUrl(livekitUrl)) {
      throw new HttpsError("failed-precondition", "LIVEKIT_URL must be a secure WebSocket URL.");
    }

    const token = new AccessToken(
      LIVEKIT_API_KEY.value(),
      LIVEKIT_API_SECRET.value(),
      { identity: uid, ttl: "10m" }
    );
    token.addGrant({
      room: roomId,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return {
      url: livekitUrl,
      token: await token.toJwt(),
    };
  }
);
