import { appStorage } from './storage';

const TOKEN_KEY = 'saferoute_session_v1';
let expiredHandler: (() => void) | null = null;

export const session = {
  get: () => appStorage.getItem(TOKEN_KEY),
  set: (token: string) => appStorage.setItem(TOKEN_KEY, token),
  clear: () => appStorage.removeItem(TOKEN_KEY),
  onExpired: (handler: () => void) => {
    expiredHandler = handler;
  },
};

/** fetch() with the session token attached. */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = await session.get();
  const headers = {
    ...(options.headers as Record<string, string> | undefined),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && token) {
    await session.clear();
    expiredHandler?.();
  }
  return res;
}
