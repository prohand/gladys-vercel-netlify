// -----------------------------------------------------------------------------
// Deployment monitor: the heart of the integration.
//
// Every `poll_frequency` seconds it reads the projects of each configured
// platform with their latest deployment, then:
//   1. publishes the discovered devices (only when the list changed);
//   2. publishes the states of the devices the user created (changed values
//      only, publishChangedStates);
//   3. fires the scene triggers: `deployment_status_changed` when a project
//      has a new deployment or a new status, `platform_unreachable` when a
//      platform that answered stops answering;
//   4. reports the connection status shown in the Configuration screen.
//
// The projects of a platform that fails keep their last known state: an API
// hiccup neither drops devices from the Discovery list nor fires a burst of
// "changed" events when it comes back.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { PLATFORMS, buildProjectDevice, projectIds, projectStates } from './devices/index.js';
import { DEPLOYMENT_STATUSES, isInProgress } from './devices/statuses.js';
import { localize } from './i18n.js';

const logger = createLogger({ name: 'monitor' });

// Scene trigger keys, as declared in the manifest `scene_triggers`. Keys are
// forever: scenes store them.
export const TRIGGERS = {
  DEPLOYMENT_STATUS_CHANGED: 'deployment_status_changed',
  PLATFORM_UNREACHABLE: 'platform_unreachable',
};

// An unchanged status is re-sent every 30 minutes, so it stays recently dated
// in Gladys.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;

const NOT_CONFIGURED_MESSAGE = {
  en: 'Enter a Vercel or Netlify token in the configuration.',
  fr: 'Saisissez un jeton Vercel ou Netlify dans la configuration.',
  de: 'Geben Sie in der Konfiguration ein Vercel- oder Netlify-Token ein.',
  es: 'Introduzca un token de Vercel o Netlify en la configuración.',
};

/** Short, user-facing reason of a platform failure, in the four languages. */
export function platformErrorMessage(label, error) {
  if (error?.unauthorized) {
    return {
      en: `${label}: token refused, create a new one.`,
      fr: `${label} : jeton refusé, créez-en un nouveau.`,
      de: `${label}: Token abgelehnt, erstellen Sie ein neues.`,
      es: `${label}: token rechazado, cree uno nuevo.`,
    };
  }
  return {
    en: `${label} unreachable, retrying at the next refresh.`,
    fr: `${label} injoignable, nouvel essai au prochain rafraîchissement.`,
    de: `${label} nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.`,
    es: `${label} inaccesible, nuevo intento en la próxima actualización.`,
  };
}

export class DeploymentMonitor {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {{ platforms?: object[], onChange?: () => void }} options
   *   `onChange` is called after a refresh that changed what the widget shows.
   */
  constructor(gladys, { platforms = PLATFORMS, onChange } = {}) {
    this.gladys = gladys;
    this.platforms = platforms;
    this.onChange = onChange;
    /** @type {Map<string, object>} device external_id → project snapshot */
    this.projects = new Map();
    /** @type {Map<string, Error>} platform key → error of the last refresh */
    this.platformErrors = new Map();
    // Platforms that answered at least once: only those can become
    // "unreachable" (a wrong token at startup is a configuration problem,
    // reported by the connection status, not a scene event).
    this.reachedPlatforms = new Set();
    this.configuredPlatforms = [];
    this.lastRefreshAt = null;
    this.publishedDevicesSignature = null;
    this.widgetSignature = null;
    this.queue = Promise.resolve();
    this.timer = null;
  }

  /**
   * Read every configured platform and publish what changed. Calls are
   * serialized: a scene action landing during the timer's refresh runs right
   * after it, with its own config.
   * @returns {Promise<ReturnType<DeploymentMonitor['summary']>>}
   */
  refresh(config) {
    const run = this.queue.catch(() => {}).then(() => this.#refresh(config));
    this.queue = run;
    return run;
  }

  /** Refresh now, then every `poll_frequency` seconds (restarts the timer). */
  start(getConfig) {
    this.stop();
    const tick = () =>
      this.refresh(getConfig()).catch((err) => logger.error('Refresh failed', err));
    this.timer = setInterval(tick, getConfig().poll_frequency * 1000);
    return tick();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** The project snapshot of a device external_id (undefined when unknown). */
  findProject(externalId) {
    return this.projects.get(externalId);
  }

  /** Re-publish the discovered devices, even unchanged (scan request). */
  async publishDevices() {
    const devices = [...this.projects.values()].map((project) =>
      buildProjectDevice(this.gladys, project),
    );
    await this.gladys.publishDiscoveredDevices(devices);
    this.publishedDevicesSignature = JSON.stringify(devices);
  }

  /**
   * Publish the cached states of the created devices, without reading the
   * platforms: a device the user just added gets its states right away.
   */
  async publishStates() {
    await this.#publishStates();
  }

  /** Counts and lists the widget, the scene actions and the actions read. */
  summary() {
    const projects = [...this.projects.values()];
    const count = (predicate) =>
      projects.filter((p) => p.deployment && predicate(p.deployment)).length;
    return {
      configured: this.configuredPlatforms.map((platform) => platform.key),
      projects,
      total: projects.length,
      ready: count((d) => d.status === DEPLOYMENT_STATUSES.READY),
      inProgress: count((d) => isInProgress(d.status)),
      failed: count((d) => d.status === DEPLOYMENT_STATUSES.ERROR),
      errors: [...this.platformErrors.entries()].map(([platform, error]) => ({ platform, error })),
      lastRefreshAt: this.lastRefreshAt,
    };
  }

  async #refresh(config) {
    const configured = this.platforms.filter((platform) => platform.isConfigured(config));
    const next = new Map();
    const errors = new Map();
    for (const platform of configured) {
      try {
        const projects = await platform.fetchProjects(config);
        for (const project of projects) {
          const snapshot = { platform: platform.key, ...project };
          snapshot.externalId = projectIds(this.gladys, platform.key, project.platformId).device;
          next.set(snapshot.externalId, snapshot);
        }
      } catch (err) {
        errors.set(platform.key, err);
        logger.warn(`${platform.label} refresh failed: ${err.message}`);
        for (const [externalId, snapshot] of this.projects) {
          if (snapshot.platform === platform.key) {
            next.set(externalId, snapshot);
          }
        }
      }
    }

    const previous = this.projects;
    const previousErrors = this.platformErrors;
    this.projects = next;
    this.platformErrors = errors;
    this.configuredPlatforms = configured;
    this.lastRefreshAt = new Date();

    // Each step is independent: a refused publication must not stop the
    // scene events, nor the other way round.
    await this.#step('publish the devices', () => this.#publishDevicesIfChanged());
    await this.#step('publish the states', () => this.#publishStates());
    await this.#step('fire the scene events', () =>
      this.#fireEvents(previous, previousErrors, configured),
    );
    await this.#step('report the connection status', () =>
      this.#publishConnectionStatus(configured),
    );
    for (const platform of configured) {
      if (!errors.has(platform.key)) {
        this.reachedPlatforms.add(platform.key);
      }
    }
    this.#notifyIfChanged();
    return this.summary();
  }

  async #step(what, fn) {
    try {
      await fn();
    } catch (err) {
      logger.error(`Could not ${what}`, err);
    }
  }

  async #publishDevicesIfChanged() {
    const devices = [...this.projects.values()].map((project) =>
      buildProjectDevice(this.gladys, project),
    );
    const signature = JSON.stringify(devices);
    if (signature !== this.publishedDevicesSignature) {
      await this.gladys.publishDiscoveredDevices(devices);
      this.publishedDevicesSignature = signature;
    }
  }

  async #publishStates() {
    // Gladys drops the states of a device the user did not create: only send
    // those of the created ones, which keeps a large account under the 300
    // states/minute limit. The SDK forgets the remembered values when a
    // device is created, so its states follow at the next refresh.
    const created = new Set((this.gladys.devices ?? []).map((device) => device.external_id));
    const states = [...this.projects.values()]
      .filter((project) => created.has(project.externalId))
      .flatMap((project) => projectStates(this.gladys, project));
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
    }
  }

  async #fireEvents(previous, previousErrors, configured) {
    for (const [externalId, project] of this.projects) {
      const before = previous.get(externalId);
      const { deployment } = project;
      // No baseline (first refresh, new project): nothing CHANGED yet. A
      // restart of the integration must not replay the current statuses.
      if (!before || !deployment) {
        continue;
      }
      const old = before.deployment;
      if (old && old.id === deployment.id && old.status === deployment.status) {
        continue;
      }
      await this.gladys.publishSceneEvent(TRIGGERS.DEPLOYMENT_STATUS_CHANGED, {
        device: externalId,
        platform: project.platform,
        project: project.name,
        status: deployment.status,
        previous_status: old?.id === deployment.id ? old.status : '',
        target: deployment.target,
        url: deployment.url,
        branch: deployment.branch,
        commit: deployment.commit,
        deployment_id: deployment.id,
      });
    }
    for (const platform of configured) {
      const error = this.platformErrors.get(platform.key);
      if (error && !previousErrors.has(platform.key) && this.reachedPlatforms.has(platform.key)) {
        await this.gladys.publishSceneEvent(TRIGGERS.PLATFORM_UNREACHABLE, {
          platform: platform.key,
          unauthorized: Boolean(error.unauthorized),
          error: String(error.message).slice(0, 200),
        });
      }
    }
  }

  async #publishConnectionStatus(configured) {
    if (configured.length === 0) {
      await this.gladys.setConnectionStatus(false, NOT_CONFIGURED_MESSAGE);
      return;
    }
    const failing = configured.filter((platform) => this.platformErrors.has(platform.key));
    if (failing.length === configured.length) {
      // Nothing answers: show the reason of the first platform.
      const [platform] = failing;
      await this.gladys.setConnectionStatus(
        false,
        platformErrorMessage(platform.label, this.platformErrors.get(platform.key)),
      );
      return;
    }
    await this.gladys.setConnectionStatus(true);
  }

  // Nudge the widget only when what it shows changed: the nudge is
  // rate-limited core-side, and the content is cached until then.
  #notifyIfChanged() {
    const signature = JSON.stringify({
      configured: this.configuredPlatforms.map((platform) => platform.key),
      projects: [...this.projects.values()].map((p) => [p.externalId, p.name, p.deployment]),
      errors: [...this.platformErrors.keys()],
    });
    if (signature !== this.widgetSignature) {
      this.widgetSignature = signature;
      this.onChange?.();
    }
  }
}

/** Multi-language one-line summary, for the Configuration screen action. */
export function summaryMessage(summary, platforms = PLATFORMS) {
  if (summary.configured.length === 0) {
    return NOT_CONFIGURED_MESSAGE;
  }
  const parts = summary.configured.map((key) => {
    const platform = platforms.find((p) => p.key === key);
    const failure = summary.errors.find((entry) => entry.platform === key);
    if (failure) {
      return platformErrorMessage(platform.label, failure.error);
    }
    const count = summary.projects.filter((p) => p.platform === key).length;
    return localize((language) => {
      const noun = {
        en: count === 1 ? 'project' : 'projects',
        fr: count === 1 ? 'projet' : 'projets',
        de: count === 1 ? 'Projekt' : 'Projekte',
        es: count === 1 ? 'proyecto' : 'proyectos',
      }[language];
      const ok = { en: 'connected', fr: 'connecté', de: 'verbunden', es: 'conectado' }[language];
      const colon = language === 'fr' ? ' :' : ':';
      return `${platform.label} ${ok}${colon} ${count} ${noun}.`;
    });
  });
  return localize((language) => parts.map((part) => part[language]).join(' '));
}
