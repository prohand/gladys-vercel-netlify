// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`).
//
// `deployments`: the state of every project at a glance — three counters
// (ready, in progress, failed), the list of the projects with the status of
// their latest deployment (failures first), and a refresh button. Declarative
// content only: the core renders it with its own theme and translations.
//
// Each entry of WIDGETS is keyed by the widget `key` and exposes:
//   - get(gladys, { settings, language, units, config, monitor }): content;
//   - action(gladys, { actionKey, params, settings, config, monitor }): a
//     tapped `button` carrying an `action`.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { findPlatform } from './devices/index.js';
import { DEPLOYMENT_STATUSES, isInProgress } from './devices/statuses.js';
import { localize, statusLabel } from './i18n.js';
import { platformErrorMessage } from './monitor.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const DEPLOYMENTS_WIDGET = 'deployments';

// Value of the `platform` setting showing every platform.
export const ALL_PLATFORMS = 'all';

// Keys of the `button` actions the content declares.
export const WIDGET_ACTIONS = { REFRESH: 'refresh' };

// The status component holds 10 rows at most.
const MAX_ROWS = 10;

const STATUS_COLORS = {
  [DEPLOYMENT_STATUSES.QUEUED]: WIDGET_COLORS.INFO,
  [DEPLOYMENT_STATUSES.BUILDING]: WIDGET_COLORS.INFO,
  [DEPLOYMENT_STATUSES.READY]: WIDGET_COLORS.SUCCESS,
  [DEPLOYMENT_STATUSES.ERROR]: WIDGET_COLORS.DANGER,
  [DEPLOYMENT_STATUSES.CANCELED]: WIDGET_COLORS.WARNING,
};

// Failures first: they are what the user opens the dashboard for.
const STATUS_ORDER = {
  [DEPLOYMENT_STATUSES.ERROR]: 0,
  [DEPLOYMENT_STATUSES.BUILDING]: 1,
  [DEPLOYMENT_STATUSES.QUEUED]: 2,
  [DEPLOYMENT_STATUSES.CANCELED]: 3,
  [DEPLOYMENT_STATUSES.READY]: 4,
};

const PLATFORM_ICONS = { vercel: 'triangle', netlify: 'globe' };

const TEXTS = {
  ready: { en: 'Ready', fr: 'En ligne', de: 'Bereit', es: 'Listos' },
  inProgress: { en: 'In progress', fr: 'En cours', de: 'Laufend', es: 'En curso' },
  failed: { en: 'Failed', fr: 'En échec', de: 'Fehlerhaft', es: 'Fallidos' },
  refresh: { en: 'Refresh', fr: 'Rafraîchir', de: 'Aktualisieren', es: 'Actualizar' },
  refreshed: {
    en: 'Deployments refreshed.',
    fr: 'Déploiements rafraîchis.',
    de: 'Deployments aktualisiert.',
    es: 'Despliegues actualizados.',
  },
  noProject: {
    en: 'No project found on the configured accounts.',
    fr: 'Aucun projet trouvé sur les comptes configurés.',
    de: 'Keine Projekte in den konfigurierten Konten gefunden.',
    es: 'No se encontró ningún proyecto en las cuentas configuradas.',
  },
  notConfigured: {
    en: 'Enter a Vercel or Netlify token in the integration configuration.',
    fr: "Saisissez un jeton Vercel ou Netlify dans la configuration de l'intégration.",
    de: 'Geben Sie in der Konfiguration der Integration ein Vercel- oder Netlify-Token ein.',
    es: 'Introduzca un token de Vercel o Netlify en la configuración de la integración.',
  },
  noDeployment: {
    en: 'No deployment',
    fr: 'Aucun déploiement',
    de: 'Kein Deployment',
    es: 'Sin despliegue',
  },
};

const truncate = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

function compareProjects(a, b) {
  const order = (p) => (p.deployment ? STATUS_ORDER[p.deployment.status] : 5);
  return (
    order(a) - order(b) ||
    (b.deployment?.created_at ?? '').localeCompare(a.deployment?.created_at ?? '') ||
    a.name.localeCompare(b.name)
  );
}

function projectRow(project) {
  const { deployment } = project;
  const value = deployment
    ? localize((language) => {
        const label = statusLabel(deployment.status)[language];
        return truncate(deployment.branch ? `${label} · ${deployment.branch}` : label, 40);
      })
    : TEXTS.noDeployment;
  return {
    label: truncate(project.name, 40),
    icon: PLATFORM_ICONS[project.platform],
    value,
    color: deployment ? STATUS_COLORS[deployment.status] : WIDGET_COLORS.NEUTRAL,
  };
}

/** Build the `deployments` content from the monitor's last refresh. */
export function buildDeploymentsContent(summary, { settings = {}, config }) {
  const platformFilter = settings.platform ?? ALL_PLATFORMS;
  const shown = (key) => platformFilter === ALL_PLATFORMS || platformFilter === key;
  const projects = summary.projects.filter((project) => shown(project.platform));
  const deployments = projects.map((project) => project.deployment).filter(Boolean);
  const failed = deployments.filter((d) => d.status === DEPLOYMENT_STATUSES.ERROR).length;
  const components = [];
  // The monitor refreshes at the configured pace and nudges the widget after
  // every change (see index.js): the TTL is only a safety net.
  const content = { ttl_seconds: config.poll_frequency, components };

  if (!summary.configured.some(shown)) {
    components.push({ type: 'text', variant: 'body', text: TEXTS.notConfigured });
    return content;
  }

  components.push(
    {
      type: 'value',
      label: TEXTS.ready,
      icon: 'check-circle',
      value: deployments.filter((d) => d.status === DEPLOYMENT_STATUSES.READY).length,
      color: WIDGET_COLORS.SUCCESS,
    },
    {
      type: 'value',
      label: TEXTS.inProgress,
      icon: 'loader',
      value: deployments.filter((d) => isInProgress(d.status)).length,
      color: WIDGET_COLORS.INFO,
    },
    {
      type: 'value',
      label: TEXTS.failed,
      icon: 'alert-triangle',
      value: failed,
      color: failed > 0 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
    },
  );

  const errors = summary.errors.filter((entry) => shown(entry.platform));
  if (errors.length > 0) {
    const messages = errors.map(({ platform, error }) =>
      platformErrorMessage(findPlatform(platform).label, error),
    );
    components.push({
      type: 'text',
      variant: 'caption',
      text: localize((language) =>
        truncate(messages.map((message) => message[language]).join(' '), 80),
      ),
    });
  }

  if (projects.length === 0) {
    components.push({ type: 'text', variant: 'body', text: TEXTS.noProject });
  } else {
    components.push({
      type: 'status',
      items: [...projects].sort(compareProjects).slice(0, MAX_ROWS).map(projectRow),
    });
  }

  components.push({
    type: 'button',
    label: TEXTS.refresh,
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: WIDGET_ACTIONS.REFRESH },
  });
  return content;
}

export const WIDGETS = {
  [DEPLOYMENTS_WIDGET]: {
    async get(gladys, { settings, config, monitor }) {
      logger.debug(`onWidgetGet <- ${DEPLOYMENTS_WIDGET}`);
      return buildDeploymentsContent(monitor.summary(), { settings, config });
    },

    // Resolve an optional toast; after a successful action the core drops
    // the cached content and every open dashboard refetches it.
    async action(gladys, { actionKey, config, monitor }) {
      logger.info(`onWidgetAction <- ${DEPLOYMENTS_WIDGET}.${actionKey}`);
      if (actionKey === WIDGET_ACTIONS.REFRESH) {
        await monitor.refresh(config);
        return TEXTS.refreshed;
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now instead of
 * waiting for the content TTL (rate-limited core-side to 1 per 10 s per
 * widget, dropped silently while disconnected).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
