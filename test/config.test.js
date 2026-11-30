import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig trims the pasted tokens and team id', () => {
  const config = normalizeConfig({
    vercel_token: '  abc\n',
    vercel_team_id: ' team_1 ',
    netlify_token: 'xyz ',
  });
  assert.equal(config.vercel_token, 'abc');
  assert.equal(config.vercel_team_id, 'team_1');
  assert.equal(config.netlify_token, 'xyz');
});

test('normalizeConfig treats a missing or non-text token as empty', () => {
  const config = normalizeConfig({ vercel_token: null, netlify_token: 42 });
  assert.equal(config.vercel_token, '');
  assert.equal(config.netlify_token, '');
});

test('normalizeConfig coerces the refresh interval coming from a form', () => {
  const config = normalizeConfig({ poll_frequency: '600' });
  assert.equal(config.poll_frequency, 600);
});

test('normalizeConfig keeps the refresh interval within the manifest bounds', () => {
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 60);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
  assert.equal(normalizeConfig({ poll_frequency: 'soon' }).poll_frequency, 300);
});
