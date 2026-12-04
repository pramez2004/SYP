import axios from 'axios';

/**
 * Extract a short, human-readable error message from an API or network error.
 * Never returns raw backend JSON strings.
 */
export function extractReadableError(
  error: unknown,
  fallback: string,
  networkFallback?: string,
): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return networkFallback || fallback;
    }

    const data = error.response.data;
    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed && !trimmed.startsWith('<') && !trimmed.startsWith('{')) {
        return trimmed;
      }
      return fallback;
    }

    if (data && typeof data === 'object') {
      const record = data as Record<string, unknown>;
      for (const key of ['detail', 'message', 'error']) {
        const val = record[key];
        if (typeof val === 'string' && val.trim()) {
          return val.trim();
        }
      }

      for (const value of Object.values(record)) {
        if (typeof value === 'string' && value.trim()) {
          return value.trim();
        }
        if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
          return value[0].trim();
        }
      }
    }
  } else if (error instanceof Error && error.message && !error.message.startsWith('{')) {
    return error.message;
  }

  return fallback;
}

export interface LoginErrorStrings {
  loginFailed: string;
  loginAccountNotFound: string;
  loginAccountInactive: string;
  loginIncorrectPassword: string;
}

/**
 * Map backend login 401 codes/messages to localized EN/NE copy cleanly.
 */
export function extractLoginError(
  error: unknown,
  loginStrings: LoginErrorStrings,
  networkFallback?: string,
): string {
  if (axios.isAxiosError(error) && error.response?.data && typeof error.response.data === 'object') {
    const record = error.response.data as Record<string, unknown>;
    const code = typeof record.code === 'string' ? record.code.trim().toLowerCase() : '';
    const detail = typeof record.detail === 'string' ? record.detail.trim().toLowerCase() : '';

    if (code === 'account_not_found' || detail.includes('no account found')) {
      return loginStrings.loginAccountNotFound;
    }
    if (code === 'account_inactive' || detail.includes('deactivated')) {
      return loginStrings.loginAccountInactive;
    }
    if (code === 'incorrect_password' || detail.includes('password you entered is incorrect')) {
      return loginStrings.loginIncorrectPassword;
    }
  }

  return extractReadableError(error, loginStrings.loginFailed, networkFallback);
}
