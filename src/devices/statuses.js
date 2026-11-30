// -----------------------------------------------------------------------------
// The deployment vocabulary shared by both platforms.
//
// Vercel and Netlify each have their own deployment states; they are mapped
// to these five values, which are what Gladys sees: the text of the `status`
// feature, the `status` filter of the scene trigger, the widget rows. Users
// store them in scenes: never rename one.
// -----------------------------------------------------------------------------

export const DEPLOYMENT_STATUSES = {
  QUEUED: 'queued',
  BUILDING: 'building',
  READY: 'ready',
  ERROR: 'error',
  CANCELED: 'canceled',
};

export const DEPLOYMENT_TARGETS = {
  PRODUCTION: 'production',
  PREVIEW: 'preview',
};

/** True while a deployment is waiting or building. */
export function isInProgress(status) {
  return status === DEPLOYMENT_STATUSES.QUEUED || status === DEPLOYMENT_STATUSES.BUILDING;
}

/**
 * @typedef {object} Deployment
 * @property {string} id         platform id of the deployment
 * @property {string} status     one of DEPLOYMENT_STATUSES
 * @property {string} target     one of DEPLOYMENT_TARGETS
 * @property {string} url        https URL of the deployment ('' when unknown)
 * @property {string} branch     git branch ('' when unknown)
 * @property {string} commit     first line of the commit message ('' when unknown)
 * @property {string} created_at ISO date ('' when unknown)
 * @property {number|null} duration build time in seconds, once finished
 */
