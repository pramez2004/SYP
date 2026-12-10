import axios, { type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL, API_ENDPOINTS } from '../constants/config';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from '../utils/secureTokenStorage';

declare module 'axios' {
  interface AxiosRequestConfig {
    authSession?: number;
    authRetried?: boolean;
  }
}

let session = 0;
let tokenSession: number | undefined = session;
let tokenWrites = Promise.resolve();
let onUnauthorizedCallback: ((current: number) => void) | null = null;

export function currentAuthSession() {
  return session;
}

export function isAuthSessionCurrent(expected: number) {
  return expected === session;
}

export function startAuthSession() {
  session += 1;
  return session;
}

function requireSession(expected: number) {
  if (!isAuthSessionCurrent(expected)) throw new axios.CanceledError('The account session changed.');
}

export function writeSessionTokens(expected: number, credentials?: { access: string; refresh?: string }) {
  const write = tokenWrites.then(async () => {
    requireSession(expected);
    if (credentials) {
      await setTokens(credentials.access, credentials.refresh);
    } else {
      await clearTokens();
    }
    requireSession(expected);
    tokenSession = credentials ? expected : undefined;
  });
  tokenWrites = write.catch(() => {});
  return write;
}

export function setOnUnauthorizedCallback(callback: ((current: number) => void) | null) {
  onUnauthorizedCallback = callback;
}

async function readSessionToken(expected: number, load: () => Promise<string | null>) {
  requireSession(expected);
  await tokenWrites;
  requireSession(expected);
  if (tokenSession !== expected) return null;
  const token = await load();
  requireSession(expected);
  return token;
}

function isPublicAuthRequest(config: InternalAxiosRequestConfig) {
  const url = config.url;
  return url === API_ENDPOINTS.TOKEN || url === API_ENDPOINTS.TOKEN_REFRESH ||
    url === API_ENDPOINTS.REGISTER || url === API_ENDPOINTS.PASSWORD_RESET ||
    url === API_ENDPOINTS.PASSWORD_RESET_CONFIRM;
}

const transport = axios.getAdapter(axios.defaults.adapter);
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
  adapter: async (config) => {
    const expected = config.authSession!;
    requireSession(expected);
    if (!isPublicAuthRequest(config)) {
      const token = await readSessionToken(expected, getAccessToken);
      requireSession(expected);
      if (token) config.headers.set('Authorization', `Bearer ${token}`);
      else config.headers.delete('Authorization');
    }
    return transport(config);
  },
});

// Capture the caller's logical session before any asynchronous interceptor or token read.
apiClient.interceptors.request.use((config) => {
  config.authSession ??= currentAuthSession();
  return config;
}, undefined, { synchronous: true });

let refresh: { session: number; operation: Promise<void> } | undefined;

async function refreshSession(expected: number) {
  try {
    const refreshToken = await readSessionToken(expected, getRefreshToken);
    requireSession(expected);
    if (!refreshToken) throw new Error('No refresh token available');
    const { data } = await axios.post(`${API_BASE_URL}${API_ENDPOINTS.TOKEN_REFRESH}`, {
      refresh: refreshToken,
    }, { timeout: 15000 });
    requireSession(expected);
    await writeSessionTokens(expected, data);
  } catch (error) {
    if (isAuthSessionCurrent(expected)) {
      const next = startAuthSession();
      try {
        await writeSessionTokens(next);
      } finally {
        if (isAuthSessionCurrent(next)) onUnauthorizedCallback?.(next);
      }
    }
    throw error;
  }
}

apiClient.interceptors.response.use(
  (response) => {
    requireSession(response.config.authSession!);
    return response;
  },
  async (error) => {
    const request = error.config as InternalAxiosRequestConfig | undefined;
    if (!request || request.authSession === undefined) throw error;
    const expected = request.authSession;
    requireSession(expected);
    if (error.response?.status !== 401 || request.authRetried || isPublicAuthRequest(request)) throw error;
    request.authRetried = true;

    const latestToken = await readSessionToken(expected, getAccessToken);
    requireSession(expected);
    if (latestToken && request.headers.get('Authorization') !== `Bearer ${latestToken}`) {
      return apiClient(request);
    }
    if (refresh?.session !== expected) {
      const operation = refreshSession(expected).finally(() => {
        if (refresh?.session === expected) refresh = undefined;
      });
      refresh = { session: expected, operation };
    }
    await refresh.operation;
    requireSession(expected);
    return apiClient(request);
  },
);

export async function endAuthSession(expected: number) {
  let oldAccess: string | null = null;
  let oldRefresh: string | null = null;
  const clear = tokenWrites.then(async () => {
    requireSession(expected);
    try {
      [oldAccess, oldRefresh] = await Promise.all([getAccessToken(), getRefreshToken()]);
    } finally {
      await clearTokens();
    }
  });
  tokenWrites = clear.catch(() => {});
  await clear;
  if (oldAccess && oldRefresh) {
    await axios.post(`${API_BASE_URL}${API_ENDPOINTS.LOGOUT}`, { refresh: oldRefresh }, {
      headers: { Authorization: `Bearer ${oldAccess}` }, timeout: 15000,
    });
  }
}

export default apiClient;
