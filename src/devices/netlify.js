// -----------------------------------------------------------------------------
// Platform: NETLIFY (https://docs.netlify.com/api/get-started/).
//
// One Gladys device per Netlify site, keyed on the site id (a UUID), which
// never changes when the site is renamed. Its features follow the LATEST
// deploy of the site, whatever its context (production, deploy preview,
// branch deploy).
//
// Endpoints used (read-only, except the build scene action):
//   GET  /api/v1/sites?filter=all             the sites of the account
//   GET  /api/v1/sites/:id/deploys?per_page=1 the latest deploy of one
//   POST /api/v1/sites/:id/builds             start a new build (scene action)
// -----------------------------------------------------------------------------

import { DEPLOYMENT_STATUSES, DEPLOYMENT_TARGETS } from './statuses.js';
import { mapWithLimit, requestJson } from '../http.js';

const PLATFORM = 'netlify';
const API_URL = 'https://api.netlify.com/api/v1';
// Sites read per refresh: one page of the sites endpoint.
const MAX_SITES = 100;

// Netlify deploy `state` → normalized status. Netlify walks a deploy through
// many intermediate states: every one of them is "in progress".
const STATUS_MAP = {
  new: DEPLOYMENT_STATUSES.QUEUED,
  pending_review: DEPLOYMENT_STATUSES.QUEUED,
  accepted: DEPLOYMENT_STATUSES.QUEUED,
  enqueued: DEPLOYMENT_STATUSES.QUEUED,
  retrying: DEPLOYMENT_STATUSES.QUEUED,
  building: DEPLOYMENT_STATUSES.BUILDING,
  uploading: DEPLOYMENT_STATUSES.BUILDING,
  uploaded: DEPLOYMENT_STATUSES.BUILDING,
  preparing: DEPLOYMENT_STATUSES.BUILDING,
  prepared: DEPLOYMENT_STATUSES.BUILDING,
  processing: DEPLOYMENT_STATUSES.BUILDING,
  processed: DEPLOYMENT_STATUSES.BUILDING,
  ready: DEPLOYMENT_STATUSES.READY,
  error: DEPLOYMENT_STATUSES.ERROR,
  rejected: DEPLOYMENT_STATUSES.ERROR,
  skipped: DEPLOYMENT_STATUSES.CANCELED,
  canceled: DEPLOYMENT_STATUSES.CANCELED,
  cancelled: DEPLOYMENT_STATUSES.CANCELED,
};

const firstLine = (value) => (typeof value === 'string' ? value.split('\n')[0].slice(0, 200) : '');

/**
 * Normalize a deploy of the Netlify API (null when there is none).
 * @returns {import('./statuses.js').Deployment | null}
 */
export function normalizeNetlifyDeploy(deploy) {
  if (!deploy) {
    return null;
  }
  const status =
    STATUS_MAP[String(deploy.state ?? '').toLowerCase()] ?? DEPLOYMENT_STATUSES.BUILDING;
  const created = deploy.created_at ? new Date(deploy.created_at) : null;
  return {
    id: String(deploy.id),
    status,
    target:
      deploy.context === 'production' ? DEPLOYMENT_TARGETS.PRODUCTION : DEPLOYMENT_TARGETS.PREVIEW,
    url: deploy.deploy_ssl_url ?? deploy.ssl_url ?? '',
    branch: deploy.branch ?? '',
    commit: firstLine(deploy.title),
    created_at: created && !Number.isNaN(created.getTime()) ? created.toISOString() : '',
    duration:
      (status === DEPLOYMENT_STATUSES.READY || status === DEPLOYMENT_STATUSES.ERROR) &&
      Number.isFinite(deploy.deploy_time)
        ? Math.max(0, Math.round(deploy.deploy_time))
        : null,
  };
}

export const netlify = {
  key: PLATFORM,
  label: 'Netlify',

  isConfigured(config) {
    return config.netlify_token !== '';
  },

  /**
   * The sites of the account, each with its latest deploy.
   * @returns {Promise<Array<{ platformId: string, name: string, deployment: object | null }>>}
   */
  async fetchProjects(config) {
    const token = config.netlify_token;
    const sites = await requestJson(PLATFORM, `${API_URL}/sites?filter=all&per_page=${MAX_SITES}`, {
      token,
    });
    return mapWithLimit(Array.isArray(sites) ? sites : [], 4, async (site) => {
      const siteId = site.site_id ?? site.id;
      const deploys = await requestJson(
        PLATFORM,
        `${API_URL}/sites/${encodeURIComponent(siteId)}/deploys?per_page=1`,
        { token },
      );
      return {
        platformId: String(siteId),
        name: String(site.name ?? siteId),
        deployment: normalizeNetlifyDeploy(Array.isArray(deploys) ? deploys[0] : null),
      };
    });
  },

  /** Start a new production build of a site. Resolves the id of its deploy. */
  async triggerDeploy(config, project) {
    const build = await requestJson(
      PLATFORM,
      `${API_URL}/sites/${encodeURIComponent(project.platformId)}/builds`,
      { token: config.netlify_token, method: 'POST', body: {} },
    );
    return { deploymentId: String(build.deploy_id ?? build.id ?? '') };
  },
};
