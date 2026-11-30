// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`).
//
// Each handler receives the RESOLVED fields (scene variables substituted,
// defaults applied, validated by the core) and resolves the declared
// `outputs` (scalars only). Throwing fails this action only: the scene logs
// it and continues.
//
// Scene TRIGGERS are fired by the monitor (src/monitor.js) when it observes a
// change on the platforms.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { findPlatform } from './devices/index.js';
import { DEPLOYMENT_STATUSES } from './devices/statuses.js';

const logger = createLogger({ name: 'scenes' });

function projectOf(monitor, externalId) {
  const project = monitor.findProject(externalId);
  if (!project) {
    throw new Error(`Unknown project: ${externalId}. Refresh the deployments, then try again.`);
  }
  return project;
}

export const SCENE_ACTIONS = {
  // Read every platform now instead of waiting for the next refresh. The
  // status changes it finds fire `deployment_status_changed` like any other
  // refresh: they are real changes on the platforms, so a scene bound to
  // that trigger and refreshing again ends as soon as nothing moves.
  async refresh_deployments(gladys, { config, monitor }) {
    logger.info('Scene action refresh_deployments');
    const summary = await monitor.refresh(config);
    return {
      projects: summary.total,
      ready: summary.ready,
      in_progress: summary.inProgress,
      failed: summary.failed,
    };
  },

  // Expose the latest deployment of one project to the following actions of
  // the scene (as known at the last refresh).
  async get_deployment_status(gladys, { fields, monitor }) {
    logger.info(`Scene action get_deployment_status <- ${fields.device}`);
    const project = projectOf(monitor, fields.device);
    const deployment = project.deployment;
    return {
      status: deployment?.status ?? '',
      ready: deployment?.status === DEPLOYMENT_STATUSES.READY,
      target: deployment?.target ?? '',
      url: deployment?.url ?? '',
      branch: deployment?.branch ?? '',
      commit: deployment?.commit ?? '',
      created_at: deployment?.created_at ?? '',
    };
  },

  // Start a new production deployment (Vercel: redeploy of the latest
  // production deployment; Netlify: new build). Its progress shows up at the
  // following refreshes, never as an immediate event.
  async trigger_deploy(gladys, { fields, config, monitor }) {
    logger.info(`Scene action trigger_deploy <- ${fields.device}`);
    const project = projectOf(monitor, fields.device);
    const platform = findPlatform(project.platform);
    if (!platform.isConfigured(config)) {
      throw new Error(`${platform.label} has no token in the configuration`);
    }
    const { deploymentId } = await platform.triggerDeploy(config, project);
    return { deployment_id: deploymentId };
  },
};
