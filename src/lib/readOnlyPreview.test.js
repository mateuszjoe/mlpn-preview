/** @jest-environment node */
import 'whatwg-fetch';
import { createReadOnlyPreviewFetch } from './readOnlyPreview';

const origin = 'https://preview-source.supabase.co';
const anonKey = 'public-anonymous-key';
let network, guarded;

beforeEach(() => {
  network = jest.fn(async () => new Response('[]', { status: 200 }));
  guarded = createReadOnlyPreviewFetch({ supabaseUrl: origin, anonKey, fetchImpl: network });
});

test.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('%s never reaches the database network', async method => {
  const response = await guarded(`${origin}/rest/v1/match_events`, { method, body: '{}' });
  expect(response.status).toBe(403);
  expect((await response.json()).code).toBe('PREVIEW_READ_ONLY');
  expect(network).not.toHaveBeenCalled();
});

test.each([
  '/rest/v1/rpc/submit_contact_message', '/rest/v1/rpc/save_tournament_document',
  '/auth/v1/authorize?provider=google', '/auth/v1/user', '/functions/v1/admin',
  '/storage/v1/object/avatars/test.png', '/rest/v1/profiles', '/rest/v1/contact_messages',
])('even GET is blocked for %s', async path => {
  expect((await guarded(`${origin}${path}`)).status).toBe(403);
  expect(network).not.toHaveBeenCalled();
});

test('public reads preserve filters and range while discarding authenticated credentials', async () => {
  const url = `${origin}/rest/v1/v_matches?season_year=eq.2026&select=id`;
  await guarded(url, { headers: { Authorization: 'Bearer signed-in-admin', apikey: 'wrong', Range: '0-499', 'Accept-Profile': 'private', 'X-HTTP-Method-Override': 'DELETE' }, credentials: 'include' });
  const [actualUrl, request] = network.mock.calls[0];
  expect(actualUrl).toBe(url);
  expect(request.method).toBe('GET');
  expect(request.credentials).toBe('omit');
  expect(request.redirect).toBe('error');
  expect(request.headers.get('Authorization')).toBe(`Bearer ${anonKey}`);
  expect(request.headers.get('apikey')).toBe(anonKey);
  expect(request.headers.get('Range')).toBe('0-499');
  expect(request.headers.get('Accept-Profile')).toBe('public');
  expect(request.headers.has('X-HTTP-Method-Override')).toBe(false);
});

test('HEAD reads are allowed, while a POST hidden in a Request remains blocked', async () => {
  await guarded(new Request(`${origin}/rest/v1/players`, { method: 'HEAD' }));
  expect(network.mock.calls[0][1].method).toBe('HEAD');
  network.mockClear();
  expect((await guarded(new Request(`${origin}/rest/v1/players`, { method: 'POST', body: '{}' }))).status).toBe(403);
  expect(network).not.toHaveBeenCalled();
});

test('malformed URLs, other origins and credentialed URLs never receive the anonymous key', async () => {
  for (const url of ['bad-url', 'https://other.example/rest/v1/players', 'https://admin:password@preview-source.supabase.co/rest/v1/players']) {
    expect((await guarded(url)).status).toBe(403);
  }
  expect(network).not.toHaveBeenCalled();
});
