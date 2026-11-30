// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it
// (`gladys.getConfig()`) and notifies every change (`gladys.onConfigUpdated()`).
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined` or a number typed as text.
// -----------------------------------------------------------------------------

// Bounds of the refresh interval, the same as the manifest `min` / `max`.
export const MIN_POLL_FREQUENCY = 60;
export const MAX_POLL_FREQUENCY = 3600;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // Vercel access token (Account settings → Tokens). Empty: Vercel is skipped.
  vercel_token: '',
  // Optional Vercel team id (`team_...`): without it, the token's personal
  // account is read.
  vercel_team_id: '',
  // Netlify personal access token (User settings → Applications). Empty:
  // Netlify is skipped.
  netlify_token: '',
  // Seconds between two reads of the deployments.
  poll_frequency: 300,
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    // A pasted token often carries a trailing space or line break.
    vercel_token: text(raw.vercel_token),
    vercel_team_id: text(raw.vercel_team_id),
    netlify_token: text(raw.netlify_token),
    // Config may arrive as strings from a form; an out-of-range value would
    // hammer the APIs (or never refresh), so it is clamped to the manifest
    // bounds.
    poll_frequency: Number.isFinite(pollFrequency)
      ? Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, Math.round(pollFrequency)))
      : DEFAULT_CONFIG.poll_frequency,
  };
}
