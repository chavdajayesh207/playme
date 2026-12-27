import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../lib/api';
import { getAuthToken, setAuthToken, getServerUrl, setServerUrl } from '../lib/storage';
import { registerForPushNotifications, unregisterPushToken } from '../lib/notifications';
import type { UserProfile } from '../lib/types';

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  serverUrl: string;
  loading: boolean;
  updateServerUrl: (url: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, otp: string, password: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

function formatUser(raw: any): UserProfile {
  return {
    uid: raw.uid || raw.id,
    email: raw.email || '',
    displayName: raw.displayName || raw.name || 'PlayMe User',
    photoURL: raw.photoURL || raw.avatar || undefined,
    phoneNumber: raw.phoneNumber || '',
    isVerified: !!raw.isVerified,
    provider: raw.provider || 'password',
    createdAt: raw.createdAt,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [serverUrl, setServerUrlState] = useState('http://localhost:3001');
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const url = await getServerUrl();
      setServerUrlState(url);
      const savedToken = await getAuthToken();
      if (!savedToken) {
        setUser(null);
        setTokenState(null);
        return;
      }
      setTokenState(savedToken);
      const raw = await apiRequest('/api/auth/me');
      setUser(formatUser(raw));
      registerForPushNotifications().then((pt) => setPushToken(pt));
    } catch {
      await setAuthToken(null);
      setTokenState(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const updateServerUrl = useCallback(async (url: string) => {
    const clean = await setServerUrl(url);
    setServerUrlState(clean);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    });
    await setAuthToken(data.token);
    setTokenState(data.token);
    setUser(formatUser(data.user));
    registerForPushNotifications().then((pt) => setPushToken(pt));
  }, []);

  const signup = useCallback(async (name: string, email: string, password: string) => {
    const data = await apiRequest('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), password }),
    });
    await setAuthToken(data.token);
    setTokenState(data.token);
    setUser(formatUser(data.user));
    registerForPushNotifications().then((pt) => setPushToken(pt));
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await apiRequest('/api/auth/forgot', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
  }, []);

  const resetPassword = useCallback(async (email: string, otp: string, password: string) => {
    await apiRequest('/api/auth/reset', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), otp: otp.trim(), password }),
    });
  }, []);

  const refreshUser = useCallback(async () => {
    const raw = await apiRequest('/api/auth/me');
    setUser(formatUser(raw));
  }, []);

  const logout = useCallback(async () => {
    await unregisterPushToken(pushToken);
    setPushToken(null);
    await setAuthToken(null);
    setTokenState(null);
    setUser(null);
  }, [pushToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        serverUrl,
        loading,
        updateServerUrl,
        login,
        signup,
        forgotPassword,
        resetPassword,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
