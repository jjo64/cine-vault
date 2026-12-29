export type AuthUser = {
  id: number;
  username: string;
  avatar_url?: string | null;
  membership?: string | null;
  role?: string | null;
  two_factor_enabled?: boolean | null;
};

type TwoFactorActivateResponse = {
  qr: string;
  secreto: string;
};

type TwoFactorConfirmResponse = {
  recoveryCodes?: string[];
};

type RecoveryCodesStatusResponse = {
  remaining: number;
};

const API_URL = String(
  import.meta.env.VITE_API_URL || "https://api.cinevault.art",
)
  .trim()
  .replace(/\/+$/, "");
const GOOGLE_REDIRECT_URI_ENV = String(
  import.meta.env.VITE_GOOGLE_REDIRECT_URI || "",
).trim();
const GOOGLE_REDIRECT_URI_PROD =
  "https://api.cinevault.art/api/auth/google/callback";
const GOOGLE_REDIRECT_URI_DEV =
  "http://localhost:4000/api/auth/google/callback";
const ACCESS_TOKEN_KEY = "token";
const USER_HINT_KEY = "cinevault:user_hint";
const AUTH_STORAGE_MODE_RAW = String(
  import.meta.env.VITE_AUTH_STORAGE_MODE || "hybrid",
).toLowerCase();
const COOKIE_ONLY_MODES = new Set(["cookie", "cookie-only"]);
const IS_COOKIE_ONLY_MODE = COOKIE_ONLY_MODES.has(AUTH_STORAGE_MODE_RAW);
let refreshInFlight: Promise<string | null> | null = null;
let volatileAccessToken: string | null = null;
let refreshBlockedUntil = 0;
let lastAuthEventState: boolean | null = null;
let currentUserInFlight: Promise<AuthUser> | null = null;
let cachedCurrentUser: { user: AuthUser; token: string; expiresAt: number } | null = null;

export const notifyAuthStateChanged = (authenticated: boolean) => {
  if (lastAuthEventState === authenticated) return;
  lastAuthEventState = authenticated;
  window.dispatchEvent(
    new CustomEvent("auth-state-changed", { detail: { authenticated } }),
  );
};

export const isCookieOnlyAuthMode = () => IS_COOKIE_ONLY_MODE;

export const getStoredAccessToken = () => {
  if (volatileAccessToken) return volatileAccessToken;
  if (IS_COOKIE_ONLY_MODE) {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    return null;
  }

  const raw = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (!raw) return null;

  const token = raw.trim();
  // Clean up accidental placeholders left in storage.
  if (!token || token === "undefined" || token === "null") {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    return null;
  }

  return token;
};

export const setStoredAccessToken = (token: string) => {
  volatileAccessToken = token;
  cachedCurrentUser = null;
  currentUserInFlight = null;
  if (!IS_COOKIE_ONLY_MODE) {
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
  }
};

export const clearStoredAccessToken = () => {
  volatileAccessToken = null;
  cachedCurrentUser = null;
  currentUserInFlight = null;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(USER_HINT_KEY);
};

export const getCachedUserHint = (): AuthUser | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
    if (
      parsed &&
      typeof parsed.id === "number" &&
      typeof parsed.username === "string" &&
      parsed.username.trim().length > 0
    ) {
      return parsed as AuthUser;
    }
    return null;
  } catch {
    return null;
  }
};

export const setCachedUserHint = (user: AuthUser | null) => {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      localStorage.removeItem(USER_HINT_KEY);
      return;
    }
    localStorage.setItem(
      USER_HINT_KEY,
      JSON.stringify({
        id: user.id,
        username: user.username,
        avatar_url: user.avatar_url ?? null,
        membership: user.membership ?? null,
        role: user.role ?? null,
        two_factor_enabled: user.two_factor_enabled ?? null,
      }),
    );
  } catch {
    // noop
  }
};

export const getGoogleRedirectUri = () => {
  if (GOOGLE_REDIRECT_URI_ENV) return GOOGLE_REDIRECT_URI_ENV;

  if (typeof window !== "undefined") {
    const isLocalHost = ["localhost", "127.0.0.1"].includes(
      window.location.hostname,
    );
    if (isLocalHost) return GOOGLE_REDIRECT_URI_DEV;
  }

  return GOOGLE_REDIRECT_URI_PROD;
};

export const buildGoogleOAuthUrl = () => {
  const oauthUrl = new URL(`${API_URL}/api/auth/google`);
  oauthUrl.searchParams.set("redirect_uri", getGoogleRedirectUri());
  return oauthUrl.toString();
};

export async function refreshAccessToken(): Promise<string | null> {
  if (Date.now() < refreshBlockedUntil) return null;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST",
      credentials: "include",
    });

    if (!res.ok) {
      clearStoredAccessToken();
      refreshBlockedUntil = Date.now() + 5000;
      notifyAuthStateChanged(false);
      return null;
    }

    const data = (await res.json()) as { accessToken?: string };
    if (!data.accessToken) {
      clearStoredAccessToken();
      refreshBlockedUntil = Date.now() + 5000;
      notifyAuthStateChanged(false);
      return null;
    }

    refreshBlockedUntil = 0;
    setStoredAccessToken(data.accessToken);
    notifyAuthStateChanged(true);
    return data.accessToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

type AuthorizedFetchOptions = {
  retryOn401?: boolean;
  allowRefreshWithoutToken?: boolean;
};

export async function authorizedFetch(
  path: string,
  init: RequestInit = {},
  options: AuthorizedFetchOptions = {},
): Promise<Response> {
  const { retryOn401 = true, allowRefreshWithoutToken = true } = options;

  const perform = async (token: string | null) => {
    const headers = new Headers(init.headers || {});
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      credentials: "include",
    });
  };

  let token = getStoredAccessToken();
  if (!token && allowRefreshWithoutToken && path !== "/api/auth/refresh") {
    token = await refreshAccessToken();
  }

  let response = await perform(token);

  if (response.status === 401 && retryOn401 && path !== "/api/auth/refresh") {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      response = await perform(refreshed);
    }
  }

  if (response.status === 401) {
    clearStoredAccessToken();
    notifyAuthStateChanged(false);
  }

  return response;
}

export async function authorizedJson<T>(
  path: string,
  init: RequestInit = {},
  options: AuthorizedFetchOptions = {},
): Promise<T> {
  const response = await authorizedFetch(path, init, options);
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Error ${response.status}`);
  }

  if (response.status === 204) return {} as T;
  return (await response.json()) as T;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Usuario no autorizado");
  }

  if (
    cachedCurrentUser &&
    cachedCurrentUser.token === token &&
    Date.now() < cachedCurrentUser.expiresAt
  ) {
    return cachedCurrentUser.user;
  }

  if (currentUserInFlight) {
    return currentUserInFlight;
  }

  currentUserInFlight = (async () => {
    // Important: user presence checks should not silently refresh a logged-out session.
    const res = await authorizedFetch(
      "/api/auth/verify",
      {},
      {
        allowRefreshWithoutToken: false,
      },
    );

    if (!res.ok) {
      throw new Error("Usuario no autorizado");
    }

    const user = (await res.json()) as AuthUser;
    const latestToken = getStoredAccessToken() || token;
    cachedCurrentUser = {
      user,
      token: latestToken,
      expiresAt: Date.now() + 15000,
    };
    setCachedUserHint(user);
    return user;
  })().finally(() => {
    currentUserInFlight = null;
  });

  return currentUserInFlight;
}

export async function logoutCurrentUser() {
  const token = getStoredAccessToken();

  // Optimistic logout: update local auth state immediately.
  clearStoredAccessToken();
  notifyAuthStateChanged(false);

  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
    });
  } catch {
    // Local logout already happened; network failure should not block UI state.
  }
}

export async function finalizeOAuthCallback(): Promise<string> {
  const refreshed = await refreshAccessToken();
  if (!refreshed) {
    throw new Error("No se pudo completar la autenticacion con Google");
  }

  return refreshed;
}

export async function verifyTwoFactorLogin(
  codigo: string,
  tokenTemporal: string,
  rememberDevice = false,
): Promise<string> {
  const response = await fetch(`${API_URL}/api/auth/2fa/verificar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ codigo, tokenTemporal, rememberDevice }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    accessToken?: string;
    message?: string;
  };

  if (!response.ok || !data.accessToken) {
    throw new Error(data.message || "No se pudo verificar el codigo 2FA");
  }

  setStoredAccessToken(data.accessToken);
  notifyAuthStateChanged(true);
  return data.accessToken;
}

const parseApiErrorMessage = async (response: Response, fallback: string) => {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
    error?: { message?: string };
  } | null;

  return payload?.error?.message || payload?.message || fallback;
};

export async function activateTwoFactor(): Promise<TwoFactorActivateResponse> {
  const response = await authorizedFetch("/api/auth/2fa/activar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  if (!response.ok) {
    throw new Error(
      await parseApiErrorMessage(response, "No se pudo generar el QR de 2FA"),
    );
  }

  return (await response.json()) as TwoFactorActivateResponse;
}

export async function confirmTwoFactor(
  codigo: string,
): Promise<TwoFactorConfirmResponse> {
  const response = await authorizedFetch("/api/auth/2fa/confirmar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo }),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiErrorMessage(response, "No se pudo confirmar 2FA"),
    );
  }

  return (await response.json().catch(() => ({}))) as TwoFactorConfirmResponse;
}

export async function disableTwoFactor(codigo: string): Promise<void> {
  const response = await authorizedFetch("/api/auth/2fa/desactivar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo }),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiErrorMessage(response, "No se pudo desactivar 2FA"),
    );
  }
}

export async function getRecoveryCodesStatus(): Promise<RecoveryCodesStatusResponse> {
  const response = await authorizedFetch(
    "/api/auth/2fa/recovery-codes/status",
    {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiErrorMessage(
        response,
        "No se pudo obtener estado de recovery codes",
      ),
    );
  }

  return (await response.json()) as RecoveryCodesStatusResponse;
}

export async function regenerateRecoveryCodes(
  codigo: string,
): Promise<string[]> {
  const response = await authorizedFetch(
    "/api/auth/2fa/recovery-codes/regenerar",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo }),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiErrorMessage(
        response,
        "No se pudieron regenerar los recovery codes",
      ),
    );
  }

  const payload = (await response.json().catch(() => ({}))) as {
    recoveryCodes?: string[];
  };
  return Array.isArray(payload.recoveryCodes) ? payload.recoveryCodes : [];
}
