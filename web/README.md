# HeartSync web client

A small React + TypeScript + Vite client for Firebase email/password and Google
authentication, invite-code pairing, and live text chat. It uses the existing
Firestore collections and message fields used by the Android client. It does
not add to or change Firestore security rules.

## Firebase setup

1. In Firebase Console, open the **same Firebase project** used by Android and
   choose **Project settings → Your apps → Add app → Web**. Register a Web App.
2. Enable **Email/Password** and **Google** under **Authentication → Sign-in
   method**. Add the web development/production hostnames under **Authentication
   → Settings → Authorized domains**.
3. Copy the web app configuration values into `web/.env.local`:

   ```sh
   cd web
   cp .env.example .env.local
   ```

   Fill `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID` with the
   values from the Web App registration. This repository intentionally does not
   fabricate or include a web `appId` or project credentials. These are Firebase
   client configuration values, not Admin credentials; never put service
   account keys or other server secrets in this client.
4. Set `VITE_FIRESTORE_DATABASE_ID` to the exact database ID configured for
   Android in `app/src/main/res/values/firebase_applet_config.xml`. Android uses
   a named Firestore database rather than `(default)`. Leaving this blank makes
   the Firebase SDK use `(default)`, which will not interoperate unless that is
   actually the database Android uses.
5. From `web/`, install dependencies and start the dev server:

   ```sh
   npm install
   npm run dev
   ```

   The production build is `npm run build`; `npm run typecheck` and
   `npm test` are also available.

## Data compatibility and limitations

- New profiles are written to `users/{uid}` with the same required identity and
  invite fields as Android. Their invite records use `pair_invites/{inviteCode}`.
- Pairing claims the invite and creates `couple_rooms/{roomId}` and
  `couple_rooms/{roomId}/messages/{messageId}` with the field names and limits
  from the existing Android repository and `firestore.rules`. Both clients
  listen for rooms by their `memberUids`, so the web UI can see a shared room
  even where the existing Android claim flow does not update the invite
  owner's user profile. Existing Firestore rules remain the authority; the web
  client does not read other users' profile documents.
- If Firestore reports a missing index for the message query, create the
  composite index requested by the Firebase error (room messages filtered by
  `memberUids` and ordered by `createdAt`).
- Voice/video calls are intentionally not offered. Android's current signaling
  relies on native WebRTC and its configured signaling/WebSocket flow. No
  browser-compatible signaling contract or shared web call transport has been
  verified, so this client does not claim interoperable calls or write
  speculative call documents.
