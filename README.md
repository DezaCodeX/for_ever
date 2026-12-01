# `for∞ever♥︎` (`HeartSync`) — Native Android App

A private couples messaging, ephemeral snaps, 24-hour moments, streak tracker, and Discord-style multi-stream WebRTC video & screen-sharing Android application built with Kotlin, Jetpack Compose, Room, Firebase (Auth, Firestore, Storage, Cloud Messaging), and `stream-webrtc-android`.

---

## 1. Local Build & Test

**Prerequisites**: Android Studio (or JDK 21 + Android SDK 36 + Gradle 9.3.1).

```bash
# Build debug APK (compiles cleanly offline or online)
gradle assembleDebug

# Run full unit + Compose UI + WebRTC test suite
gradle testDebugUnitTest --console=plain

# Run Firestore Security Rules tests (requires Firebase CLI & JDK)
firebase emulators:exec --only firestore --project demo-no-project "NODE_PATH=/usr/local/lib/node_modules node --test firestore.test.js"
```

---

## 2. Environment Variables (`.env`) & Where to Get Them

Create a `.env` file in the project root (copying from `.env.example`, do **not** commit `.env`):

```properties
SIGNALING_WS_URL=wss://your-signaling-server.example.com/ws
TURN_URL=turn:your-turn-server.example.com:3478
TURN_USER=your_turn_username
TURN_PASS=your_turn_password
```

- **Default STUN & Firebase Signaling**: Even if `.env` leaves these as `UNCONFIGURED`, the app compiles and connects peer discovery through Google STUN (`stun:stun.l.google.com:19302`) and Cloud Firestore `/call_rooms/{roomId}/signals` (when `app/google-services.json` is present).
- **`TURN_URL` / `TURN_USER` / `TURN_PASS`** (needed for symmetric carrier NAT traversal): Obtain from [Metered Open Relay / TURN](https://www.metered.ca/tools/openrelay/), [Cloudflare Calls TURN](https://developers.cloudflare.com/calls/turn/), or self-hosted `coturn`.
- **`SIGNALING_WS_URL`** (optional dedicated low-latency WebSocket signaling): Deploy any Node.js/Cloud Run WebSocket relay speaking `{ type: "join" | "offer" | "answer" | "ice-candidate" | "media-state" }`.

---

## 3. Firebase Setup (`gen-lang-client-0037676616`)

1. Open [Firebase Console](https://console.firebase.google.com/) -> project **`gen-lang-client-0037676616`**.
2. Enable **Authentication** (Email/Password + Google Sign-In), **Cloud Firestore**, **Firebase Storage**, and **Cloud Messaging**. Email/password accounts are created in Firebase; older device-local accounts are migrated when the existing email/password is used to sign in.
3. The attached Firebase Android configuration is installed at **`app/google-services.json`** for package `com.aistudio.heartsync.lvwjzd`. In **Project Settings -> Your Apps**, register the SHA-1 fingerprints for the debug and release signing certificates used to build the app, then enable Google as a sign-in provider under **Authentication -> Sign-in method**.
4. Google sign-in uses Firebase Authentication. On sign-in, the app creates/loads the user's Firestore profile at `users/{uid}`.
5. In **Storage -> Get started**, create the project's default bucket if one does not exist. Confirm the Firestore database ID configured in `app/src/main/res/values/firebase_applet_config.xml` exists in this project, then deploy the Firestore and Storage rules:
   ```bash
   firebase deploy --only firestore:rules,storage --project gen-lang-client-0037676616
   ```

## 4. LiveKit Token Service

LiveKit's API secret must stay on a trusted server; never add it to the Android `.env`, `BuildConfig`, or APK. The Firebase callable `issueLiveKitToken` only issues a short-lived token to an authenticated user who is an active member of the requested Firestore call room.

1. Install the function dependencies and copy `functions/.env.example` to `functions/.env.gen-lang-client-0037676616`. Set `LIVEKIT_URL` and make `FIRESTORE_DATABASE_ID` match the app's configured Firestore database.
2. Store the LiveKit credentials in Firebase Secret Manager (the CLI prompts for each value):
   ```bash
   firebase functions:secrets:set LIVEKIT_API_KEY --project gen-lang-client-0037676616
   firebase functions:secrets:set LIVEKIT_API_SECRET --project gen-lang-client-0037676616
   ```
3. Deploy the callable:
   ```bash
   npm --prefix functions install
   firebase deploy --only functions --project gen-lang-client-0037676616
   ```

The existing Android call screen still uses its custom WebRTC signaling protocol; it is not pointed at the LiveKit WebSocket URL. The token service prepares secure LiveKit credentials for a later call-flow migration. `TURN_URL`, `TURN_USER`, and `TURN_PASS` remain for the existing WebRTC engine and are separate from LiveKit's API key/secret.

---

## 5. Audit & Test Reports

- `APPLICATION_FEATURE_INVENTORY.md`
- `APPLICATION_AUDIT_REPORT.md`
- `LOGIN_TEST_REPORT.md`
- `VIDEO_CONFERENCING_TEST_REPORT.md`
- `SECURITY_AUDIT_REPORT.md`
- `PERFORMANCE_AUDIT_REPORT.md`
- `BUG_FIX_REPORT.md`
- `COMPLETE_TEST_CASES.md`
