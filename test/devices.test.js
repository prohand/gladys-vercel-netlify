import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  FEATURES,
  PLATFORMS,
  buildProjectDevice,
  findPlatform,
  projectStates,
} from '../src/devices/index.js';
import { normalizeVercelDeployment, vercel } from '../src/devices/vercel.js';
import { normalizeNetlifyDeploy, netlify } from '../src/devices/netlify.js';
import { DEPLOYMENT_STATUSES } from '../src/devices/statuses.js';
import { normalizeConfig } from '../src/config.js';
import { PlatformApiError } from '../src/http.js';
import {
  NETLIFY_TOKEN,
  VERCEL_TOKEN,
  mockPlatforms,
  netlifyDeploy,
  vercelDeployment,
} from './helpers.js';

const config = normalizeConfig({ vercel_token: VERCEL_TOKEN, netlify_token: NETLIFY_TOKEN });

const shop = {
  platform: 'vercel',
  platformId: 'prj_shop',
  name: 'shop',
  deployment: normalizeVercelDeployment(vercelDeployment()),
};
const blog = {
  platform: 'netlify',
  platformId: 'site-blog-uuid',
  name: 'blog',
  deployment: normalizeNetlifyDeploy(netlifyDeploy()),
};

test('every platform exposes the required shape', () => {
  for (const platform of PLATFORMS) {
    assert.equal(typeof platform.key, 'string');
    assert.equal(typeof platform.label, 'string');
    for (const fn of ['isConfigured', 'fetchProjects', 'triggerDeploy']) {
      assert.equal(typeof platform[fn], 'function', `${platform.key}.${fn}`);
    }
    assert.equal(findPlatform(platform.key), platform);
  }
});

test('a platform is read only when its token is filled in', () => {
  assert.equal(vercel.isConfigured(normalizeConfig()), false);
  assert.equal(netlify.isConfigured(normalizeConfig()), false);
  assert.equal(vercel.isConfigured(config), true);
  assert.equal(netlify.isConfigured(config), true);
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: external_id
  // prefix, known category/type/unit, and the columns every feature needs.
  const gladys = createFakeGladys();
  await gladys.publishDiscoveredDevices([
    buildProjectDevice(gladys, shop),
    buildProjectDevice(gladys, blog),
  ]);
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', () => {
  // Gladys stores these columns NOT NULL: a missing one fails only when the
  // user clicks "Add" (HTTP 422 "t_device_feature.min cannot be null").
  const gladys = createFakeGladys();
  for (const device of [buildProjectDevice(gladys, shop), buildProjectDevice(gladys, blog)]) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('a project device has a text status and a build duration in seconds', () => {
  const gladys = createFakeGladys();
  const device = buildProjectDevice(gladys, shop);
  assert.equal(device.name, 'Vercel – shop');
  const status = device.features.find((f) => f.external_id.endsWith(`:${FEATURES.STATUS}`));
  assert.equal(status.category, DEVICE_FEATURE_CATEGORIES.TEXT);
  assert.equal(status.type, DEVICE_FEATURE_TYPES.TEXT.TEXT);
  assert.equal(status.read_only, true);
  const duration = device.features.find((f) =>
    f.external_id.endsWith(`:${FEATURES.BUILD_DURATION}`),
  );
  assert.equal(duration.category, DEVICE_FEATURE_CATEGORIES.DURATION);
  assert.equal(duration.unit, DEVICE_FEATURE_UNITS.SECONDS);
  // Read by one timer for all the projects, never polled per device.
  assert.equal(device.poll_frequency, undefined);
});

test('external ids are keyed on the platform id, never on the project name', () => {
  // Renaming a project on the platform must not create a new Gladys device.
  const gladys = createFakeGladys();
  const renamed = buildProjectDevice(gladys, { ...shop, name: 'storefront' });
  assert.equal(renamed.external_id, buildProjectDevice(gladys, shop).external_id);
  assert.equal(renamed.external_id, 'ext:test-integration:vercel:prj_shop');
  assert.equal(
    buildProjectDevice(gladys, blog).external_id,
    'ext:test-integration:netlify:site-blog-uuid',
  );
});

test('projectStates publishes the status text and the build duration', async () => {
  const gladys = createFakeGladys();
  const states = projectStates(gladys, shop);
  assert.deepEqual(states, [
    { device_feature_external_id: 'ext:test-integration:vercel:prj_shop:status', text: 'ready' },
    {
      device_feature_external_id: 'ext:test-integration:vercel:prj_shop:build-duration',
      state: 90,
    },
  ]);
  // The fake checks the states like the host API does.
  await gladys.publishStates(states);
  assert.equal(gladys.fake.states.length, 2);
});

test('projectStates skips the duration of an unfinished build, and a project without deployment', () => {
  const gladys = createFakeGladys();
  const building = {
    ...shop,
    deployment: normalizeVercelDeployment(
      vercelDeployment({ state: 'BUILDING', ready: undefined }),
    ),
  };
  assert.deepEqual(
    projectStates(gladys, building).map((s) => s.text ?? s.state),
    ['building'],
  );
  assert.deepEqual(projectStates(gladys, { ...shop, deployment: null }), []);
});

test('Vercel states map to the shared statuses', () => {
  const statusOf = (state) => normalizeVercelDeployment(vercelDeployment({ state })).status;
  assert.equal(statusOf('QUEUED'), DEPLOYMENT_STATUSES.QUEUED);
  assert.equal(statusOf('INITIALIZING'), DEPLOYMENT_STATUSES.QUEUED);
  assert.equal(statusOf('BUILDING'), DEPLOYMENT_STATUSES.BUILDING);
  assert.equal(statusOf('READY'), DEPLOYMENT_STATUSES.READY);
  assert.equal(statusOf('ERROR'), DEPLOYMENT_STATUSES.ERROR);
  assert.equal(statusOf('CANCELED'), DEPLOYMENT_STATUSES.CANCELED);
  assert.equal(statusOf('SOMETHING_NEW'), DEPLOYMENT_STATUSES.BUILDING);
  // Some responses only carry `readyState`.
  const legacy = vercelDeployment({ state: undefined, readyState: 'ERROR' });
  assert.equal(normalizeVercelDeployment(legacy).status, DEPLOYMENT_STATUSES.ERROR);
});

test('a Vercel deployment is normalized with its git details', () => {
  assert.deepEqual(normalizeVercelDeployment(vercelDeployment()), {
    id: 'dpl_1',
    status: 'ready',
    target: 'production',
    url: 'https://shop-abc123.vercel.app',
    branch: 'main',
    commit: 'Fix the cart',
    created_at: '2026-11-30T10:00:00.000Z',
    duration: 90,
  });
  const preview = normalizeVercelDeployment(vercelDeployment({ target: null, meta: {} }));
  assert.equal(preview.target, 'preview');
  assert.equal(preview.branch, '');
  assert.equal(normalizeVercelDeployment(undefined), null);
});

test('Netlify states map to the shared statuses', () => {
  const statusOf = (state) => normalizeNetlifyDeploy(netlifyDeploy({ state })).status;
  assert.equal(statusOf('enqueued'), DEPLOYMENT_STATUSES.QUEUED);
  assert.equal(statusOf('building'), DEPLOYMENT_STATUSES.BUILDING);
  assert.equal(statusOf('uploading'), DEPLOYMENT_STATUSES.BUILDING);
  assert.equal(statusOf('processing'), DEPLOYMENT_STATUSES.BUILDING);
  assert.equal(statusOf('ready'), DEPLOYMENT_STATUSES.READY);
  assert.equal(statusOf('error'), DEPLOYMENT_STATUSES.ERROR);
  assert.equal(statusOf('rejected'), DEPLOYMENT_STATUSES.ERROR);
  assert.equal(statusOf('skipped'), DEPLOYMENT_STATUSES.CANCELED);
  assert.equal(statusOf('brand_new_step'), DEPLOYMENT_STATUSES.BUILDING);
});

test('a Netlify deploy is normalized with its git details', () => {
  assert.deepEqual(normalizeNetlifyDeploy(netlifyDeploy()), {
    id: 'dep_1',
    status: 'ready',
    target: 'production',
    url: 'https://dep-1--blog.netlify.app',
    branch: 'main',
    commit: 'Update the blog',
    created_at: '2026-11-30T09:00:00.000Z',
    duration: 42,
  });
  const preview = normalizeNetlifyDeploy(
    netlifyDeploy({ context: 'deploy-preview', state: 'building' }),
  );
  assert.equal(preview.target, 'preview');
  assert.equal(preview.duration, null, 'no duration before the end of the build');
  assert.equal(normalizeNetlifyDeploy(null), null);
});

test('Vercel fetchProjects reads the projects and their latest deployment', async (t) => {
  const state = mockPlatforms(t);
  const projects = await vercel.fetchProjects(config);
  assert.equal(projects.length, 1);
  assert.equal(projects[0].platformId, 'prj_shop');
  assert.equal(projects[0].deployment.status, 'ready');
  for (const request of state.requests) {
    assert.equal(request.headers.Authorization, `Bearer ${VERCEL_TOKEN}`);
    assert.ok(!request.url.toString().includes(VERCEL_TOKEN), 'the token never goes in a URL');
    assert.equal(request.url.searchParams.get('teamId'), null);
  }
});

test('Vercel requests are scoped to the configured team', async (t) => {
  const state = mockPlatforms(t);
  await vercel.fetchProjects({ ...config, vercel_team_id: 'team_42' });
  assert.ok(state.requests.length > 0);
  for (const request of state.requests) {
    assert.equal(request.url.searchParams.get('teamId'), 'team_42');
  }
});

test('Netlify fetchProjects reads the sites and their latest deploy', async (t) => {
  const state = mockPlatforms(t);
  const sites = await netlify.fetchProjects(config);
  assert.deepEqual(
    sites.map((s) => [s.platformId, s.name, s.deployment.status]),
    [['site-blog-uuid', 'blog', 'ready']],
  );
  for (const request of state.requests) {
    assert.equal(request.headers.Authorization, `Bearer ${NETLIFY_TOKEN}`);
  }
});

test('a refused token surfaces as an unauthorized PlatformApiError', async (t) => {
  const state = mockPlatforms(t);
  state.failures['api.vercel.com'] = 401;
  await assert.rejects(vercel.fetchProjects(config), (err) => {
    assert.ok(err instanceof PlatformApiError);
    assert.equal(err.unauthorized, true);
    assert.match(err.message, /HTTP 401/);
    assert.ok(!err.message.includes(VERCEL_TOKEN), 'the token never goes in an error');
    return true;
  });
});

test('a network failure surfaces as a PlatformApiError with status 0', async (t) => {
  const state = mockPlatforms(t);
  state.failures['api.netlify.com'] = 'down';
  await assert.rejects(netlify.fetchProjects(config), (err) => {
    assert.equal(err.status, 0);
    assert.equal(err.unauthorized, false);
    return true;
  });
});

test('Vercel triggerDeploy redeploys the latest production deployment', async (t) => {
  const state = mockPlatforms(t);
  const result = await vercel.triggerDeploy(config, shop);
  assert.deepEqual(result, { deploymentId: 'dpl_redeployed' });
  const post = state.requests.find((r) => r.method === 'POST');
  assert.equal(post.url.pathname, '/v13/deployments');
  assert.deepEqual(JSON.parse(post.body), {
    name: 'shop',
    deploymentId: 'dpl_1',
    target: 'production',
  });
});

test('Vercel triggerDeploy explains a project without production deployment', async (t) => {
  const state = mockPlatforms(t);
  state.vercel[0].deployments = [vercelDeployment({ target: null })];
  await assert.rejects(vercel.triggerDeploy(config, shop), /no production deployment/);
});

test('Netlify triggerDeploy starts a new build', async (t) => {
  const state = mockPlatforms(t);
  const result = await netlify.triggerDeploy(config, blog);
  assert.deepEqual(result, { deploymentId: 'dep_built' });
  const post = state.requests.find((r) => r.method === 'POST');
  assert.equal(post.url.pathname, '/api/v1/sites/site-blog-uuid/builds');
});
