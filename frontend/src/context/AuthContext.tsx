import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isDemoMode: boolean;
  login: (token: string, user: User) => void;
  loginAsDemoUser: (role?: UserRole) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    const savedToken = localStorage.getItem('college_rag_token');
    if (savedToken === 'offline_token_xyz' || savedToken === 'demo_token_xyz') {
      localStorage.removeItem('college_rag_token');
      localStorage.removeItem('college_rag_user');
      return null;
    }
    return savedToken;
  });

  const [user, setUser] = useState<User | null>(() => {
    const savedToken = localStorage.getItem('college_rag_token');
    if (!savedToken || savedToken === 'offline_token_xyz' || savedToken === 'demo_token_xyz') {
      return null;
    }
    const savedUser = localStorage.getItem('college_rag_user');
    return savedUser ? JSON.parse(savedUser) : null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const isDemoMode = false;

  useEffect(() => {
    const verifyUser = async () => {
      if (token) {
        try {
          const res = await api.get('/auth/me');
          setUser(res.data.user);
          localStorage.setItem('college_rag_user', JSON.stringify(res.data.user));
        } catch (e: any) {
          if (e.response && (e.response.status === 401 || e.response.status === 403)) {
            logout();
          } else {
            console.warn('⚠️ Could not verify token with server. Clearing unverified session.');
            logout();
          }
        }
      }
      setIsLoading(false);
    };

    verifyUser();
  }, [token]);

  const login = (newToken: string, newUser: User) => {
    localStorage.setItem('college_rag_token', newToken);
    localStorage.setItem('college_rag_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const loginAsDemoUser = () => {
    logout();
  };

  const logout = () => {
    localStorage.removeItem('college_rag_token');
    localStorage.removeItem('college_rag_user');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, isDemoMode, login, loginAsDemoUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
