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
