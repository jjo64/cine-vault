import { create } from "zustand";
import {
  getCachedUserHint,
  getCurrentUser,
  getStoredAccessToken,
  refreshAccessToken,
  setCachedUserHint,
  type AuthUser,
} from "../services/authServices";

interface AuthState {
  user: AuthUser | null;
  authReady: boolean;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearUser: () => void;
}

let bootstrapPromise: Promise<void> | null = null;
let refreshTimerId: number | null = null;
let listenersBound = false;

const scheduleSilentRefresh = () => {
  if (typeof window === "undefined" || refreshTimerId !== null) return;
  refreshTimerId = window.setInterval(
    () => {
      refreshAccessToken().catch(() => null);
    },
    12 * 60 * 1000,
  );
};

const clearSilentRefresh = () => {
  if (typeof window === "undefined" || refreshTimerId === null) return;
  window.clearInterval(refreshTimerId);
  refreshTimerId = null;
};

export const useAuthStore = create<AuthState>((set, get) => {
  const bindGlobalAuthListener = () => {
    if (typeof window === "undefined" || listenersBound) return;
    listenersBound = true;

    window.addEventListener("auth-state-changed", (event: Event) => {
      const authEvent = event as CustomEvent<{ authenticated?: boolean }>;
      if (authEvent.detail?.authenticated === false) {
        clearSilentRefresh();
        set({ user: null, authReady: true, bootstrapped: true });
        return;
      }
      scheduleSilentRefresh();
      void get().refreshUser();
    });
  };

  const initialHint = getCachedUserHint();
  const hasInitialToken = Boolean(getStoredAccessToken());

  return {
    user: initialHint,
    authReady: Boolean(initialHint) || !hasInitialToken,
    bootstrapped: false,

    refreshUser: async () => {
      try {
        const currentUser = await getCurrentUser();
        setCachedUserHint(currentUser);
        set({ user: currentUser, authReady: true, bootstrapped: true });
      } catch {
        setCachedUserHint(null);
        set({ user: null, authReady: true, bootstrapped: true });
      }
    },

    clearUser: () => {
      clearSilentRefresh();
      setCachedUserHint(null);
      set({ user: null, authReady: true, bootstrapped: true });
    },

    bootstrap: async () => {
      bindGlobalAuthListener();
      if (get().bootstrapped) return;
      if (bootstrapPromise) return bootstrapPromise;

      bootstrapPromise = (async () => {
        try {
          const existing = getStoredAccessToken();
          if (existing) {
            scheduleSilentRefresh();
            await get().refreshUser();
            return;
          }

          const refreshed = await refreshAccessToken().catch(() => null);
          if (refreshed) {
            scheduleSilentRefresh();
            await get().refreshUser();
          } else {
            clearSilentRefresh();
            set({ user: null, authReady: true, bootstrapped: true });
          }
        } finally {
          bootstrapPromise = null;
        }
      })();

      return bootstrapPromise;
    },
  };
});
