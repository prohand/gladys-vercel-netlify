// -----------------------------------------------------------------------------
// Minimal JSON client for the Vercel and Netlify REST APIs (Node's native
// `fetch`, no dependency).
//
// The bearer token travels only in the Authorization header: it never appears
// in a URL, an error message or a log line.
// -----------------------------------------------------------------------------

const REQUEST_TIMEOUT_MS = 15_000;

/** Error of a platform API, carrying the HTTP status (0 for a network error). */
export class PlatformApiError extends Error {
  constructor(platform, status, message) {
    super(message);
    this.name = 'PlatformApiError';
    this.platform = platform;
    this.status = status;
  }

  /** True when the token itself is refused (expired, revoked, wrong scope). */
  get unauthorized() {
    return this.status === 401 || this.status === 403;
  }
}

/**
 * Call a platform API and resolve its JSON body.
 * @param {string} platform 'vercel' | 'netlify' (for the error messages)
 * @param {string} url absolute https URL, without any secret in it
 * @param {{ token: string, method?: string, body?: unknown }} options
 */
export async function requestJson(platform, url, { token, method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new PlatformApiError(platform, 0, `${platform} unreachable: ${err.message}`);
  }
  if (!response.ok) {
    // The body of an API error is short and token-free (Vercel:
    // `{ error: { message } }`, Netlify: `{ message }`), but stay defensive.
    let detail = '';
    try {
      const payload = await response.json();
      detail = String(payload?.error?.message ?? payload?.message ?? '').slice(0, 200);
    } catch {
      // Not JSON: the status alone tells enough.
    }
    throw new PlatformApiError(
      platform,
      response.status,
      `${platform} HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
    );
  }
  return response.json();
}

/**
 * Map `items` through `fn` with at most `limit` calls in flight: one request
 * per project stays gentle with the platform rate limits.
 */
export async function mapWithLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
