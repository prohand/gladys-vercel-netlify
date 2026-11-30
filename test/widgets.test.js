import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { DeploymentMonitor } from '../src/monitor.js';
import { DEPLOYMENTS_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { normalizeConfig } from '../src/config.js';
import { NETLIFY_TOKEN, VERCEL_TOKEN, mockPlatforms, netlifyDeploy } from './helpers.js';

const config = normalizeConfig({ vercel_token: VERCEL_TOKEN, netlify_token: NETLIFY_TOKEN });
const deployments = WIDGETS[DEPLOYMENTS_WIDGET];

async function setup(t, cfg = config) {
  const platforms = mockPlatforms(t);
  const gladys = createFakeGladys();
  const monitor = new DeploymentMonitor(gladys);
  const getContent = (settings = {}, configOverride = cfg) =>
    deployments.get(gladys, {
      settings,
      language: 'en',
      units: 'metric',
      config: configOverride,
      monitor,
    });
  return { platforms, gladys, monitor, getContent };
}

const ofType = (content, type) => content.components.filter((c) => c.type === type);

test('the deployments content is rendered exactly as sent', async (t) => {
  const { monitor, getContent } = await setup(t);
  await monitor.refresh(config);
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(await getContent()), []);
});

test('the counters and the rows follow the latest deployments, failures first', async (t) => {
  const { platforms, monitor, getContent } = await setup(t);
  platforms.netlify[0].deploys = [netlifyDeploy({ state: 'error', branch: 'feature/rss' })];
  await monitor.refresh(config);
  const content = await getContent();
  assert.deepEqual(
    ofType(content, 'value').map((tile) => [tile.label.en, tile.value]),
    [
      ['Ready', 1],
      ['In progress', 0],
      ['Failed', 1],
    ],
  );
  const [status] = ofType(content, 'status');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value.en, item.color]),
    [
      ['blog', 'Failed · feature/rss', 'danger'],
      ['shop', 'Ready · main', 'success'],
    ],
  );
  assert.equal(status.items[0].value.fr, 'Échec · feature/rss');
  assert.equal(content.ttl_seconds, config.poll_frequency);
});

test('the platform setting keeps the projects of one platform', async (t) => {
  const { monitor, getContent } = await setup(t);
  await monitor.refresh(config);
  const content = await getContent({ platform: 'netlify' });
  const [status] = ofType(content, 'status');
  assert.deepEqual(
    status.items.map((item) => item.label),
    ['blog'],
  );
  assert.deepEqual(validateWidgetContent(content), []);
});

test('a platform error is shown, and the content stays valid', async (t) => {
  const { platforms, monitor, getContent } = await setup(t);
  platforms.failures['api.vercel.com'] = 403;
  await monitor.refresh(config);
  const content = await getContent();
  const caption = ofType(content, 'text').find((c) => c.variant === 'caption');
  assert.match(caption.text.en, /Vercel: token refused/);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('without a token the widget says how to configure it', async (t) => {
  const empty = normalizeConfig();
  const { monitor, getContent } = await setup(t, empty);
  await monitor.refresh(empty);
  const content = await getContent();
  assert.equal(content.components.length, 1);
  assert.match(content.components[0].text.en, /token/);
  assert.ok(content.components[0].text.es);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('an account without any project is a valid empty state', async (t) => {
  const { platforms, monitor, getContent } = await setup(t);
  platforms.vercel = [];
  platforms.netlify = [];
  await monitor.refresh(config);
  const content = await getContent();
  assert.equal(ofType(content, 'status').length, 0);
  assert.match(ofType(content, 'text')[0].text.en, /No project/);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('the status list holds ten projects at most', async (t) => {
  const { platforms, monitor, getContent } = await setup(t);
  platforms.netlify = Array.from({ length: 14 }, (_, i) => ({
    id: `site-${i}`,
    name: `site ${i}`,
    deploys: [netlifyDeploy({ id: `dep-${i}` })],
  }));
  await monitor.refresh(config);
  const content = await getContent();
  assert.equal(ofType(content, 'status')[0].items.length, 10);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('the refresh button reads the platforms and answers a short toast', async (t) => {
  const { platforms, gladys, monitor, getContent } = await setup(t);
  await monitor.refresh(config);
  const [button] = ofType(await getContent(), 'button');
  const before = platforms.requests.length;
  const message = await deployments.action(gladys, {
    actionKey: button.action.key,
    params: button.action.params ?? {},
    settings: {},
    config,
    monitor,
  });
  assert.ok(platforms.requests.length > before, 'the platforms were read');
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.ok(message[language] && message[language].length <= 200, language);
  }
});

test('an unknown widget action fails, so the user sees the error', async (t) => {
  const { gladys, monitor } = await setup(t);
  await assert.rejects(
    deployments.action(gladys, { actionKey: 'unknown', params: {}, settings: {}, config, monitor }),
    /Unknown widget action/,
  );
});

test('the widget runs through the SDK', async (t) => {
  const { gladys, monitor } = await setup(t);
  await monitor.refresh(config);
  gladys.onWidgetGet(DEPLOYMENTS_WIDGET, (request) =>
    deployments.get(gladys, { ...request, config, monitor }),
  );
  const ack = await gladys.fake.widgetGet(DEPLOYMENTS_WIDGET, { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  assert.ok(ack.data.content.components.length > 0);
});

test('refreshWidgets nudges every widget', () => {
  const gladys = createFakeGladys();
  refreshWidgets(gladys);
  assert.deepEqual(gladys.fake.widgetRefreshes, Object.keys(WIDGETS));
});
