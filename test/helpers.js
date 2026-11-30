// -----------------------------------------------------------------------------
// Test helpers: an in-memory Vercel + Netlify API behind a mocked `fetch`.
// Tests never touch the network.
// -----------------------------------------------------------------------------

export const VERCEL_TOKEN = 'vercel-test-token';
export const NETLIFY_TOKEN = 'netlify-test-token';

/** A Vercel deployment as the v6 API lists it. */
export function vercelDeployment(overrides = {}) {
  return {
    uid: 'dpl_1',
    name: 'shop',
    url: 'shop-abc123.vercel.app',
    state: 'READY',
    target: 'production',
    created: Date.UTC(2026, 10, 30, 10, 0, 0),
    buildingAt: Date.UTC(2026, 10, 30, 10, 0, 5),
    ready: Date.UTC(2026, 10, 30, 10, 1, 35),
    meta: { githubCommitRef: 'main', githubCommitMessage: 'Fix the cart\n\nLong body' },
    ...overrides,
  };
}

/** A Netlify deploy as the v1 API lists it. */
export function netlifyDeploy(overrides = {}) {
  return {
    id: 'dep_1',
    state: 'ready',
    context: 'production',
    branch: 'main',
    title: 'Update the blog',
    created_at: '2026-11-30T09:00:00.000Z',
    deploy_time: 42,
    deploy_ssl_url: 'https://dep-1--blog.netlify.app',
    ...overrides,
  };
}

/**
 * Default content of the fake platforms: one Vercel project, one Netlify site.
 * Mutate it between two refreshes to simulate what happens on the platforms.
 */
export function platformState() {
  return {
    vercel: [{ id: 'prj_shop', name: 'shop', deployments: [vercelDeployment()] }],
    netlify: [{ id: 'site-blog-uuid', name: 'blog', deploys: [netlifyDeploy()] }],
    // host → HTTP status to answer every request with, or 'down' to throw.
    failures: {},
    requests: [],
  };
}

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** Mock `fetch` with the fake platforms; resolves the state to mutate. */
export function mockPlatforms(t, state = platformState()) {
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(input);
    state.requests.push({
      url,
      method: init.method ?? 'GET',
      headers: init.headers,
      body: init.body,
    });
    const failure = state.failures[url.hostname];
    if (failure === 'down') {
      throw new TypeError('fetch failed');
    }
    if (failure) {
      return json(failure, { error: { message: 'Not authorized' }, message: 'Not authorized' });
    }
    if (url.hostname === 'api.vercel.com') {
      if (url.pathname === '/v9/projects') {
        return json(200, { projects: state.vercel.map(({ id, name }) => ({ id, name })) });
      }
      if (url.pathname === '/v6/deployments') {
        const project = state.vercel.find((p) => p.id === url.searchParams.get('projectId'));
        let deployments = project?.deployments ?? [];
        if (url.searchParams.get('target')) {
          deployments = deployments.filter((d) => d.target === url.searchParams.get('target'));
        }
        return json(200, {
          deployments: deployments.slice(0, Number(url.searchParams.get('limit'))),
        });
      }
      if (url.pathname === '/v13/deployments' && init.method === 'POST') {
        return json(200, { id: 'dpl_redeployed' });
      }
    }
    if (url.hostname === 'api.netlify.com') {
      if (url.pathname === '/api/v1/sites') {
        return json(
          200,
          state.netlify.map(({ id, name }) => ({ id, site_id: id, name })),
        );
      }
      const deploys = url.pathname.match(/^\/api\/v1\/sites\/([^/]+)\/deploys$/);
      if (deploys) {
        const site = state.netlify.find((s) => s.id === decodeURIComponent(deploys[1]));
        return json(200, (site?.deploys ?? []).slice(0, Number(url.searchParams.get('per_page'))));
      }
      const builds = url.pathname.match(/^\/api\/v1\/sites\/([^/]+)\/builds$/);
      if (builds && init.method === 'POST') {
        return json(200, { id: 'build_1', deploy_id: 'dep_built' });
      }
    }
    return json(404, { message: 'Not found' });
  });
  return state;
}
