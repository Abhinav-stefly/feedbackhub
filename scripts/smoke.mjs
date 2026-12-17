// A quick health check of a DEPLOYED FeedbackHub, using real HTTP requests.
//   node scripts/smoke.mjs https://your-app.onrender.com          (read-only checks)
//   node scripts/smoke.mjs https://your-app.onrender.com --full   (also signs up a throwaway account)

const base = (process.argv[2] ?? '').replace(/\/+$/, '');
const full = process.argv.includes('--full');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: node scripts/smoke.mjs https://your-app.example.com [--full]');
  process.exit(2);
}

let failures = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok    ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        ${error.message}`);
  }
}

// A sleeping free-tier server can take a minute to answer the first request, so be patient.
async function http(method, path, { body, headers = {}, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(120_000),
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { response, text, json };
}

console.log(`Checking ${base}${full ? ' (full flow)' : ''}`);
console.log('(the first request may take up to a minute if the server was asleep)\n');

console.log('The server and its database');
await check('liveness: GET /api/health', async () => {
  const { response, json } = await http('GET', '/api/health');
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(json?.status === 'ok', 'unexpected body');
});
await check('readiness: the database answers (retries while it wakes up)', async () => {
  let last = 'no answer';
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { response, json } = await http('GET', '/api/health/ready');
    if (response.status === 200 && json?.database === 'up') return;
    last = `status ${response.status}`;
    await sleep(4000);
  }
  throw new Error(`database never became ready (${last})`);
});

console.log('\nThe website');
await check('home page is the dashboard app', async () => {
  const { response, text } = await http('GET', '/', { headers: { Accept: 'text/html' } });
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(text.includes('id="root"'), 'does not look like the dashboard (no #root)');
});
await check('deep links work (single-page app fallback)', async () => {
  const { response, text } = await http('GET', '/app/projects/anything/feedback', {
    headers: { Accept: 'text/html' },
  });
  assert(
    response.status === 200 && text.includes('id="root"'),
    `expected the app, got ${response.status}`,
  );
});
await check('unknown API paths are a JSON 404, not a web page', async () => {
  const { response, json } = await http('GET', '/api/definitely-not-a-route', {
    headers: { Accept: 'text/html' },
  });
  assert(response.status === 404, `expected 404, got ${response.status}`);
  assert(json?.error?.code === 'NOT_FOUND', 'expected the JSON error shape');
});

console.log('\nThe widget');
await check('widget.js is served to other websites', async () => {
  const { response, text } = await http('GET', '/widget.js');
  assert(response.status === 200, `expected 200, got ${response.status}`);
  assert(/javascript/.test(response.headers.get('content-type') ?? ''), 'wrong content type');
  assert(
    response.headers.get('cross-origin-resource-policy') === 'cross-origin',
    'missing Cross-Origin-Resource-Policy: cross-origin',
  );
  assert(
    response.headers.get('access-control-allow-origin') === '*',
    'missing Access-Control-Allow-Origin: *',
  );
  assert(text.includes('FeedbackHub'), 'does not look like the widget');
});
await check('the public API answers browsers on other websites (CORS preflight)', async () => {
  const { response } = await http(
    'OPTIONS',
    '/api/public/projects/pk_AAAAAAAAAAAAAAAAAAAAAA/feedback',
    {
      headers: {
        Origin: 'https://some-customer-shop.example',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    },
  );
  assert(response.status === 204, `expected 204, got ${response.status}`);
  assert(response.headers.get('access-control-allow-origin') === '*', 'missing CORS header');
});
await check('an unknown project key is a 404', async () => {
  const { response, json } = await http(
    'GET',
    '/api/public/projects/pk_AAAAAAAAAAAAAAAAAAAAAA/roadmap',
  );
  assert(
    response.status === 404 && json?.error?.code === 'NOT_FOUND',
    `expected a JSON 404, got ${response.status}`,
  );
});

console.log('\nSecurity');
await check('security headers are present on pages', async () => {
  const { response } = await http('GET', '/', { headers: { Accept: 'text/html' } });
  assert(response.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
  assert(
    (response.headers.get('content-security-policy') ?? '').includes("script-src 'self'"),
    'missing Content-Security-Policy',
  );
  if (base.startsWith('https://'))
    assert(response.headers.get('strict-transport-security'), 'missing HTTPS-only (HSTS) header');
  assert(response.headers.get('x-powered-by') === null, 'the framework is advertising itself');
});
await check('a login attempt from another website is refused (CSRF protection)', async () => {
  const { response, json } = await http('POST', '/api/auth/login', {
    body: { email: 'a@example.com', password: 'whatever-password' },
    headers: { Origin: 'https://evil.example' },
  });
  assert(
    response.status === 403 && json?.error?.code === 'FORBIDDEN_ORIGIN',
    `expected 403 FORBIDDEN_ORIGIN, got ${response.status}`,
  );
});
await check('private routes need a login', async () => {
  const { response } = await http('GET', '/api/auth/me');
  assert(response.status === 401, `expected 401, got ${response.status}`);
});

if (full) {
  console.log('\nFull flow (creates a throwaway account "Smoke test")');
  const email = `smoke-${Date.now()}@example.invalid`;
  const password = `Smoke-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  const origin = new URL(base).origin;
  let cookie = '';
  let projectId = '';
  let publicKey = '';

  const api = async (method, path, body) => {
    const result = await http(method, path, { body, cookie, headers: { Origin: origin } });
    return result;
  };

  await check('register, with a locked-down session cookie', async () => {
    const { response, json } = await api('POST', '/api/auth/register', {
      email,
      password,
      name: 'Smoke Test',
    });
    assert(response.status === 201, `expected 201, got ${response.status} ${JSON.stringify(json)}`);
    const header = response.headers.getSetCookie().find((c) => c.startsWith('fh_session='));
    assert(header, 'no session cookie was set');
    assert(/HttpOnly/i.test(header), 'cookie is missing HttpOnly');
    assert(/SameSite=Lax/i.test(header), 'cookie is missing SameSite=Lax');
    if (base.startsWith('https://')) assert(/;\s*Secure/i.test(header), 'cookie is missing Secure');
    cookie = header.split(';')[0];
  });
  await check('create a workspace and project', async () => {
    const workspace = await api('POST', '/api/workspaces', { name: 'Smoke test' });
    assert(workspace.response.status === 201, `workspace: ${workspace.response.status}`);
    const project = await api('POST', `/api/workspaces/${workspace.json.workspace.id}/projects`, {
      name: 'Smoke project',
    });
    assert(project.response.status === 201, `project: ${project.response.status}`);
    projectId = project.json.project.id;
    publicKey = project.json.project.publicKey;
    assert(/^pk_/.test(publicKey), 'no public key');
  });
  await check('a visitor can send feedback with just the public key', async () => {
    const { response } = await http('POST', `/api/public/projects/${publicKey}/feedback`, {
      body: {
        type: 'OTHER',
        title: 'Smoke test message',
        description: 'Sent by the deployment smoke test.',
      },
    });
    assert(response.status === 201, `expected 201, got ${response.status}`);
  });
  await check('the team sees it in the inbox, private and under review', async () => {
    const { response, json } = await api('GET', `/api/projects/${projectId}/feedback`);
    assert(response.status === 200, `expected 200, got ${response.status}`);
    assert(
      json.total === 1 &&
        json.items[0].isPublic === false &&
        json.items[0].status === 'UNDER_REVIEW',
      'unexpected inbox contents',
    );
  });
  await check('the public roadmap stays hidden until it is switched on', async () => {
    const { response } = await http('GET', `/api/public/projects/${publicKey}/roadmap`);
    assert(response.status === 404, `expected 404, got ${response.status}`);
  });
  await check('log out ends the session', async () => {
    const out = await api('POST', '/api/auth/logout');
    assert(out.response.status === 204, `expected 204, got ${out.response.status}`);
    const { response } = await http('GET', '/api/auth/me', { cookie });
    assert(response.status === 401, `expected 401 after logout, got ${response.status}`);
  });
  console.log(
    `\n  Clean up later in the Neon SQL editor:  DELETE FROM "Workspace" WHERE name = 'Smoke test';  then  DELETE FROM "User" WHERE email LIKE 'smoke-%@example.invalid';`,
  );
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
