// -----------------------------------------------------------------------------
// Texts shown by the code (widget, action messages, connection status), in the
// four languages of the manifest. Gladys picks the user's language from a
// multi-language object, with `en` as the fallback.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/** Build a multi-language object from a `(language) => string` function. */
export function localize(fn) {
  return Object.fromEntries(LANGUAGES.map((language) => [language, fn(language)]));
}

/** Labels of the normalized deployment statuses (see src/devices/index.js). */
export const STATUS_LABELS = {
  queued: { en: 'Queued', fr: 'En attente', de: 'Wartend', es: 'En cola' },
  building: { en: 'Building', fr: 'En cours', de: 'Wird gebaut', es: 'Compilando' },
  ready: { en: 'Ready', fr: 'En ligne', de: 'Bereit', es: 'Listo' },
  error: { en: 'Failed', fr: 'Échec', de: 'Fehlgeschlagen', es: 'Fallido' },
  canceled: { en: 'Canceled', fr: 'Annulé', de: 'Abgebrochen', es: 'Cancelado' },
};

/** Label of a status, falling back to the raw key for an unexpected one. */
export function statusLabel(status) {
  return STATUS_LABELS[status] ?? localize(() => String(status));
}
