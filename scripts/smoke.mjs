// End-to-end API smoke test. Run with the API listening on :3001:
//   PORT=3001 node server/index.js   (terminal 1)
//   node scripts/smoke.mjs           (terminal 2)
// Exits 0 when every check passes; prints PASS/FAIL lines and a summary.

const BASE = process.env.SMOKE_URL || 'http://127.0.0.1:3001';
let cookie = '';
let checks = 0, failed = 0;

function ok(cond, name) {
  checks++;
  if (cond) console.log(`  PASS  ${name}`);
  else { failed++; console.log(`  FAIL  ${name}`); }
}

async function api(method, path, body, expectStatus) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const data = await res.json().catch(() => null);
  if (expectStatus) ok(res.status === expectStatus, `${method} ${path} -> ${expectStatus} (got ${res.status})`);
  return data;
}

const stamp = Date.now();
const admin = { username: `admin_${stamp}`, display_name: 'Admin', email: `admin_${stamp}@test.local`, password: 'password123' };
const bob = { username: `bob_${stamp}`, display_name: 'Bob', email: `bob_${stamp}@test.local`, password: 'password456' };

async function main() {
  console.log('— auth —');
  const reg = await api('POST', '/auth/register', admin, 200);
  ok(reg?.user?.username === admin.username, 'register returns self user');
  if (reg?.user?.is_admin) ok(true, 'first account becomes admin');
  else console.log('  SKIP  first account becomes admin (instance already has users)');
  ok(typeof reg?.verification_link === 'string', 'sandbox mode returns verification link');
  const vt = new URL(reg.verification_link).searchParams.get('token');
  await api('POST', '/auth/verify-email', { token: vt }, 200);
  const me = await api('GET', '/auth/me');
  ok(me?.user?.email_verified === true, 'verify-email marks user verified');

  // resend cooldown
  const resend = await fetch(`${BASE}/api/auth/resend-verification`, { method: 'POST', headers: { cookie } });
  ok(resend.status === 400 || resend.status === 200, 'resend on verified account answers ok/already');

  await api('POST', '/auth/logout');
  const login = await api('POST', '/auth/login', { login: admin.username, password: admin.password }, 200);
  ok(login?.user?.id === reg.user.id, 'login works');

  console.log('— servers & channels —');
  const srv = await api('POST', '/servers/create', { name: 'Test Server' }, 200);
  const serverId = srv?.id || srv?.server?.id;
  ok(!!serverId, 'create server');
  const sd = await api('GET', `/servers/${serverId}`);
  const general = sd?.channels?.find((c) => c.type === 'text');
  ok(!!general, 'default channel exists');

  const chan = await api('POST', `/servers/${serverId}/channels`, { name: 'smoke-zone', type: 'text' }, 200);
  const chanId = chan?.channel?.id || chan?.id;
  ok(!!chanId, 'create channel');
  const cat = await api('POST', `/servers/${serverId}/categories`, { name: 'Cat' }, 200);
  ok(!!(cat?.category?.id || cat?.id), 'create category');

  console.log('— messaging —');
  const msg = await api('POST', `/channels/${chanId}/messages`, { payload: { content: 'hello world' } }, 200);
  const msgId = msg?.message?.id;
  ok(!!msgId, 'send message');
  await api('PATCH', `/messages/${msgId}`, { content: 'hello edited' }, 200);
  await api('PUT', `/messages/${msgId}/reactions/%F0%9F%91%8D`, {}, 200);
  await api('PUT', `/messages/${msgId}/pin`, {}, 200);
  const pins = await api('GET', `/channels/${chanId}/pins`);
  ok((pins?.messages || []).some((m) => m.id === msgId), 'pin message');
  const thr = await api('POST', `/messages/${msgId}/thread`, { name: 'smoke thread' }, 200);
  const threadId = thr?.thread?.id;
  ok(!!threadId, 'create thread');
  await api('POST', `/channels/${chanId}/messages`, { payload: { content: 'in thread', thread_id: threadId } }, 200);
  const thrMsgs = await api('GET', `/threads/${threadId}/messages`);
  ok((thrMsgs?.messages || []).some((m) => m.content === 'in thread'), 'thread message stored');
  const search = await api('GET', `/servers/${serverId}/search?q=edited`);
  ok((search?.results || []).some((m) => m.id === msgId), 'server search finds message');

  console.log('— members, roles, moderation —');
  const role = await api('POST', `/servers/${serverId}/roles`, { name: 'Mods' }, 200);
  ok(!!(role?.role?.id || role?.id), 'create role');
  const inv = await api('POST', `/servers/${serverId}/invites`, { max_uses: 5 }, 200);
  const code = inv?.invite?.code || inv?.code;
  ok(!!code, 'create invite');

  // second user joins via invite
  cookie = '';
  await api('POST', '/auth/register', bob, 200);
  await api('POST', '/auth/logout');
  await api('POST', '/auth/login', { login: bob.username, password: bob.password }, 200);
  const joined = await api('POST', `/invites/${code}/join`, {});
  ok(!!(joined?.server_id || joined?.server?.id), 'bob joins via invite');

  // friends + DM
  await api('POST', '/users/@me/friends', { username: admin.username }, 200);
  cookie = '';
  await api('POST', '/auth/login', { login: admin.username, password: admin.password }, 200);
  const pending = await api('GET', '/users/@me/friends');
  const incomingId = (pending?.friends || []).find((f) => f.state === 'pending' && f.incoming)?.user?.id;
  ok(!!incomingId, 'incoming friend request visible');
  if (incomingId) await api('PUT', `/users/@me/friends/${incomingId}/accept`, {});
  await api('GET', '/users/@me/blocks');
  const friends = await api('GET', '/users/@me/friends');
  ok((friends?.friends || []).some((f) => f.state === 'accepted'), 'friend accepted both sides');

  const bobId = (friends?.friends || []).find((f) => f.state === 'accepted')?.user?.id;
  const dm = await api('POST', '/users/@me/channels', { recipient_ids: [bobId], type: 'dm' }, 200);
  const dmId = dm?.channel?.id;
  ok(!!dmId, 'open DM');
  await api('POST', `/channels/${dmId}/messages`, { payload: { content: 'dm ping' } }, 200);
  const dmMsgs = await api('GET', `/channels/${dmId}/messages`);
  ok((dmMsgs?.messages || []).some((m) => m.content === 'dm ping'), 'dm message stored');

  console.log('— settings & misc —');
  await api('POST', '/users/@me/settings', { theme: 'light', notifications: { sounds: false } }, 200);
  const me2 = await api('GET', '/auth/me');
  ok(me2?.settings?.notifications?.sounds === false, 'settings persist');
  const disc = await api('GET', '/discovery');
  ok(Array.isArray(disc?.servers), 'discovery endpoint works');
  const health = await fetch(`${BASE}/api/health`);
  ok(health.status === 200, 'health endpoint');

  console.log(`\n${checks - failed}/${checks} checks passed${failed ? `, ${failed} FAILED` : ''}`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('smoke crashed:', e); process.exit(1); });
