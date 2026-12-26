/* SoMeMetric · Dimensions and Altmetric relay (Cloudflare Worker, ES module syntax)
   Browsers cannot call the Dimensions Analytics API or read altmetric.com details pages directly because
   neither sends CORS headers. This relay forwards exactly
   three endpoints and adds CORS headers for the origins you allow:
     POST /api/auth.json               -> https://app.dimensions.ai/api/auth.json
     POST /api/dsl/v2                  -> https://app.dimensions.ai/api/dsl/v2
     GET  /altmetric/details?doi=DOI   -> https://www.altmetric.com/details/doi/DOI (public page, read-only;
                                          used for Altmetric's own "Attention Score in Context" journal figures)
   Optional environment variables (Settings > Variables in the Cloudflare dashboard):
     DIMENSIONS_KEY   your Dimensions API key, stored as a secret; used when the browser sends no key
     ALLOWED_ORIGINS  comma-separated list, e.g. "https://paulmaababa2.github.io,http://localhost:8080"
   Nothing is logged or stored by this script. */
const UPSTREAM = 'https://app.dimensions.ai';
const PATHS = new Set(['/api/auth.json', '/api/dsl/v2']);
const DEFAULT_ORIGINS = 'https://paulmaababa2.github.io';

function corsFor(origin, env) {
  const list = String((env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
  const ok = list.includes('*') || list.includes(origin);
  return { ok, headers: { 'Access-Control-Allow-Origin': ok ? (list.includes('*') ? '*' : origin) : list[0], 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } };
}
const reply = (status, obj, headers) => new Response(JSON.stringify(obj), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export async function handle(request, env = {}) {
  const origin = request.headers.get('Origin') || '';
  const { ok, headers } = corsFor(origin, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers });
  if (origin && !ok) return reply(403, { error: 'Origin not allowed by this relay. Add it to ALLOWED_ORIGINS.' }, headers);
  const u = new URL(request.url); const path = u.pathname.replace(/\/+$/, '');
  if (path === '/altmetric/details') {
    if (request.method !== 'GET') return reply(405, { error: 'Use GET' }, headers);
    const doi = String(u.searchParams.get('doi') || '').trim().toLowerCase();
    if (!/^10\.\d{4,9}\/\S{1,300}$/.test(doi)) return reply(400, { error: 'A valid DOI is required' }, headers);
    let a;
    try { a = await fetch('https://www.altmetric.com/details/doi/' + doi.split('/').map(encodeURIComponent).join('/').replace(/^10\.(\d+)%2F/, '10.$1/'), { headers: { Accept: 'text/html', 'User-Agent': 'SoMeMetric relay (non-commercial research use)' }, redirect: 'follow' }); }
    catch (e) { return reply(502, { error: 'altmetric.com could not be reached from the relay' }, headers); }
    if (a.status === 404) return reply(404, { error: 'No Altmetric details page for this DOI' }, headers);
    const html = await a.text();
    return new Response(html, { status: a.status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  }
  if (request.method !== 'POST' || !PATHS.has(path)) return reply(404, { error: 'Only POST /api/auth.json, POST /api/dsl/v2, and GET /altmetric/details are relayed.' }, headers);
  let body = await request.text();
  if (body.length > 20000) return reply(413, { error: 'Request too large' }, headers);
  const up = { 'Content-Type': path === '/api/auth.json' ? 'application/json' : 'text/plain; charset=utf-8', Accept: 'application/json' };
  if (path === '/api/auth.json') {
    let key = ''; try { key = (JSON.parse(body || '{}').key || '').trim(); } catch { }
    if (!key && env.DIMENSIONS_KEY) key = env.DIMENSIONS_KEY;
    if (!key) return reply(401, { error: 'No Dimensions API key: enter one in SoMeMetric or set DIMENSIONS_KEY on the relay.' }, headers);
    body = JSON.stringify({ key });
  } else {
    const auth = request.headers.get('Authorization') || '';
    if (!/^JWT\s+\S+/.test(auth)) return reply(401, { error: 'Missing Dimensions token' }, headers);
    up.Authorization = auth;
  }
  let r;
  try { r = await fetch(UPSTREAM + path, { method: 'POST', headers: up, body }); }
  catch (e) { return reply(502, { error: 'Dimensions could not be reached from the relay' }, headers); }
  const text = await r.text();
  return new Response(text, { status: r.status, headers: { ...headers, 'Content-Type': r.headers.get('Content-Type') || 'application/json' } });
}

export default { fetch: (request, env) => handle(request, env) };
