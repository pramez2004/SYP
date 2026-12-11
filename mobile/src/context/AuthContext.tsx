import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import apiClient, {
  currentAuthSession,
  endAuthSession,
  isAuthSessionCurrent,
  setOnUnauthorizedCallback,
  startAuthSession,
  writeSessionTokens,
} from '../services/apiClient';
import { API_ENDPOINTS } from '../constants/config';
import { UserRole } from '../types/api';
import { getAccessToken } from '../utils/secureTokenStorage';

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone_number: string;
  avatar: string | null;
  role: UserRole;
  city: string;
  address: string;
  preferred_language: string;
}

export interface RegisterData {
  username: string;
  email: string;
  password: string;
  password2: string;
  first_name: string;
  last_name: string;
  phone_number: string;
  role: 'customer' | 'seller';
  city: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  authSession: number;
  login: (username: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string, newPassword2: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authSession, setAuthSession] = useState(currentAuthSession);

  const loadUser = async (expected: number) => {
    try {
      const token = await getAccessToken();
      if (token && isAuthSessionCurrent(expected)) {
        const response = await apiClient.get<User>(API_ENDPOINTS.PROFILE, { authSession: expected });
        if (isAuthSessionCurrent(expected)) setUser(response.data);
      }
    } catch {
      if (isAuthSessionCurrent(expected)) {
        const next = startAuthSession();
        setAuthSession(next);
        setUser(null);
        setIsLoading(false);
        await writeSessionTokens(next).catch(() => {});
      }
    } finally {
      if (isAuthSessionCurrent(expected)) setIsLoading(false);
    }
  };

  useEffect(() => {
    setOnUnauthorizedCallback((next) => {
      setAuthSession(next);
      setUser(null);
      setIsLoading(false);
    });
    void loadUser(currentAuthSession());

    return () => setOnUnauthorizedCallback(null);
  }, []);

  const login = async (username: string, password: string) => {
    const expected = startAuthSession();
    setAuthSession(expected);
    setUser(null);
    await writeSessionTokens(expected);
    const response = await apiClient.post(API_ENDPOINTS.TOKEN, { username, password }, { authSession: expected });
    await writeSessionTokens(expected, response.data);
    await loadUser(expected);
  };

  const register = async (data: RegisterData) => {
    const expected = currentAuthSession();
    await apiClient.post(API_ENDPOINTS.REGISTER, data, { authSession: expected });
    if (isAuthSessionCurrent(expected)) await login(data.username, data.password);
  };

  const logout = async () => {
    const next = startAuthSession();
    setAuthSession(next);
    setUser(null);
    setIsLoading(false);
    // A failed blacklist request does not prevent local logout.
    await endAuthSession(next).catch(() => {});
  };

  const updateProfile = async (data: Partial<User>) => {
    const expected = currentAuthSession();
    const response = await apiClient.patch<User>(API_ENDPOINTS.PROFILE, data, { authSession: expected });
    if (isAuthSessionCurrent(expected)) setUser(response.data);
  };

  const changePassword = async (oldPassword: string, newPassword: string, newPassword2: string) => {
    const expected = currentAuthSession();
    await apiClient.post(API_ENDPOINTS.CHANGE_PASSWORD, {
      old_password: oldPassword,
      new_password: newPassword,
      new_password2: newPassword2,
    }, { authSession: expected });
    if (!isAuthSessionCurrent(expected)) return;

    // The password change already revoked this session on the server.
    const next = startAuthSession();
    setAuthSession(next);
    setUser(null);
    setIsLoading(false);
    await writeSessionTokens(next).catch(() => {});
  };

  const refreshProfile = async () => {
    await loadUser(currentAuthSession());
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        authSession,
        login,
        register,
        logout,
        updateProfile,
        changePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
