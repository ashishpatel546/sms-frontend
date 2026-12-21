'use client';
import { getEnv, getSchoolSlug } from './env';

const TOKEN_KEY = 'auth_token';
const REFRESH_TOKEN_KEY = 'refresh_token';

export interface AuthUser {
  sub: number;
  /**
   * The PRIMARY role. Unchanged and still the headline role everywhere a
   * single word is shown ("Signed in as Admin"). Never removed — read this
   * when you want the user's main identity, not their capabilities.
   */
  role: string;
  /**
   * Effective roles — primary ∪ any additional roles granted from the admin
   * panel. Optional on purpose: access tokens live for 7 days, so for a week
   * after the backend shipped this claim most tokens in the wild still carry
   * only `role`. Read it through `getEffectiveRoles()`, which falls back.
   */
  roles?: string[];
  firstName: string;
  lastName: string;
  mustChangePassword: boolean;
  mobile?: string;
  staffId?: number;
}

export function setToken(token: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TOKEN_KEY, token);
  }
}

export function setTokens(accessToken: string, refreshToken: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function getToken(): string | null {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(TOKEN_KEY);
  }
  return null;
}

export function getRefreshToken(): string | null {
  if (typeof window !== 'undefined') {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }
  return null;
}

export function removeToken(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    // Clear user-specific UI state so it doesn't bleed into the next account
    localStorage.removeItem('examPrefStartTime');
    localStorage.removeItem('examPrefEndTime');
  }
}

export function getUser(): AuthUser | null {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload as AuthUser;
  } catch {
    removeToken();
    return null;
  }
}

export function isAuthenticated(): boolean {
  return getUser() !== null;
}

/**
 * Every role the signed-in user holds — primary first, then any additional
 * roles, deduped. Mirrors `effectiveRoles()` on the backend.
 *
 * A token minted before multi-role shipped has no `roles[]` claim, so it falls
 * back to `[role]` and behaves exactly as it did before. Returns `[]` when
 * nobody is signed in.
 */
export function getEffectiveRoles(user?: AuthUser | null): string[] {
  const actor = user === undefined ? getUser() : user;
  if (!actor) return [];
  const out: string[] = [];
  const add = (value: unknown) => {
    if (typeof value !== 'string' || !value || out.includes(value)) return;
    out.push(value);
  };
  add(actor.role);
  if (Array.isArray(actor.roles)) actor.roles.forEach(add);
  return out;
}

/** Does the signed-in user hold this exact role, primary or additional? */
export function hasRole(role: string, user?: AuthUser | null): boolean {
  return getEffectiveRoles(user).includes(role);
}

/** Does the signed-in user hold ANY of these exact roles? */
export function hasAnyRole(roles: readonly string[], user?: AuthUser | null): boolean {
  const held = getEffectiveRoles(user);
  return roles.some((r) => held.includes(r));
}

/** Returns true if the stored access token is missing or past its expiry time. */
export function isTokenExpired(): boolean {
  const token = getToken();
  if (!token) return true;
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const exp = payload.exp as number | undefined;
    return exp ? Date.now() / 1000 > exp : false;
  } catch {
    return true;
  }
}

/**
 * Silently refresh the access token using the stored refresh token.
 * Returns true if the refresh succeeded and new tokens were stored.
 * Returns false if the refresh token is missing or the server rejected it.
 * Throws if there is a network error (caller should NOT log out in that case).
 */
export async function silentRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  const API_BASE_URL = getEnv('API_URL') || 'http://localhost:5000';
  const slug = getSchoolSlug();
  const res = await fetch(`${API_BASE_URL}/auth/refresh-token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(slug ? { 'X-School-Slug': slug } : {}),
    },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) return false;
  const data = await res.json();
  setTokens(data.access_token, data.refresh_token ?? refreshToken);
  return true;
}

/**
 * Transient in-memory flag set by the login page when redirecting to /change-password
 * because mustChangePassword is true. Resets automatically on any full page refresh
 * (module re-executes). Survives client-side SPA navigation within the same tab.
 */
let _mustChangePasswordFlow = false;

export function markMustChangePasswordFlow(): void {
  _mustChangePasswordFlow = true;
}

export function isMustChangePasswordFlow(): boolean {
  return _mustChangePasswordFlow;
}

// Guards against re-entry: authFetch's 401 handling can call logout() from
// several places at once
let _loggingOut = false;

export async function logout(): Promise<void> {
  if (typeof window !== 'undefined' && !_loggingOut) {
    _loggingOut = true;
    // Best-effort push cleanup so the next account on this browser cannot
    // receive this account's notifications. Time-boxed so logout never hangs.
    try {
      const { unsubscribeFromPushNotifications } = await import(
        './push-notifications'
      );
      const endpoint = await Promise.race([
        unsubscribeFromPushNotifications(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (endpoint) {
        const API_BASE_URL = getEnv('API_URL') || 'http://localhost:5000';
        // Plain fetch, not authFetch: logout often runs from a 401 path where
        // the token is already dead — authFetch's refresh flow would recurse
        // back into logout. keepalive lets the request outlive the redirect.
        // If it fails, the browser-side unsubscribe above already killed the
        // endpoint and the backend garbage-collects the row on next push (410).
        fetch(`${API_BASE_URL}/api/app-notifications/subscriptions`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ endpoint }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Never block logout on push cleanup
    }
  }
  removeToken();
  window.location.href = '/';
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const slug = getSchoolSlug();
  if (slug) headers['X-School-Slug'] = slug;
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

// ── Refresh token state ────────────────────────────────────────
let isRefreshing = false;
// Subscribers waiting for the in-flight refresh; null token means refresh failed
let refreshSubscribers: ((token: string | null) => void)[] = [];
let refreshAbortController: AbortController | null = null;

function onRefreshed(token: string) {
  refreshSubscribers.forEach((cb) => cb(token));
  refreshSubscribers = [];
}

/** Notify all queued subscribers that the refresh failed so they can resolve (not hang). */
function onRefreshFailed() {
  refreshSubscribers.forEach((cb) => cb(null));
  refreshSubscribers = [];
}

function addRefreshSubscriber(callback: (token: string | null) => void) {
  refreshSubscribers.push(callback);
}

/**
 * Call this when the app returns to the foreground (visibilitychange → visible).
 * If a token refresh was in-flight when the OS backgrounded the PWA (Android will
 * abort the fetch), this resets the stuck flag so the next API call can retry.
 * Register this once in the root layout via useEffect.
 */
export function resetRefreshState(): void {
  if (isRefreshing) {
    refreshAbortController?.abort();
    isRefreshing = false;
    onRefreshFailed();
  }
}

export async function authFetch(
  url: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAuthHeaders(),
    ...((options.headers as Record<string, string>) || {}),
  };

  // If body is FormData, remove Content-Type so the browser sets it automatically with the correct boundary
  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  let res = await fetch(url, { ...options, headers });

  // Handle 401 Unauthorized globally
  if (res.status === 401) {
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      logout();
      return res;
    }

    if (isRefreshing) {
      // Wait for the existing refresh to finish before retrying
      return new Promise((resolve) => {
        addRefreshSubscriber(async (newToken) => {
          if (!newToken) {
            // Refresh failed — return a 401 so callers handle it gracefully
            resolve(new Response(null, { status: 401 }));
            return;
          }
          const newHeaders = {
            ...headers,
            Authorization: `Bearer ${newToken}`,
          };
          resolve(await fetch(url, { ...options, headers: newHeaders }));
        });
      });
    }

    isRefreshing = true;
    refreshAbortController = new AbortController();
    // Safety timeout: if refresh fetch hangs for 15 s, abort it
    const timeoutId = setTimeout(() => refreshAbortController?.abort(), 15_000);

    try {
      const API_BASE_URL = getEnv('API_URL') || 'http://localhost:5000';
      const slug = getSchoolSlug();
      const refreshRes = await fetch(`${API_BASE_URL}/auth/refresh-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(slug ? { 'X-School-Slug': slug } : {}),
        },
        body: JSON.stringify({ refreshToken }),
        signal: refreshAbortController.signal,
      });

      if (!refreshRes.ok) {
        // Server explicitly rejected the refresh token — session is truly expired
        onRefreshFailed();
        logout();
        return new Response(null, { status: 401 });
      }

      const data = await refreshRes.json();
      setTokens(data.access_token, data.refresh_token || refreshToken);
      onRefreshed(data.access_token);

      // Retry the original request with the new access token
      const newHeaders = {
        ...headers,
        Authorization: `Bearer ${data.access_token}`,
      };
      res = await fetch(url, { ...options, headers: newHeaders });
    } catch (error) {
      onRefreshFailed();
      // Only log out if it's a genuine auth rejection, NOT a transient network error or abort.
      // Transient errors (offline, Cloudflare 5xx, Android background abort) must not log the user out.
      const isNetworkError =
        error instanceof TypeError ||
        (error as { name?: string } | null)?.name === 'AbortError';
      if (!isNetworkError) {
        logout();
      }
      // Re-throw so callers know the request failed
      throw error;
    } finally {
      clearTimeout(timeoutId);
      isRefreshing = false;
      refreshAbortController = null;
    }
  }

  if (res.status === 503 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('service-unavailable'));
  }

  // Surface the server's own refusal message app-wide. Most screens catch
  // errors with a generic "Failed to X, please try again", which hides the
  // one thing a 403 always carries: WHY (e.g. a read-only support session,
  // or a role below the route's minimum). `SupportSessionNotices` in the
  // root layout listens and shows it; pages keep their local handling.
  if (res.status === 403 && typeof window !== 'undefined') {
    void res
      .clone()
      .json()
      .then((body: { message?: string | string[]; code?: string }) => {
        // Not a refusal the user can act on here: the page explains it in
        // place (My Attendance offers a super admin "Add my staff profile").
        if (body?.code === 'NO_STAFF_PROFILE') return;
        const message = Array.isArray(body?.message)
          ? body.message[0]
          : body?.message;
        if (message) {
          window.dispatchEvent(
            new CustomEvent('access-denied', { detail: { message } }),
          );
        }
      })
      .catch(() => {});
  }

  return res;
}

export function getDashboardRoute(role: string): string {
  if (role === 'PARENT') return '/parent-dashboard';
  return '/dashboard';
}
