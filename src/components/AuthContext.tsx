import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { playmeDb } from '../lib/db';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { firebaseAuth, googleProvider, db, storage } from '../lib/firebase';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  avatar?: string;
  createdAt: string;
  provider: 'password' | 'google';
  isVerified?: boolean;
  phoneNumber?: string;
  isSubscribed?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  loginWithEmail: (email: string, pass: string) => Promise<UserProfile>;
  signUpWithEmail: (email: string, pass: string, name: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile>;
  resetPassword: (email: string) => Promise<void>;
  resetPasswordConfirm: (token: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (updates: { displayName?: string; phoneNumber?: string }) => Promise<void>;
  updatePhotoURL: (file: File) => Promise<string>;
  sendVerificationEmail: () => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  isSubscribed: boolean;
  showPremiumModal: boolean;
  setShowPremiumModal: (show: boolean) => void;
  upgradeToPremium: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Sync user profile to Firestore (for social search features)
const syncToFirestore = async (profile: UserProfile) => {
  try {
    await setDoc(doc(db, 'users', profile.uid), {
      displayName: profile.displayName,
      username: profile.email.split('@')[0].toLowerCase(),
      email: profile.email,
      avatarUrl: profile.photoURL || null,
      avatarColor: 'from-pink-500 to-purple-600',
      isOnline: true,
      provider: profile.provider,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.warn('[Auth] Firestore sync failed (enable Firestore in console):', err);
  }
};

const formatUserProfile = (raw: any): UserProfile => {
  return {
    uid: raw.uid,
    email: raw.email,
    displayName: raw.displayName || raw.name || '',
    photoURL: raw.photoURL || raw.avatar || '',
    avatar: raw.avatar,
    provider: raw.provider || 'password',
    createdAt: raw.createdAt,
    isVerified: raw.isVerified || false,
    phoneNumber: raw.phoneNumber || '',
    isSubscribed: raw.isSubscribed || false
  };
};

const isEmbeddedMobileApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  const w = window as any;
  if (w.PlayMeNative?.isMobileApp?.()) return true;
  if (w.ReactNativeWebView) return true;
  return /PlayMeAPK/i.test(navigator.userAgent || '');
};

const friendlyAuthError = (err: any): string => {
  const code = err?.code || '';
  if (code === 'auth/unauthorized-domain') {
    return `Domain "${window.location.hostname}" is not authorized in Firebase Auth. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in window was closed before completing.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google. Check your internet.';
  }
  return err?.message || 'Google sign-in failed. Please try again.';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const lastVerifiedTokenRef = useRef<string | null>(null);

  const syncProfileToLocalDB = async (profile: UserProfile) => {
    try {
      await playmeDb.users.put({
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        photoURL: profile.photoURL || profile.avatar,
        phoneNumber: profile.phoneNumber,
        provider: profile.provider,
        createdAt: profile.createdAt,
        updatedAt: new Date().toISOString(),
        isSubscribed: profile.isSubscribed || false
      });
    } catch (dbErr) {
      console.warn('[Auth] Local Dexie write failed:', dbErr);
    }
  };

  useEffect(() => {
    const exchangeFirebaseToken = async (fbUser: any) => {
      try {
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
          })
        });
        if (res.ok) {
          const data = await res.json();
          const profile = formatUserProfile({ ...data.user, provider: 'google' });
          lastVerifiedTokenRef.current = data.token;
          localStorage.setItem('playme_auth_token', data.token);
          window.dispatchEvent(new Event('playme-auth-token-updated'));
          setUser(profile);
          await syncProfileToLocalDB(profile);
          await syncToFirestore(profile);
          return true;
        }
      } catch (err) {
        console.warn('[Auth] Firebase token exchange failed:', err);
      }
      return false;
    };

    const verifyStoredToken = async (showSpinner: boolean) => {
      const token = localStorage.getItem('playme_auth_token');
      if (!token) {
        lastVerifiedTokenRef.current = null;
        if (showSpinner) setLoading(false);
        return;
      }
      if (!showSpinner && token === lastVerifiedTokenRef.current) {
        return;
      }

      try {
        const res = await fetch('/api/auth/me', {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/json'
          }
        });

        if (res.ok) {
          const rawProfile = await res.json();
          const profile = formatUserProfile(rawProfile);
          lastVerifiedTokenRef.current = token;
          setUser(profile);
          await syncProfileToLocalDB(profile);
        } else if (res.status === 401 || res.status === 403 || res.status === 404) {
          localStorage.removeItem('playme_auth_token');
          lastVerifiedTokenRef.current = null;
          setUser(null);
        }
      } catch (err) {
        console.warn('[Auth] Failed to verify session:', err);
      } finally {
        if (showSpinner) setLoading(false);
      }
    };

    const initSession = async () => {
      // Complete any pending signInWithRedirect (e.g., mobile browser)
      try {
        const redirectRes = await getRedirectResult(firebaseAuth);
        if (redirectRes?.user) {
          await exchangeFirebaseToken(redirectRes.user);
        }
      } catch (err) {
        console.warn('[Auth] Redirect result check failed:', err);
      }
      await verifyStoredToken(true);
    };

    initSession();

    const onTokenUpdated = () => {
      const token = localStorage.getItem('playme_auth_token');
      if (!token) {
        lastVerifiedTokenRef.current = null;
        setUser(null);
        return;
      }
      verifyStoredToken(false);
    };
    window.addEventListener('playme-auth-token-updated', onTokenUpdated);

    // Auto-issue a server JWT when a user already has an active Firebase Google session without playme_auth_token
    const unsubFb = onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (fbUser && !localStorage.getItem('playme_auth_token')) {
        await exchangeFirebaseToken(fbUser);
      }
    });

    return () => {
      window.removeEventListener('playme-auth-token-updated', onTokenUpdated);
      unsubFb();
    };
  }, []);

  const loginWithEmail = async (email: string, pass: string): Promise<UserProfile> => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pass })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Login failed');
      }

      const profile = formatUserProfile(data.user);
      lastVerifiedTokenRef.current = data.token;
      localStorage.setItem('playme_auth_token', data.token);
      setUser(profile);
      window.dispatchEvent(new Event('playme-auth-token-updated'));
      await syncProfileToLocalDB(profile);
      await syncToFirestore(profile); // <-- sync to Firestore for social search
      return profile;
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async (): Promise<UserProfile> => {
    setLoading(true);
    try {
      // Inside Android APK / Expo wrapper: open system browser (Google blocks OAuth inside WebViews)
      if (isEmbeddedMobileApp()) {
        const bridgeUrl = `${window.location.origin}/?google_bridge=1`;
        const w = window as any;
        if (w.PlayMeNative?.openGoogleLogin) {
          w.PlayMeNative.openGoogleLogin(bridgeUrl);
        } else if (w.ReactNativeWebView) {
          w.ReactNativeWebView.postMessage(JSON.stringify({ type: 'open-external', url: bridgeUrl }));
        } else {
          window.open(bridgeUrl, '_system');
        }
        const bridgeErr: any = new Error('Opening your browser to sign in with Google… After signing in, you will return to PlayMe automatically.');
        bridgeErr.code = 'OPENING_GOOGLE_BROWSER';
        throw bridgeErr;
      }

      let result;
      try {
        result = await signInWithPopup(firebaseAuth, googleProvider);
      } catch (popupErr: any) {
        if (popupErr?.code === 'auth/popup-blocked') {
          await signInWithRedirect(firebaseAuth, googleProvider);
          const redirectErr: any = new Error('Redirecting to Google sign-in…');
          redirectErr.code = 'OPENING_GOOGLE_BROWSER';
          throw redirectErr;
        }
        throw new Error(friendlyAuthError(popupErr));
      }

      const fbUser = result.user;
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
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        throw new Error(data?.error || 'Could not link Google account with PlayMe server. Please try again.');
      }

      const profile = formatUserProfile({ ...data.user, provider: 'google' });
      lastVerifiedTokenRef.current = data.token;
      localStorage.setItem('playme_auth_token', data.token);
      setUser(profile);
      window.dispatchEvent(new Event('playme-auth-token-updated'));
      await syncProfileToLocalDB(profile);
      await syncToFirestore(profile);
      return profile;
    } finally {
      setLoading(false);
    }
  };

  const signUpWithEmail = async (email: string, pass: string, name: string): Promise<UserProfile> => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password: pass })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Registration failed');
      }

      const profile = formatUserProfile(data.user);
      lastVerifiedTokenRef.current = data.token;
      localStorage.setItem('playme_auth_token', data.token);
      setUser(profile);
      window.dispatchEvent(new Event('playme-auth-token-updated'));
      await syncProfileToLocalDB(profile);
      await syncToFirestore(profile); // <-- sync to Firestore for social search
      return profile;
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    const res = await fetch('/api/auth/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Reset request failed');
    }
  };

  const resetPasswordConfirm = async (email: string, otp: string, pass: string): Promise<void> => {
    const res = await fetch('/api/auth/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, password: pass })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Password reset failed');
    }
  };

  const logout = async (): Promise<void> => {
    lastVerifiedTokenRef.current = null;
    localStorage.removeItem('playme_auth_token');
    localStorage.removeItem('playme_google_uid');
    localStorage.removeItem('playme_auth_provider');
    await signOut(firebaseAuth).catch(() => {});
    window.dispatchEvent(new Event('playme-auth-token-updated'));
    setUser(null);
  };

  const updateUserProfile = async (updates: { displayName?: string; phoneNumber?: string }) => {
    if (!user) return;
    const token = localStorage.getItem('playme_auth_token');
    if (!token) return;

    const res = await fetch('/api/auth/update-profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(updates)
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update profile');
    }

    const profile = formatUserProfile(data.user);
    setUser(profile);
    await syncProfileToLocalDB(profile);
  };

  const updatePhotoURL = async (file: File): Promise<string> => {
    if (!user) throw new Error('Not authenticated');
    try {
      // Upload to Firebase Storage
      const storageRef = ref(storage, `avatars/${user.uid}/${Date.now()}_${file.name}`);
      await uploadBytes(storageRef, file);
      const downloadURL = await getDownloadURL(storageRef);

      // Update local state
      const updatedProfile = { ...user, photoURL: downloadURL };
      setUser(updatedProfile);
      await syncProfileToLocalDB(updatedProfile);

      // Update Firestore
      await syncToFirestore({ ...updatedProfile, photoURL: downloadURL });

      // Try updating backend too
      const token = localStorage.getItem('playme_auth_token');
      if (token) {
        fetch('/api/auth/update-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ photoURL: downloadURL })
        }).catch(() => { /* ignore if backend doesn't support yet */ });
      }

      return downloadURL;
    } catch (err: any) {
      throw new Error(err?.message || 'Photo upload failed');
    }
  };

  const sendVerificationEmail = async (): Promise<void> => {
    const token = localStorage.getItem('playme_auth_token');
    if (!token) throw new Error('Not authenticated');

    const res = await fetch('/api/auth/send-verification', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to send verification email');
    }
  };

  const verifyEmail = async (verifyToken: string): Promise<void> => {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyToken })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Verification failed');
    }

    // After verifying, if we are logged in, refresh our profile
    const token = localStorage.getItem('playme_auth_token');
    if (token) {
      const meRes = await fetch('/api/auth/me', {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json'
        }
      });
      if (meRes.ok) {
        const rawProfile = await meRes.json();
        const profile = formatUserProfile(rawProfile);
        setUser(profile);
        await syncProfileToLocalDB(profile);
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithEmail,
        signUpWithEmail,
        loginWithGoogle,
        resetPassword,
        resetPasswordConfirm,
        logout,
        updateUserProfile,
        updatePhotoURL,
        sendVerificationEmail,
        verifyEmail,
        isSubscribed: user?.isSubscribed || false,
        showPremiumModal,
        setShowPremiumModal,
        upgradeToPremium: async () => {
          if (!user) return;
          const updatedProfile = { ...user, isSubscribed: true };
          setUser(updatedProfile);
          await syncProfileToLocalDB(updatedProfile);
          setShowPremiumModal(false);
        }
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
