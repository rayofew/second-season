import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth, google } from './firebase.ts';

/**
 * Signing in, by Google or by email and password.
 *
 * Google alone was the plan, on the grounds that it is one tap and there is no password to lose.
 * That holds right up until somebody's mother has a Yahoo address and no Google account, and the
 * league is exactly the sort of audience that produces one of those. So both, with Google kept
 * first because most people will still take it.
 *
 * Nothing here decides who is in the league. Signing in only proves who somebody is; the
 * commissioner still has to let them in, so an unrecognised stranger who signs up successfully has
 * achieved nothing but a seat in the waiting room.
 */

/**
 * Firebase's own words, which are written for a developer reading a console.
 *
 * A wrong password comes back as 'invalid-credential' whether or not the account exists, which is
 * deliberate on Firebase's part — telling a stranger that an address is registered is how you
 * confirm someone's membership for them. The message below keeps that ambiguity rather than
 * helpfully undoing it.
 */
function saidPlainly(code: string, fallback: string): string {
  switch (code) {
    case 'auth/invalid-email': return 'That does not look like an email address.';
    case 'auth/missing-password': return 'A password, too.';
    case 'auth/weak-password': return 'Six characters at least.';
    case 'auth/email-already-in-use': return 'There is already an account with that email. Sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'That email and password do not match.';
    case 'auth/too-many-requests': return 'Too many tries. Give it a few minutes.';
    case 'auth/network-request-failed': return 'No connection. Try again in a moment.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'That way in is not switched on for this project yet.';
    default: return fallback;
  }
}

export function useUser() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => onAuthStateChanged(auth, (next) => {
    setUser(next);
    setChecking(false);
  }), []);

  return { user, checking };
}

/** Google's four-colour G, drawn inline so it needs no network and no build step. */
function GoogleMark() {
  return (
    <svg className="gmark" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-2.8-.4-4H24v7.3h12.1c-.2 2-1.6 5-4.5 7l6.9 5.4c4.1-3.8 6.6-9.4 6.6-15.7z" />
      <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.9-5.4c-1.9 1.3-4.4 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-7.1 5.5C8 41.1 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.5 28.4c-.5-1.4-.7-2.9-.7-4.4s.3-3 .7-4.4l-7.1-5.6C2.9 17 2 20.4 2 24s.9 7 2.4 10z" />
      <path fill="#EA4335" d="M24 10.2c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4 29.9 2 24 2 15.4 2 8 6.9 4.4 14l7.1 5.6c1.8-5.3 6.7-9.4 12.5-9.4z" />
    </svg>
  );
}

/**
 * Which of the four things somebody is here to do.
 *
 * 'choose' is the one that was missing. Everything used to be on one screen at once — a heading
 * asking whether it was your first time, a Google button, and a form that signed you in — and a
 * person who had never been here had to work out which of the three was meant for them.
 */
type Mode = 'choose' | 'in' | 'new' | 'lost';

const TITLE: Record<Exclude<Mode, 'choose'>, string> = {
  new: 'Create an account',
  in: 'Sign in',
  lost: 'Forgotten password',
};

export function SignIn() {
  const [mode, setMode] = useState<Mode>('choose');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // Ray, testing sign-up: stuck on "One moment…" with no idea why. It was waiting on Google's own
  // window, which had opened behind the browser or been blocked. So while it waits, it says where to
  // look and offers a way out. (Not a same-tab redirect: with the sign-in on firebaseapp.com and the
  // site on spiteapps.app, browsers now drop a redirect's result, so it would fail silently.)
  const [withGoogle, setWithGoogle] = useState(false);

  function change(next: Mode) {
    setMode(next);
    setBusy(false);
    setWithGoogle(false);
    setProblem(null);
    setSent(false);
  }

  const close = () => change('choose');

  // Escape closes it, because a modal that can only be dismissed by aiming at a button is a trap on
  // a phone and an irritation everywhere else.
  useEffect(() => {
    if (mode === 'choose') return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mode]);

  async function attempt(work: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (cause) {
      const code = (cause as { code?: string }).code ?? '';
      // Closing the popup is a decision, not a failure, and should not be reported as one.
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      if (code === 'auth/popup-blocked') {
        setProblem('Your browser blocked the Google window. Allow pop-ups for this site and try again, or use an email and password below.');
        return;
      }
      setProblem(saidPlainly(code, (cause as Error).message));
    } finally {
      setBusy(false);
      setWithGoogle(false);
    }
  }

  const viaGoogle = () => { setWithGoogle(true); void attempt(() => signInWithPopup(auth, google)); };

  const withEmail = () => void attempt(async () => {
    if (mode === 'lost') {
      // No actionCodeSettings on purpose: the link then lands on the project's own auth domain,
      // which is always authorised. Pointing it at playoffs.spiteapps.app buys a prettier URL and
      // risks a link that does not work, which on a password reset is the whole thing broken.
      await sendPasswordResetEmail(auth, email.trim());
      setSent(true);
      return;
    }
    const enter = mode === 'new' ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
    await enter(auth, email.trim(), password);
  });

  /**
   * What is being asked for, whichever way in was chosen.
   *
   * Written out here rather than as a nested component. A component declared during a render is a
   * new type on every render, so React threw the input away and built a new one on each keystroke —
   * and the focus went with it. Typing a second character into the email box was impossible.
   *
   * One form rather than two almost identical ones, too. The difference between creating an account
   * and using one is a single function call and three words on a button.
   */
  const form = sent ? (
    <div className="authbody">
            <p className="authsaid">
              If there is an account for <strong>{email.trim()}</strong>, a link to set a new password
              is on its way. It expires in an hour, and it may land in spam.
            </p>
            <button className="ghost wide" onClick={() => change('in')}>Back to signing in</button>
          </div>
  ) : (
    <div className="authbody">
          {mode === 'new' && (
            <p className="authsaid">
              Signing up does not put you in the league — the commissioner still has to let you in.
            </p>
          )}
          {mode === 'lost' && (
            <p className="authsaid">
              Your email address, and we will send you a link to set a new password.
            </p>
          )}

          {mode !== 'lost' && (
            <>
              {/* The same call either way: Google makes the account the first time and knows you
                  after that. Only the word changes, because only the intention has. */}
              <button className="gbtn" disabled={busy} onClick={viaGoogle}>
                <GoogleMark />
                <span>{withGoogle ? 'Finish in the Google window…' : mode === 'new' ? 'Sign up with Google' : 'Sign in with Google'}</span>
              </button>
              {withGoogle && (
                <p className="authsaid">
                  A Google window should have opened. If you can't see it, it may be behind this one.{' '}
                  <button className="linky inline" onClick={viaGoogle}>Open it again</button>
                </p>
              )}

              <div className="or"><span>or with an email address</span></div>
            </>
          )}

          <form className="signin" onSubmit={(event) => { event.preventDefault(); withEmail(); }}>
            <label>
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>

            {mode !== 'lost' && (
              <label>
                <span>Password{mode === 'new' && <em>six characters or more</em>}</span>
                <input
                  type="password"
                  // Telling the browser which it is, so it offers to save a new one and fills an old.
                  autoComplete={mode === 'new' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
            )}

            {problem && <p className="problem">{problem}</p>}

            <button className="submit wide" type="submit" disabled={busy && !withGoogle}>
              {busy && !withGoogle ? 'One moment…'
                : mode === 'new' ? 'Create account'
                : mode === 'lost' ? 'Send the link'
                : 'Sign in'}
            </button>
          </form>

          {mode === 'in' && (
            <div className="signinalts">
              <button className="linky" onClick={() => change('lost')}>Forgot password?</button>
            </div>
          )}
        </div>
  );

  return (
    <>
      {/* The two doors stay where they were. Choosing one opens it in front of them rather than
          replacing them, so it is obvious what was picked and obvious how to go back. */}
      <div className="card gate welcome">
        <img className="banner" src="/banner.jpg" alt="Eastside Second-Season Playoff Challenge" />
        <div className="doors">
          <button className="door new" onClick={() => change('new')}>
            <h2>Create an account</h2>
            <p>First time here. It takes a minute, and then the commissioner lets you into the league.</p>
            <span className="doorgo">Create an account</span>
          </button>

          <button className="door" onClick={() => change('in')}>
            <h2>Sign in</h2>
            <p>You have been here before and already have an account.</p>
            <span className="doorgo">Sign in</span>
          </button>
        </div>
      </div>

      {mode !== 'choose' && (
        <div className="backdrop" onClick={close} role="presentation">
          <div
            className="card authbox"
            role="dialog"
            aria-modal="true"
            aria-label={sent ? 'Check your email' : TITLE[mode]}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confhead">
              {sent ? 'Check your email' : TITLE[mode]}
              <button className="ghost small" onClick={close}>Close</button>
            </div>
            {form}
          </div>
        </div>
      )}
    </>
  );
}

export function SignOut({ user }: { user: User }) {
  return (
    <button className="signout" onClick={() => signOut(auth)} title={user.email ?? undefined}>
      {user.displayName ?? user.email} · sign out
    </button>
  );
}
