import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { ApiError, api } from '../lib/api';
import type { User } from '../lib/types';

type AuthValue = {
  /** undefined while we are still finding out, null when nobody is logged in. */
  user: User | null | undefined;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

async function fetchMe(): Promise<User | null> {
  try {
    return (await api.get<{ user: User }>('/api/auth/me')).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null; // simply not logged in
    throw error;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe, staleTime: Infinity });

  const value: AuthValue = {
    user: me.isPending ? undefined : (me.data ?? null),
    async login(email, password) {
      const { user } = await api.post<{ user: User }>('/api/auth/login', { email, password });
      queryClient.setQueryData(['me'], user);
    },
    async register(name, email, password) {
      const { user } = await api.post<{ user: User }>('/api/auth/register', {
        name,
        email,
        password,
      });
      queryClient.setQueryData(['me'], user);
    },
    async logout() {
      await api.post('/api/auth/logout');
      queryClient.clear(); // forget every cached private thing
      queryClient.setQueryData(['me'], null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
