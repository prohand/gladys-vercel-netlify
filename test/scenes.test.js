import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { DeploymentMonitor } from '../src/monitor.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { normalizeConfig } from '../src/config.js';
import { NETLIFY_TOKEN, VERCEL_TOKEN, mockPlatforms } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ vercel_token: VERCEL_TOKEN, netlify_token: NETLIFY_TOKEN });
const SHOP = 'ext:test-integration:vercel:prj_shop';
const BLOG = 'ext:test-integration:netlify:site-blog-uuid';

const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const declaredOutputs = (key) =>
  keysOf(manifest.scene_actions.find((action) => action.key === key).outputs);

function assertDeclaredOutputs(key, outputs) {
  const declared = declaredOutputs(key);
  for (const [name, value] of Object.entries(outputs)) {
    assert.ok(declared.includes(name), `output "${name}" is not declared, the core would drop it`);
    assert.ok(value === null || typeof value !== 'object', `output "${name}" must be a scalar`);
  }
}

async function setup(t) {
  const platforms = mockPlatforms(t);
  const gladys = createFakeGladys();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);
  return { platforms, gladys, monitor };
}

test('refresh_deployments reads the platforms and returns the counts', async (t) => {
  const { platforms, gladys, monitor } = await setup(t);
  platforms.netlify[0].deploys[0].state = 'error';
  const outputs = await SCENE_ACTIONS.refresh_deployments(gladys, { fields: {}, config, monitor });
  assert.deepEqual(outputs, { projects: 2, ready: 1, in_progress: 0, failed: 1 });
  assertDeclaredOutputs('refresh_deployments', outputs);
});

test('get_deployment_status exposes the latest deployment of the chosen project', async (t) => {
  const { gladys, monitor } = await setup(t);
  const outputs = await SCENE_ACTIONS.get_deployment_status(gladys, {
    fields: { device: SHOP },
    config,
    monitor,
  });
  assert.deepEqual(outputs, {
    status: 'ready',
    ready: true,
    target: 'production',
    url: 'https://shop-abc123.vercel.app',
    branch: 'main',
    commit: 'Fix the cart',
    created_at: '2026-11-30T10:00:00.000Z',
  });
  assertDeclaredOutputs('get_deployment_status', outputs);
});

test('get_deployment_status fails on an unknown project', async (t) => {
  const { gladys, monitor } = await setup(t);
  await assert.rejects(
    SCENE_ACTIONS.get_deployment_status(gladys, { fields: { device: 'nope' }, config, monitor }),
    /Unknown project/,
  );
});

test('trigger_deploy starts a deployment on the right platform', async (t) => {
  const { platforms, gladys, monitor } = await setup(t);
  const vercelOutputs = await SCENE_ACTIONS.trigger_deploy(gladys, {
    fields: { device: SHOP },
    config,
    monitor,
  });
  assert.deepEqual(vercelOutputs, { deployment_id: 'dpl_redeployed' });
  const netlifyOutputs = await SCENE_ACTIONS.trigger_deploy(gladys, {
    fields: { device: BLOG },
    config,
    monitor,
  });
  assert.deepEqual(netlifyOutputs, { deployment_id: 'dep_built' });
  assertDeclaredOutputs('trigger_deploy', netlifyOutputs);
  assert.equal(platforms.requests.filter((r) => r.method === 'POST').length, 2);
  // Never an event as an echo of a received action.
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('trigger_deploy refuses a platform whose token was removed', async (t) => {
  const { gladys, monitor } = await setup(t);
  await assert.rejects(
    SCENE_ACTIONS.trigger_deploy(gladys, {
      fields: { device: BLOG },
      config: { ...config, netlify_token: '' },
      monitor,
    }),
    /Netlify has no token/,
  );
});

test('the scene actions run through the SDK and ack their outputs', async (t) => {
  const { gladys, monitor } = await setup(t);
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(gladys, { fields, config, monitor }));
  }
  const ack = await gladys.fake.sceneAction('get_deployment_status', { device: BLOG });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.status, 'ready');
});
