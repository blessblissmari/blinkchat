import { create } from 'zustand';
import { api, ApiError } from '@/lib/api';
import type { Me } from '@/types';

interface ConfigState {
  turnstileSiteKey: string | null;
  useTurnstile: boolean;
}

interface AuthState {
  me: Me | null;
  loading: boolean;
  config: ConfigState | null;
  error: string | null;
  fetchMe: () => Promise<void>;
  fetchConfig: () => Promise<void>;
  login: (username: string, password: string, turnstileToken?: string) => Promise<void>;
  register: (
    username: string,
    password: string,
    displayName: string,
    turnstileToken?: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
  setMe: (me: Me | null) => void;
  patchMe: (patch: Partial<Me>) => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  me: null,
  loading: true,
  config: null,
  error: null,
  setMe: (me) => set({ me }),
  patchMe: (patch) => set({ me: get().me ? { ...get().me!, ...patch } : null }),
  async fetchConfig() {
    try {
      const cfg = await api<ConfigState>('/config');
      set({ config: cfg });
    } catch {
      set({ config: { turnstileSiteKey: null, useTurnstile: false } });
    }
  },
  async fetchMe() {
    set({ loading: true });
    try {
      const me = await api<Me>('/api/auth/me');
      set({ me, loading: false, error: null });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        set({ me: null, loading: false, error: null });
      } else {
        set({ me: null, loading: false, error: 'fetch_failed' });
      }
    }
  },
  async login(username, password, turnstileToken) {
    await api('/api/auth/login', {
      method: 'POST',
      body: { username, password, turnstileToken },
    });
    await get().fetchMe();
  },
  async register(username, password, displayName, turnstileToken) {
    await api('/api/auth/register', {
      method: 'POST',
      body: { username, password, displayName, turnstileToken },
    });
    await get().fetchMe();
  },
  async logout() {
    await api('/api/auth/logout', { method: 'POST' });
    set({ me: null });
  },
}));
