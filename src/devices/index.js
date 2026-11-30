// -----------------------------------------------------------------------------
// Device registry.
//
// One platform per file (vercel.js, netlify.js), each exposing the same shape:
//   - key                          : 'vercel' | 'netlify', the external id type
//   - label                        : name shown to the user
//   - isConfigured(config)         : true when its token is filled in
//   - fetchProjects(config)        : [{ platformId, name, deployment }], the
//                                    deployment normalized (see statuses.js)
//   - triggerDeploy(config, project): start a new production deployment
//
// Every project (Vercel) or site (Netlify) is one Gladys device with the same
// features, built here so both platforms never disagree.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { vercel } from './vercel.js';
import { netlify } from './netlify.js';

export const PLATFORMS = [vercel, netlify];

// Feature keys: part of the external ids, so they never change.
export const FEATURES = {
  STATUS: 'status',
  BUILD_DURATION: 'build-duration',
};

// Longest build the duration feature expects (a day, far above the limits of
// both platforms).
const MAX_BUILD_SECONDS = 24 * 60 * 60;

/** The platform blueprint of a key ('vercel' | 'netlify'). */
export function findPlatform(key) {
  return PLATFORMS.find((platform) => platform.key === key);
}

/** External ids of a project device. */
export function projectIds(gladys, platformKey, platformId) {
  return gladys.externalIds(platformKey, platformId);
}

/**
 * Discovery payload of one project / site.
 * @param {{ platform: string, platformId: string, name: string }} project
 */
export function buildProjectDevice(gladys, project) {
  const platform = findPlatform(project.platform);
  const ids = projectIds(gladys, project.platform, project.platformId);
  return {
    name: `${platform.label} – ${project.name}`,
    external_id: ids.device,
    // No `poll_frequency`: the deployments of all the projects are read by
    // ONE timer (src/monitor.js), two requests per project, not by a poll per
    // device.
    features: [
      {
        name: 'Deployment status',
        external_id: ids.feature(FEATURES.STATUS),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Build duration',
        external_id: ids.feature(FEATURES.BUILD_DURATION),
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
        unit: DEVICE_FEATURE_UNITS.SECONDS,
        min: 0,
        max: MAX_BUILD_SECONDS,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ],
  };
}

/**
 * States of one project device, in the publishStates format: the status text,
 * and the build duration once the deployment finished.
 */
export function projectStates(gladys, project) {
  const { deployment } = project;
  if (!deployment) {
    return [];
  }
  const ids = projectIds(gladys, project.platform, project.platformId);
  const states = [
    { device_feature_external_id: ids.feature(FEATURES.STATUS), text: deployment.status },
  ];
  if (Number.isFinite(deployment.duration)) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.BUILD_DURATION),
      state: Math.min(deployment.duration, MAX_BUILD_SECONDS),
    });
  }
  return states;
}
