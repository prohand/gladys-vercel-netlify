import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { DeploymentMonitor, TRIGGERS, summaryMessage } from '../src/monitor.js';
import { buildProjectDevice } from '../src/devices/index.js';
import { normalizeConfig } from '../src/config.js';
import {
  NETLIFY_TOKEN,
  VERCEL_TOKEN,
  mockPlatforms,
  netlifyDeploy,
  vercelDeployment,
} from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ vercel_token: VERCEL_TOKEN, netlify_token: NETLIFY_TOKEN });
const SHOP = 'ext:test-integration:vercel:prj_shop';
const BLOG = 'ext:test-integration:netlify:site-blog-uuid';

const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const triggerOf = (key) => manifest.scene_triggers.find((trigger) => trigger.key === key);

// A fake Gladys where the user already created both project devices.
async function gladysWithDevices() {
  const gladys = createFakeGladys();
  const devices = [
    { platform: 'vercel', platformId: 'prj_shop', name: 'shop' },
    { platform: 'netlify', platformId: 'site-blog-uuid', name: 'blog' },
  ].map((project) => buildProjectDevice(gladys, project));
  gladys.fake.devices = devices;
  await gladys.getDevices();
  return gladys;
}

test('the first refresh publishes one device per project, and their states', async (t) => {
  mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  const summary = await monitor.refresh(config);

  assert.deepEqual(
    gladys.fake.discoveredDevices.map((d) => d.external_id),
    [SHOP, BLOG],
  );
  assert.equal(gladys.fake.lastState(`${SHOP}:status`), 'ready');
  assert.equal(gladys.fake.lastState(`${BLOG}:build-duration`), 42);
  assert.equal(summary.total, 2);
  assert.equal(summary.ready, 2);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('the first refresh fires no scene event: nothing changed yet', async (t) => {
  // A restart of the integration must not replay the current statuses.
  mockPlatforms(t);
  const gladys = await gladysWithDevices();
  await new DeploymentMonitor(gladys).refresh(config);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('only the states of the devices the user created are published', async (t) => {
  mockPlatforms(t);
  const gladys = createFakeGladys();
  await new DeploymentMonitor(gladys).refresh(config);
  assert.equal(gladys.fake.discoveredDevices.length, 2, 'both are offered in Discovery');
  assert.equal(gladys.fake.states.length, 0, 'Gladys would drop them');
});

test('a device created after a refresh gets its cached states without any request', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = createFakeGladys();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);
  assert.equal(gladys.fake.states.length, 0);
  const requests = platforms.requests.length;

  gladys.onDeviceCreated(() => monitor.publishStates());
  await gladys.fake.deviceCreated(gladys.fake.discoveredDevices[0]);

  assert.equal(platforms.requests.length, requests, 'the platforms are not read again');
  assert.equal(gladys.fake.lastState(`${SHOP}:status`), 'ready');
});

test('an unchanged refresh publishes neither the devices nor the states again', async (t) => {
  mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);
  const publications = gladys.fake.requests.filter((r) => r.path.includes('discover')).length;
  const states = gladys.fake.states.length;
  await monitor.refresh(config);
  assert.equal(
    gladys.fake.requests.filter((r) => r.path.includes('discover')).length,
    publications,
  );
  assert.equal(gladys.fake.states.length, states);
});

test('a status change fires deployment_status_changed with the declared data', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);

  // A new commit is pushed: a new deployment starts building.
  platforms.vercel[0].deployments.unshift(
    vercelDeployment({ uid: 'dpl_2', state: 'BUILDING', ready: undefined }),
  );
  await monitor.refresh(config);
  // ...then fails.
  platforms.vercel[0].deployments[0].state = 'ERROR';
  platforms.vercel[0].deployments[0].ready = Date.UTC(2026, 10, 30, 11, 0, 0);
  await monitor.refresh(config);

  const events = gladys.fake.sceneEvents;
  assert.deepEqual(
    events.map((e) => [e.key, e.data.status, e.data.previous_status]),
    [
      [TRIGGERS.DEPLOYMENT_STATUS_CHANGED, 'building', ''],
      [TRIGGERS.DEPLOYMENT_STATUS_CHANGED, 'error', 'building'],
    ],
  );
  assert.equal(gladys.fake.lastState(`${SHOP}:status`), 'error');

  // The core keeps the keys of `fields` and `variables` only, primitives.
  const trigger = triggerOf(TRIGGERS.DEPLOYMENT_STATUS_CHANGED);
  const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
  for (const [key, value] of Object.entries(events[1].data)) {
    assert.ok(declared.includes(key), `data.${key} is not declared, the core would drop it`);
    assert.ok(value === null || typeof value !== 'object', `data.${key} must be a primitive`);
  }
  assert.equal(events[1].data.device, SHOP, 'the device filter stores the external_id');
  // Every filter value is one of the declared options.
  for (const field of trigger.fields.filter((f) => f.options)) {
    assert.ok(
      field.options.some((option) => option.value === events[1].data[field.key]),
      `data.${field.key} "${events[1].data[field.key]}" is not an option`,
    );
  }
});

test('a new deployment that is already ready when read still fires the trigger', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);
  platforms.netlify[0].deploys.unshift(netlifyDeploy({ id: 'dep_2', title: 'New post' }));
  await monitor.refresh(config);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  assert.equal(gladys.fake.sceneEvents[0].data.status, 'ready');
  assert.equal(gladys.fake.sceneEvents[0].data.commit, 'New post');
  assert.equal(gladys.fake.sceneEvents[0].data.platform, 'netlify');
});

test('a platform that stops answering keeps its projects and fires platform_unreachable once', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);

  platforms.failures['api.vercel.com'] = 401;
  await monitor.refresh(config);
  await monitor.refresh(config);

  assert.equal(monitor.projects.size, 2, 'the Vercel project is kept');
  assert.equal(gladys.fake.discoveredDevices.length, 2, 'and still offered in Discovery');
  const events = gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.PLATFORM_UNREACHABLE);
  assert.equal(events.length, 1, 'one event per outage, not one per refresh');
  assert.deepEqual(
    { platform: events[0].data.platform, unauthorized: events[0].data.unauthorized },
    { platform: 'vercel', unauthorized: true },
  );
  const declared = [
    ...keysOf(triggerOf(TRIGGERS.PLATFORM_UNREACHABLE).fields),
    ...keysOf(triggerOf(TRIGGERS.PLATFORM_UNREACHABLE).variables),
  ];
  for (const key of Object.keys(events[0].data)) {
    assert.ok(declared.includes(key), `data.${key} is not declared`);
  }
  // Netlify still answers: the integration stays connected.
  assert.equal(gladys.fake.connectionStatus.connected, true);

  // Back to normal, then down again: a new outage, a new event.
  delete platforms.failures['api.vercel.com'];
  await monitor.refresh(config);
  platforms.failures['api.vercel.com'] = 'down';
  await monitor.refresh(config);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.PLATFORM_UNREACHABLE).length,
    2,
  );
  assert.equal(gladys.fake.sceneEvents.at(-1).data.unauthorized, false);
});

test('a wrong token at startup is a connection status, not a scene event', async (t) => {
  const platforms = mockPlatforms(t);
  platforms.failures['api.netlify.com'] = 401;
  const gladys = createFakeGladys();
  await new DeploymentMonitor(gladys).refresh(normalizeConfig({ netlify_token: 'wrong' }));
  assert.equal(gladys.fake.sceneEvents.length, 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Netlify: token refused/);
  assert.ok(gladys.fake.connectionStatus.message.fr);
});

test('without any token the integration asks for one', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = createFakeGladys();
  const summary = await new DeploymentMonitor(gladys).refresh(normalizeConfig());
  assert.equal(platforms.requests.length, 0, 'no request without a token');
  assert.equal(summary.total, 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /token/);
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.ok(gladys.fake.connectionStatus.message[language], language);
  }
});

test('removing a token drops the projects of that platform', async (t) => {
  mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  await monitor.refresh(config);
  await monitor.refresh({ ...config, netlify_token: '' });
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((d) => d.external_id),
    [SHOP],
  );
});

test('onChange is called only when what the widget shows changed', async (t) => {
  const platforms = mockPlatforms(t);
  const gladys = await gladysWithDevices();
  let changes = 0;
  const monitor = new DeploymentMonitor(gladys, { onChange: () => (changes += 1) });
  await monitor.refresh(config);
  await monitor.refresh(config);
  assert.equal(changes, 1);
  platforms.netlify[0].deploys[0].state = 'error';
  await monitor.refresh(config);
  assert.equal(changes, 2);
});

test('refreshes are serialized', async (t) => {
  mockPlatforms(t);
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  const [first, second] = await Promise.all([monitor.refresh(config), monitor.refresh(config)]);
  assert.equal(first.total, 2);
  assert.equal(second.total, 2);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'no phantom change between the two');
});

test('start refreshes right away, then at the configured interval, until stopped', async (t) => {
  mockPlatforms(t);
  t.mock.timers.enable({ apis: ['setInterval'] });
  const gladys = await gladysWithDevices();
  const monitor = new DeploymentMonitor(gladys);
  let calls = 0;
  const refresh = monitor.refresh.bind(monitor);
  monitor.refresh = (cfg) => {
    calls += 1;
    return refresh(cfg);
  };
  await monitor.start(() => normalizeConfig({ ...config, poll_frequency: 120 }));
  assert.equal(calls, 1);
  t.mock.timers.tick(119_000);
  assert.equal(calls, 1);
  t.mock.timers.tick(1_000);
  assert.equal(calls, 2);
  monitor.stop();
  t.mock.timers.tick(600_000);
  assert.equal(calls, 2);
  await monitor.queue;
});

test('summaryMessage says what each platform answered, in four languages', async (t) => {
  const platforms = mockPlatforms(t);
  platforms.failures['api.netlify.com'] = 'down';
  const gladys = createFakeGladys();
  const summary = await new DeploymentMonitor(gladys).refresh(config);
  const message = summaryMessage(summary);
  assert.match(message.en, /Vercel connected: 1 project\./);
  assert.match(message.en, /Netlify unreachable/);
  assert.match(message.fr, /Vercel connecté : 1 projet\./);
  assert.ok(message.de && message.es);
});
