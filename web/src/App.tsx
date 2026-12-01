import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { auth, db, firebaseReady, missingFirebaseConfig } from "./firebase";
import {
  formatMessageTime,
  makeInviteCode,
  normalizeInviteCode,
  validateMessageText,
} from "./domain";

type UserProfile = {
  uid: string;
  email: string;
  username: string;
  inviteCode: string;
  partnerUid?: string;
  partnerUsername?: string;
  coupleRoomId?: string;
  anniversaryDate?: string;
};

type CoupleRoom = {
  roomId: string;
  memberUids: string[];
  myName?: string;
  partnerName?: string;
  statusText?: string;
};

type ChatMessage = {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt?: unknown;
};

function messageFromSnapshot(
  snapshot: QueryDocumentSnapshot<DocumentData>,
): ChatMessage {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    senderUid: String(data.senderUid ?? ""),
    senderName: String(data.senderName ?? "Partner"),
    text: String(data.text ?? ""),
    createdAt: data.createdAt,
  };
}

async function ensureUserDocument(
  user: User,
  preferredName?: string,
): Promise<UserProfile> {
  if (!db) throw new Error("Firebase is not configured.");
  const userRef = doc(db, "users", user.uid);
  const username = (
    preferredName?.trim() ||
    user.displayName?.trim() ||
    user.email?.split("@")[0] ||
    "HeartSync User"
  ).slice(0, 60);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = makeInviteCode();
    const inviteRef = doc(db, "pair_invites", inviteCode);
    try {
      return await runTransaction(db, async (transaction) => {
        const userSnapshot = await transaction.get(userRef);
        if (userSnapshot.exists()) {
          const existingProfile = userSnapshot.data() as UserProfile;
          if (preferredName && existingProfile.username !== username) {
            transaction.update(userRef, {
              username,
              updatedAt: serverTimestamp(),
            });
            return { ...existingProfile, username };
          }
          return existingProfile;
        }

        const inviteSnapshot = await transaction.get(inviteRef);
        if (inviteSnapshot.exists()) {
          throw new Error("INVITE_CODE_COLLISION");
        }

        const email = user.email?.toLowerCase() || `${user.uid}@heartsync.user`;
        const profile: UserProfile = {
          uid: user.uid,
          email,
          username: username.slice(0, 60),
          inviteCode,
        };
        transaction.set(userRef, {
          ...profile,
          role: "user",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.set(inviteRef, {
          inviteCode,
          ownerUid: user.uid,
          ownerName: profile.username,
          isClaimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return profile;
      });
    } catch (error) {
      if (error instanceof Error && error.message === "INVITE_CODE_COLLISION") {
        continue;
      }
      throw error;
    }
  }
  throw new Error("Could not create a unique invite code. Please try again.");
}

async function pairWithInviteCode(user: User, code: string): Promise<void> {
  if (!db) throw new Error("Firebase is not configured.");
  const firestore = db;
  const normalized = normalizeInviteCode(code);
  if (!normalized || normalized.length > 32) {
    throw new Error("Enter a valid partner invite code.");
  }

  const userRef = doc(db, "users", user.uid);
  const inviteRef = doc(db, "pair_invites", normalized);
  await runTransaction(firestore, async (transaction) => {
    const [userSnapshot, inviteSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(inviteRef),
    ]);
    if (!userSnapshot.exists()) throw new Error("Your profile is not ready yet.");
    if (!inviteSnapshot.exists()) throw new Error("Invite code not found.");

    const currentProfile = userSnapshot.data() as UserProfile;
    const invite = inviteSnapshot.data();
    if (invite.ownerUid === user.uid) {
      throw new Error("You cannot pair with your own invite code.");
    }
    if (currentProfile.coupleRoomId || currentProfile.partnerUid) {
      throw new Error("This account is already paired.");
    }
    if (invite.isClaimed) {
      throw new Error("This invite code has already been claimed.");
    }

    const ownerUid = String(invite.ownerUid ?? "");
    const ownerName = String(invite.ownerName ?? "Partner");
    if (!ownerUid) throw new Error("This invite code is not valid.");
    const memberUids = [ownerUid, user.uid];
    const roomId = [...memberUids].sort().join("_");
    const roomRef = doc(firestore, "couple_rooms", roomId);
    const timestamp = serverTimestamp();

    transaction.set(roomRef, {
      roomId,
      ownerUid: user.uid,
      memberUids,
      myName: currentProfile.username,
      partnerName: ownerName,
      statusText: "Holding hands forever & always",
      anniversaryDate: currentProfile.anniversaryDate ?? "2024-04-12",
      streakCount: 1,
      totalScore: 15,
      lastInteractionAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    transaction.update(inviteRef, {
      isClaimed: true,
      claimedByUid: user.uid,
      coupleRoomId: roomId,
      updatedAt: timestamp,
    });
    transaction.update(userRef, {
      partnerUid: ownerUid,
      partnerUsername: ownerName,
      coupleRoomId: roomId,
      streakCount: 1,
      snapScore: 15,
      updatedAt: timestamp,
    });
  });
}

function AuthPanel({
  onError,
}: {
  onError: (message: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) return;
    setBusy(true);
    onError("");
    try {
      if (mode === "signup") {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
        const displayName = name.trim() || email.split("@")[0] || "HeartSync User";
        await updateProfile(credential.user, { displayName: displayName.slice(0, 60) });
        await ensureUserDocument(credential.user, displayName);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    if (!auth) return;
    setBusy(true);
    onError("");
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card" aria-labelledby="auth-heading">
      <div className="eyebrow">YOUR LITTLE CORNER OF THE INTERNET</div>
      <h1 id="auth-heading">
        Closer, even
        <br />
        from <em>afar.</em>
      </h1>
      <p className="intro">
        Sign in to your shared space, or make one together in a moment.
      </p>
      <div className="auth-tabs" role="tablist" aria-label="Account options">
        <button
          className={mode === "login" ? "selected" : ""}
          onClick={() => setMode("login")}
          role="tab"
          aria-selected={mode === "login"}
          type="button"
        >
          Sign in
        </button>
        <button
          className={mode === "signup" ? "selected" : ""}
          onClick={() => setMode("signup")}
          role="tab"
          aria-selected={mode === "signup"}
          type="button"
        >
          Create account
        </button>
      </div>
      <form className="auth-form" onSubmit={submit}>
        {mode === "signup" && (
          <label>
            Your name
            <input
              autoComplete="name"
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              placeholder="What should we call you?"
              required
              value={name}
            />
          </label>
        )}
        <label>
          Email address
          <input
            autoComplete="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </label>
        <label>
          Password
          <input
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={mode === "signup" ? 6 : undefined}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            required
            type="password"
            value={password}
          />
        </label>
        <button className="button primary wide" disabled={busy} type="submit">
          {busy ? "One moment…" : mode === "signup" ? "Create your account" : "Sign in"}
          <span aria-hidden="true">→</span>
        </button>
      </form>
      <div className="divider"><span>or</span></div>
      <button
        className="button google-button wide"
        disabled={busy}
        onClick={signInWithGoogle}
        type="button"
      >
        <GoogleMark />
        Continue with Google
      </button>
      <p className="fine-print">
        By continuing, you agree to keep this space kind and private.
      </p>
    </section>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" className="google-mark" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M21.6 12.23c0-.72-.06-1.42-.19-2.09H12v3.96h5.38a4.6 4.6 0 0 1-2 3.02v2.47h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.62-2.41l-3.24-2.47c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.13H3.06v2.55A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.41 13.95a6 6 0 0 1 0-3.9V7.5H3.06a10 10 0 0 0 0 9Z" />
      <path fill="#EA4335" d="M12 5.92c1.47 0 2.79.5 3.83 1.52l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.5l3.35 2.55C7.2 7.68 9.4 5.92 12 5.92Z" />
    </svg>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [room, setRoom] = useState<CoupleRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageText, setMessageText] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setProfile(null);
      setRoom(null);
      setMessages([]);
      setError("");
      setLoading(Boolean(nextUser));
    });
  }, []);

  useEffect(() => {
    const firestore = db;
    if (!user || !firestore) return;
    let active = true;
    let stopRooms: (() => void) | undefined;
    setLoading(true);
    ensureUserDocument(user)
      .then((nextProfile) => {
        if (!active) return;
        setProfile(nextProfile);
        setLoading(false);
        const roomsQuery = query(
          collection(firestore, "couple_rooms"),
          where("memberUids", "array-contains", user.uid),
        );
        stopRooms = onSnapshot(
          roomsQuery,
          (snapshot) => {
            const nextRoom = snapshot.docs[0]?.data() as CoupleRoom | undefined;
            setRoom(nextRoom ?? null);
            if (!nextRoom) setMessages([]);
          },
          (snapshotError) => setError(snapshotError.message),
        );
      })
      .catch((profileError: unknown) => {
        if (!active) return;
        setLoading(false);
        setError(profileError instanceof Error ? profileError.message : "Could not load your profile.");
      });
    return () => {
      active = false;
      stopRooms?.();
    };
  }, [user]);

  useEffect(() => {
    if (!user || !db || !room?.roomId) return;
    const messagesQuery = query(
      collection(db, "couple_rooms", room.roomId, "messages"),
      where("memberUids", "array-contains", user.uid),
      orderBy("createdAt", "asc"),
    );
    return onSnapshot(
      messagesQuery,
      (snapshot) => setMessages(snapshot.docs.map(messageFromSnapshot)),
      (snapshotError) => setError(snapshotError.message),
    );
  }, [room?.roomId, user]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function submitPairing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await pairWithInviteCode(user, inviteCode);
      setInviteCode("");
      setNotice("You’re connected. Your shared space is ready.");
    } catch (pairingError) {
      setError(pairingError instanceof Error ? pairingError.message : "Could not pair these accounts.");
    } finally {
      setWorking(false);
    }
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !profile || !room || !db) return;
    setWorking(true);
    setError("");
    try {
      const text = validateMessageText(messageText);
      const messageRef = doc(collection(db, "couple_rooms", room.roomId, "messages"));
      await runTransaction(db, async (transaction) => {
        transaction.set(messageRef, {
          id: messageRef.id,
          roomId: room.roomId,
          senderUid: user.uid,
          senderName: profile.username.slice(0, 60) || "HeartSync User",
          memberUids: room.memberUids,
          text,
          isDisappearing: false,
          viewed: false,
          isSavedInChat: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      setMessageText("");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Message could not be sent.");
    } finally {
      setWorking(false);
    }
  }

  async function copyInviteCode() {
    if (!profile?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setNotice("Invite code copied.");
    } catch {
      setNotice(`Share your code: ${profile.inviteCode}`);
    }
  }

  async function logOut() {
    if (!auth) return;
    setError("");
    try {
      await signOut(auth);
      setNotice("");
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.");
    }
  }

  if (!firebaseReady) {
    return (
      <main className="setup-screen">
        <div className="setup-card">
          <Brand />
          <div className="eyebrow">ONE SMALL SETUP STEP</div>
          <h1>Connect your Firebase Web App</h1>
          <p>
            Register a Web App in the existing Firebase project, then add its
            configuration to <code>web/.env.local</code>. No Firebase app ID is
            bundled with this project.
          </p>
          <p className="setup-missing">
            Missing: {missingFirebaseConfig.map((key) => key.replace("VITE_FIREBASE_", "").replaceAll("_", " ")).join(", ")}
          </p>
          <p>See <code>web/README.md</code> for the setup steps and named Firestore database ID.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Brand />
        {user && (
          <div className="account">
            <span className="account-avatar">{(profile?.username ?? user.email ?? "H").charAt(0).toUpperCase()}</span>
            <span className="account-name">{profile?.username ?? user.email}</span>
            <button className="text-button" onClick={logOut} type="button">Sign out</button>
          </div>
        )}
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">HEARTSYNC FOR THE WEB</span>
          <h1>A little closer,<br /><em>every day.</em></h1>
          <p>Your private space for the words, little moments, and check-ins that make distance feel smaller.</p>
          <div className="hero-footnote"><span className="tiny-heart">♥</span> Just the two of you. Always.</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="sun-disc"><span>♡</span></div>
          <span className="sparkle sparkle-a">✳</span>
          <span className="sparkle sparkle-b">✦</span>
          <span className="art-caption">a space made<br />for two</span>
        </div>
      </section>

      <section className="content-card">
        {!user ? (
          <AuthPanel onError={setError} />
        ) : loading ? (
          <div className="loading-panel"><span className="loader" />Opening your shared space…</div>
        ) : room ? (
          <div className="chat-panel">
            <div className="chat-heading">
              <div>
                <div className="eyebrow">YOUR SHARED SPACE</div>
                <h2>{room.partnerName || "Your person"} <span className="tiny-heart">♥</span></h2>
                <p>{room.statusText || "A little space that belongs to both of you."}</p>
              </div>
              <div className="connected-indicator"><span /> Connected</div>
            </div>
            <div className="chat-feed" ref={feedRef} aria-live="polite">
              {messages.length === 0 ? (
                <div className="empty-chat">
                  <div className="empty-heart">♡</div>
                  <strong>Start with a little hello.</strong>
                  <span>Your messages will show up here for both of you.</span>
                </div>
              ) : (
                messages.map((message) => {
                  const ownMessage = message.senderUid === user.uid;
                  return (
                    <article className={`message ${ownMessage ? "mine" : "theirs"}`} key={message.id}>
                      {!ownMessage && <span className="message-author">{message.senderName}</span>}
                      <p>{message.text}</p>
                      <time>{formatMessageTime(message.createdAt)}</time>
                    </article>
                  );
                })
              )}
            </div>
            <form className="message-form" onSubmit={submitMessage}>
              <input
                aria-label="Write a message"
                maxLength={2000}
                onChange={(event) => setMessageText(event.target.value)}
                placeholder="Write something sweet…"
                value={messageText}
              />
              <button aria-label="Send message" className="send-button" disabled={working || !messageText.trim()} type="submit">
                <span aria-hidden="true">↑</span>
              </button>
            </form>
            <p className="chat-privacy"><span>♡</span> Private between you two</p>
          </div>
        ) : (
          <div className="pair-panel">
            <div className="eyebrow">FIRST, CONNECT YOUR PERSON</div>
            <h2>Every good thing<br />starts <em>together.</em></h2>
            <p className="pair-intro">
              Ask your partner for their HeartSync invite code, or share yours
              and let them connect with you.
            </p>
            <form className="pair-form" onSubmit={submitPairing}>
              <label htmlFor="invite-code">Partner’s invite code</label>
              <div className="pair-input-row">
                <input
                  autoCapitalize="characters"
                  id="invite-code"
                  maxLength={32}
                  onChange={(event) => setInviteCode(event.target.value)}
                  placeholder="HS-1234"
                  value={inviteCode}
                />
                <button className="button primary" disabled={working || !inviteCode.trim()} type="submit">
                  {working ? "Connecting…" : "Connect"} <span aria-hidden="true">→</span>
                </button>
              </div>
            </form>
            <div className="own-code">
              <div>
                <span className="own-code-label">OR SHARE YOUR CODE</span>
                <strong>{profile?.inviteCode ?? "Getting your code…"}</strong>
              </div>
              <button className="button quiet" disabled={!profile?.inviteCode} onClick={copyInviteCode} type="button">
                Copy code
              </button>
            </div>
          </div>
        )}
      </section>

      {(error || notice) && (
        <div className={`feedback ${error ? "error" : "notice"}`} role={error ? "alert" : "status"}>
          <span>{error || notice}</span>
          <button aria-label="Dismiss message" onClick={() => { setError(""); setNotice(""); }} type="button">×</button>
        </div>
      )}
      <footer className="footer">
        <span>HEARTSYNC</span><span>Made for the moments in between.</span>
      </footer>
    </main>
  );
}

function Brand() {
  return (
    <a className="brand" href="/" aria-label="HeartSync home">
      <span className="brand-mark">h<span>♥</span></span>
      <span>heartsync</span>
    </a>
  );
}

export default App;
