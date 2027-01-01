import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { firebaseAuth, googleProvider } from '../lib/firebase';
import { Logo } from './Logo';

export const GoogleAuthBridge: React.FC = () => {
  const [status, setStatus] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('Sign in with your Google account to connect PlayMe.');
  const [deepLink, setDeepLink] = useState<string>('');

  const completeWithFirebaseUser = async (fbUser: any) => {
    setStatus('working');
    setMessage('Linking your Google account with PlayMe…');
    const idToken = await fbUser.getIdToken();
    const res = await fetch('/api/auth/google-signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken,
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token) {
      throw new Error(data?.error || 'Could not complete sign-in with PlayMe server.');
    }
    const target = `playme://auth?token=${encodeURIComponent(data.token)}`;
    setDeepLink(target);
    setStatus('done');
    setMessage(`Signed in as ${data.user?.email || fbUser.email}! Returning to PlayMe…`);
    window.location.href = target;
  };

  useEffect(() => {
    getRedirectResult(firebaseAuth)
      .then((res) => {
        if (res?.user) {
          return completeWithFirebaseUser(res.user);
        }
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err?.message || 'Google sign-in failed.');
      });
  }, []);

  const handleStartGoogle = async () => {
    setStatus('working');
    setMessage('Opening Google account picker…');
    try {
      const res = await signInWithPopup(firebaseAuth, googleProvider);
      await completeWithFirebaseUser(res.user);
    } catch (err: any) {
      if (err?.code === 'auth/popup-blocked') {
        await signInWithRedirect(firebaseAuth, googleProvider);
        return;
      }
      setStatus('error');
      if (err?.code === 'auth/unauthorized-domain') {
        setMessage(`Add "${window.location.hostname}" to Firebase Console → Authentication → Settings → Authorized domains.`);
      } else {
        setMessage(err?.message || 'Google sign-in failed. Please try again.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#05070c] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl bg-[#0b101d] border border-white/10 p-7 text-center shadow-[0_0_60px_rgba(0,242,255,0.12)]">
        <div className="flex justify-center mb-5">
          <Logo size={38} theme="dark" animate />
        </div>
        <h1 className="text-xl font-bold tracking-tight mb-2">Connect Google to PlayMe</h1>
        <p className="text-xs text-white/60 leading-relaxed mb-6">{message}</p>

        {status === 'done' && (
          <div className="mb-5 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-emerald-200 text-xs">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>Ready to return to the app!</span>
          </div>
        )}

        {status === 'error' && (
          <div className="mb-5 flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/25 p-3 text-red-200 text-xs text-left">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
            <span>{message}</span>
          </div>
        )}

        {status === 'done' && deepLink ? (
          <a
            href={deepLink}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-full bg-[#00f2ff] text-[#05070c] font-bold text-sm"
          >
            <ExternalLink size={16} /> Return to PlayMe App
          </a>
        ) : (
          <button
            type="button"
            disabled={status === 'working'}
            onClick={handleStartGoogle}
            className="w-full flex items-center justify-center gap-3 py-3.5 px-5 rounded-full bg-white text-[#111] font-bold text-sm hover:bg-white/90 transition disabled:opacity-60 cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {status === 'working' ? 'Connecting…' : 'Continue with Google'}
          </button>
        )}

        <a href="/" className="block mt-5 text-[11px] text-white/40 hover:text-white/70">
          Open PlayMe Web instead
        </a>
      </div>
    </div>
  );
};
