import 'whatwg-fetch';
import { createClient } from '@supabase/supabase-js';
import {
  createMemberFetch, fetchMemberProviders, finishMemberCallback, getMemberConfig,
  initialMemberSession, MEMBER_AUTH_STORAGE_KEY, memberAuthMessage, safeMemberReturn, storeMemberReturn,
} from './memberAuth';
import { createReadOnlyPreviewFetch } from './readOnlyPreview';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({ auth: {} })) }));

const memberOrigin = 'https://member-review.supabase.co';
const leagueOrigin = 'https://npbpegyfsxbsuzlixqva.supabase.co';
const configEnv = { REACT_APP_MEMBER_SUPABASE_URL: memberOrigin, REACT_APP_MEMBER_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', REACT_APP_SUPABASE_URL: leagueOrigin };
const originalEnv = { ...process.env };
const oldFetch = global.fetch;
beforeEach(() => {
  process.env.PUBLIC_URL = '/mlpn-preview';
  window.history.replaceState({}, '', '/mlpn-preview/');
  sessionStorage.clear(); jest.clearAllMocks();
});
afterEach(() => {
  process.env = { ...originalEnv };
  global.fetch = oldFetch;
  sessionStorage.clear(); jest.restoreAllMocks();
});

test('member config requires explicit publishable credentials, including when reusing the existing MLPN identity project', () => {
  expect(getMemberConfig(configEnv)).toEqual({ url: memberOrigin, key: 'sb_publishable_test' });
  expect(getMemberConfig({ ...configEnv, REACT_APP_MEMBER_SUPABASE_URL: leagueOrigin })).toEqual({ url: leagueOrigin, key: 'sb_publishable_test' });
  expect(getMemberConfig({})).toBeNull();
  expect(getMemberConfig({ REACT_APP_SUPABASE_URL: leagueOrigin, REACT_APP_SUPABASE_ANON_KEY: 'sb_publishable_league' })).toBeNull();
  const invalidUrls = ['http://member-review.supabase.co', `${memberOrigin}/rest/v1`, `${memberOrigin}?redirect=1`, 'https://user:password@member-review.supabase.co'];
  invalidUrls.forEach(url => expect(getMemberConfig({ ...configEnv, REACT_APP_MEMBER_SUPABASE_URL: url })).toBeNull());
  expect(getMemberConfig({ ...configEnv, REACT_APP_SUPABASE_URL: memberOrigin })).toEqual({ url: memberOrigin, key: 'sb_publishable_test' });
  expect(getMemberConfig({ ...configEnv, REACT_APP_MEMBER_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_wrong' })).toBeNull();
  expect(getMemberConfig({ ...configEnv, REACT_APP_MEMBER_SUPABASE_PUBLISHABLE_KEY: 'legacy-service-role-jwt' })).toBeNull();
});

test('member client has an isolated storage namespace, PKCE and no automatic URL detection', () => {
  Object.assign(process.env, configEnv);
  jest.isolateModules(() => { require('./memberAuth'); });
  expect(createClient).toHaveBeenCalledWith(memberOrigin, 'sb_publishable_test', expect.objectContaining({
    auth: expect.objectContaining({ storageKey: MEMBER_AUTH_STORAGE_KEY, flowType: 'pkce', detectSessionInUrl: false }),
    global: { fetch: expect.any(Function) },
  }));
  expect(MEMBER_AUTH_STORAGE_KEY).not.toBe('mlpn-auth');
});

test('member fetch isolates Auth calls and never follows redirects or browser cookies', async () => {
  const network = jest.fn(async () => ({ ok: true }));
  const guarded = createMemberFetch(memberOrigin, network);
  const headers = { Authorization: 'Bearer member-token' };
  await guarded(`${memberOrigin}/auth/v1/user`, { method: 'PUT', headers, body: '{}', credentials: 'include', redirect: 'follow' });
  expect(network).toHaveBeenCalledWith(`${memberOrigin}/auth/v1/user`, expect.objectContaining({ headers, credentials: 'omit', redirect: 'error' }));
  network.mockClear();
  for (const url of [`${leagueOrigin}/auth/v1/user`, `${leagueOrigin}/rest/v1/profiles`, `${memberOrigin}/rest/v1/profiles`, `${memberOrigin}/functions/v1/admin`, 'https://evil.example/auth/v1/user']) {
    await expect(guarded(url, { headers })).rejects.toThrow();
  }
  expect(network).not.toHaveBeenCalled();
});

test('member storage is confined to new preview avatars and cannot read or mutate other buckets', async () => {
  const network = jest.fn(async () => ({ ok: true }));
  const guarded = createMemberFetch(memberOrigin, network);
  const bucket = '/storage/v1/object/mlpn-preview-avatars';
  const path = 'c942df9f-efc3-4131-bc97-f73acd579d23/avatar-18b57b84-124d-4fc1-b396-82bf7291dd2c.webp';
  await guarded(`${memberOrigin}${bucket}/${path}`, { method: 'POST' });
  await guarded(`${memberOrigin}${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: [path] }) });
  await guarded(`${memberOrigin}/storage/v1/object/public/mlpn-preview-avatars/${path}`);
  expect(network).toHaveBeenCalledTimes(3); network.mockClear();
  for (const [url, method] of [
    [`${bucket}/${path}`, 'PUT'], ['/storage/v1/object/typer-avatars/' + path, 'POST'],
    [`${bucket}-other/${path}`, 'POST'], [`${bucket}/../teams/${path}`, 'POST'],
    [`${bucket}/user/file.svg`, 'POST'], [`${bucket}/%2e%2e%2f${path}`, 'POST'],
    ['/storage/v1/object/list/mlpn-preview-avatars', 'POST'], ['/storage/v1/bucket/mlpn-preview-avatars', 'DELETE'],
  ]) await expect(guarded(`${memberOrigin}${url}`, { method })).rejects.toThrow();
  expect(network).not.toHaveBeenCalled();
});

test('a shared MLPN identity project permits auth calls but never authenticated league-data access', async () => {
  const network = jest.fn(async () => ({ ok: true }));
  const guarded = createMemberFetch(leagueOrigin, network);
  await guarded(`${leagueOrigin}/auth/v1/user`, { method: 'PUT', body: JSON.stringify({ data: { mlpn_preview_team_id: null } }) });
  expect(network.mock.calls[0][1].credentials).toBe('omit');
  network.mockClear();
  for (const path of ['/rest/v1/profiles', '/rest/v1/teams', '/rest/v1/rpc/update_score', '/functions/v1/admin', '/storage/v1/object/avatars']) {
    await expect(guarded(`${leagueOrigin}${path}`, { method: 'POST' })).rejects.toThrow();
  }
  expect(network).not.toHaveBeenCalled();
});

test('member fetch supports URL inputs and rejects malformed or credentialed URLs without network access', async () => {
  const network = jest.fn(async () => ({ ok: true }));
  const guarded = createMemberFetch(memberOrigin, network);
  await guarded(new URL(`${memberOrigin}/auth/v1/settings`));
  expect(network).toHaveBeenCalledTimes(1); network.mockClear();
  await expect(guarded('not a valid URL')).rejects.toThrow();
  await expect(guarded('https://user:password@member-review.supabase.co/auth/v1/user')).rejects.toThrow();
  expect(network).not.toHaveBeenCalled();
});

test('a stalled auth request times out and caller cancellation is forwarded', async () => {
  jest.useFakeTimers();
  const network = jest.fn((_url, options) => new Promise((_resolve, reject) => {
    if (options.signal.aborted) reject(new Error('aborted'));
    else options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  }));
  try {
    const guarded = createMemberFetch(memberOrigin, network);
    const timeoutRequest = guarded(`${memberOrigin}/auth/v1/settings`);
    const timeoutResult = expect(timeoutRequest).rejects.toThrow('aborted');
    jest.advanceTimersByTime(15000); await timeoutResult;
    const controller = new AbortController();
    const cancelledRequest = guarded(`${memberOrigin}/auth/v1/user`, { signal: controller.signal });
    const cancelledResult = expect(cancelledRequest).rejects.toThrow('aborted');
    controller.abort(); await cancelledResult;
    expect(jest.getTimerCount()).toBe(0);
  } finally { jest.useRealTimers(); }
});

test('league reads strip a member token and retain the anonymous read-only restrictions', async () => {
  const network = jest.fn(async () => new Response('[]', { status: 200 }));
  const guarded = createReadOnlyPreviewFetch({ supabaseUrl: leagueOrigin, anonKey: 'public-league-key', fetchImpl: network });
  await guarded(`${leagueOrigin}/rest/v1/teams`, { headers: { Authorization: 'Bearer member-token', apikey: 'sb_publishable_member' }, credentials: 'include' });
  expect(network.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer public-league-key');
  expect(network.mock.calls[0][1].headers.get('apikey')).toBe('public-league-key');
  expect(network.mock.calls[0][1].credentials).toBe('omit');
  network.mockClear();
  expect((await guarded(`${leagueOrigin}/auth/v1/user`)).status).toBe(403);
  expect((await guarded(`${leagueOrigin}/rest/v1/teams`, { method: 'PATCH' })).status).toBe(403);
  expect(network).not.toHaveBeenCalled();
});

test('return routes stay within the preview prefix and remove OAuth credentials', () => {
  for (const value of ['https://evil.example', '//evil.example', '/\\evil.example', '/mlpn-website/gry', '/mlpn-preview/../admin', '/mlpn-preview/auth/callback?code=test', null]) {
    expect(safeMemberReturn(value)).toBe('/mlpn-preview/');
  }
  expect(safeMemberReturn('/mlpn-preview/gry/fantasy?sezon=2026&code=private&error=denied#sklad')).toBe('/mlpn-preview/gry/fantasy?sezon=2026#sklad');
});

test('OAuth return storage is scoped, consumed once and preserves the previous view', () => {
  window.history.replaceState({}, '', '/mlpn-preview/gry/fantasy?sezon=2026');
  sessionStorage.setItem('mlpn-auth', 'unrelated');
  storeMemberReturn();
  window.history.replaceState({}, '', '/mlpn-preview/auth/callback?code=private');
  const popstate = jest.fn(); window.addEventListener('popstate', popstate);
  try {
    finishMemberCallback();
    expect(window.location.pathname + window.location.search).toBe('/mlpn-preview/gry/fantasy?sezon=2026');
    expect(popstate).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('mlpn-preview:member-return')).toBeNull();
    expect(sessionStorage.getItem('mlpn-auth')).toBe('unrelated');
    finishMemberCallback(); expect(window.location.pathname).toBe('/mlpn-preview/');
  } finally { window.removeEventListener('popstate', popstate); }
});

test('PKCE exchange is shared for repeated initialization and no code is exchanged on cancellation', async () => {
  const response = { data: { session: { user: { id: 'test-user' } } } };
  const client = { auth: { exchangeCodeForSession: jest.fn(async () => response), getSession: jest.fn(async () => response) } };
  const first = initialMemberSession(client, '?code=one-use-code');
  const second = initialMemberSession(client, '?code=one-use-code');
  expect(first).toBe(second); await first;
  expect(client.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  await expect(initialMemberSession(client, '?error=access_denied&code=unused')).rejects.toThrow('access_denied');
  expect(client.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  await initialMemberSession(client, '');
  expect(client.auth.getSession).toHaveBeenCalledTimes(1);
});

test('hash-based OAuth cancellation is handled without exchanging code or keeping the callback fragment', async () => {
  const client = { auth: { exchangeCodeForSession: jest.fn(), getSession: jest.fn() } };
  window.history.replaceState({}, '', '/mlpn-preview/gry?sezon=2026#ranking');
  storeMemberReturn();
  window.history.replaceState({}, '', '/mlpn-preview/auth/callback#error=access_denied&error_code=oauth_denied&error_description=private');
  await expect(initialMemberSession(client)).rejects.toThrow('access_denied');
  expect(client.auth.exchangeCodeForSession).not.toHaveBeenCalled(); expect(client.auth.getSession).not.toHaveBeenCalled();
  finishMemberCallback();
  expect(window.location.pathname + window.location.search + window.location.hash).toBe('/mlpn-preview/gry?sezon=2026#ranking');
  expect(window.location.href).not.toContain('error_description');
});

test('provider availability requires exact true values and errors expose only safe user messages', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ external: { google: true, facebook: 'true' } }) }));
  expect(await fetchMemberProviders({ url: memberOrigin, key: 'sb_publishable_test' })).toEqual({ google: true, facebook: false });
  expect(global.fetch.mock.calls[0][0]).toBe(`${memberOrigin}/auth/v1/settings`);
  expect(global.fetch.mock.calls[0][1].credentials).toBe('omit');
  expect(memberAuthMessage(new Error('access_denied'))).toContain('anulowane');
  expect(memberAuthMessage(new Error('flow_state_expired'))).toContain('wygasł');
  expect(memberAuthMessage(new Error('provider not enabled'))).toContain('nie jest jeszcze dostępna');
  expect(memberAuthMessage(new Error('internal secret details'))).not.toContain('internal secret');
});
