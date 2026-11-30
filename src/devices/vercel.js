// -----------------------------------------------------------------------------
// Platform: VERCEL (https://vercel.com/docs/rest-api).
//
// One Gladys device per Vercel project, keyed on the project id (`prj_...`),
// which never changes when the project is renamed. Its features follow the
// LATEST deployment of the project, whatever its target (production or
// preview).
//
// Endpoints used (read-only, except the redeploy scene action):
//   GET  /v9/projects                         the projects of the account/team
//   GET  /v6/deployments?projectId=&limit=1   the latest deployment of one
//   POST /v13/deployments                     redeploy (scene action)
// -----------------------------------------------------------------------------

import { DEPLOYMENT_STATUSES, DEPLOYMENT_TARGETS } from './statuses.js';
import { mapWithLimit, requestJson } from '../http.js';

const PLATFORM = 'vercel';
const API_URL = 'https://api.vercel.com';
// Projects read per refresh: one page of the projects endpoint.
const MAX_PROJECTS = 100;

// Vercel `state` / `readyState` → normalized status.
const STATUS_MAP = {
  QUEUED: DEPLOYMENT_STATUSES.QUEUED,
  INITIALIZING: DEPLOYMENT_STATUSES.QUEUED,
  BUILDING: DEPLOYMENT_STATUSES.BUILDING,
  READY: DEPLOYMENT_STATUSES.READY,
  ERROR: DEPLOYMENT_STATUSES.ERROR,
  CANCELED: DEPLOYMENT_STATUSES.CANCELED,
  DELETED: DEPLOYMENT_STATUSES.CANCELED,
};

// The team scope is a query parameter on every endpoint.
function apiUrl(config, path, params = {}) {
  const url = new URL(path, API_URL);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  if (config.vercel_team_id) {
    url.searchParams.set('teamId', config.vercel_team_id);
  }
  return url.toString();
}

const firstLine = (value) => (typeof value === 'string' ? value.split('\n')[0].slice(0, 200) : '');

/**
 * Normalize a deployment of the Vercel API (null when there is none).
 * @returns {import('./statuses.js').Deployment | null}
 */
export function normalizeVercelDeployment(deployment) {
  if (!deployment) {
    return null;
  }
  const rawState = String(deployment.state ?? deployment.readyState ?? '').toUpperCase();
  // An unknown state is a new intermediate step of the pipeline: in progress.
  const status = STATUS_MAP[rawState] ?? DEPLOYMENT_STATUSES.BUILDING;
  const meta = deployment.meta ?? {};
  const created = deployment.createdAt ?? deployment.created;
  const finished =
    status === DEPLOYMENT_STATUSES.READY || status === DEPLOYMENT_STATUSES.ERROR
      ? deployment.ready
      : undefined;
  const duration =
    Number.isFinite(finished) && Number.isFinite(deployment.buildingAt)
      ? Math.max(0, Math.round((finished - deployment.buildingAt) / 1000))
      : null;
  return {
    id: String(deployment.uid ?? deployment.id),
    status,
    target:
      deployment.target === 'production'
        ? DEPLOYMENT_TARGETS.PRODUCTION
        : DEPLOYMENT_TARGETS.PREVIEW,
    url: deployment.url ? `https://${deployment.url}` : '',
    branch: meta.githubCommitRef ?? meta.gitlabCommitRef ?? meta.bitbucketCommitRef ?? '',
    commit: firstLine(
      meta.githubCommitMessage ?? meta.gitlabCommitMessage ?? meta.bitbucketCommitMessage,
    ),
    created_at: Number.isFinite(created) ? new Date(created).toISOString() : '',
    duration,
  };
}

export const vercel = {
  key: PLATFORM,
  label: 'Vercel',

  isConfigured(config) {
    return config.vercel_token !== '';
  },

  /**
   * The projects of the account (or team), each with its latest deployment.
   * @returns {Promise<Array<{ platformId: string, name: string, deployment: object | null }>>}
   */
  async fetchProjects(config) {
    const token = config.vercel_token;
    const { projects = [] } = await requestJson(
      PLATFORM,
      apiUrl(config, '/v9/projects', { limit: MAX_PROJECTS }),
      { token },
    );
    return mapWithLimit(projects, 4, async (project) => {
      const { deployments = [] } = await requestJson(
        PLATFORM,
        apiUrl(config, '/v6/deployments', { projectId: project.id, limit: 1 }),
        { token },
      );
      return {
        platformId: String(project.id),
        name: String(project.name ?? project.id),
        deployment: normalizeVercelDeployment(deployments[0]),
      };
    });
  },

  /**
   * Redeploy the latest production deployment of a project (same commit,
   * fresh build). Resolves the id of the new deployment.
   */
  async triggerDeploy(config, project) {
    const token = config.vercel_token;
    const { deployments = [] } = await requestJson(
      PLATFORM,
      apiUrl(config, '/v6/deployments', {
        projectId: project.platformId,
        target: 'production',
        limit: 1,
      }),
      { token },
    );
    const [latest] = deployments;
    if (!latest) {
      throw new Error(`Vercel project "${project.name}" has no production deployment to redeploy`);
    }
    const created = await requestJson(PLATFORM, apiUrl(config, '/v13/deployments'), {
      token,
      method: 'POST',
      body: { name: project.name, deploymentId: latest.uid, target: 'production' },
    });
    return { deploymentId: String(created.id ?? '') };
  },
};
