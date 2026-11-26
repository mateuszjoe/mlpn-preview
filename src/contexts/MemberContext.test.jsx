import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemberProvider, useMember } from './MemberContext';
import { AuthProvider, useAuth } from './AuthContext';
import { memberClient, fetchMemberProviders, finishMemberCallback } from '../lib/memberAuth';
import { supabase } from '../lib/supabase';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn() }, from: jest.fn() } }));
jest.mock('../lib/readOnlyPreview', () => ({ IS_REVIEW_PREVIEW: true, PREVIEW_READ_ONLY_MESSAGE: 'Wersja do oceny.' }));
jest.mock('../lib/memberAuth', () => ({
  ...jest.requireActual('../lib/memberAuth'),
  memberClient: { auth: { getSession: jest.fn(), exchangeCodeForSession: jest.fn(), onAuthStateChange: jest.fn(), signInWithOAuth: jest.fn(), signOut: jest.fn(), updateUser: jest.fn() } },
  memberConfig: { url: 'https://member-review.supabase.co', key: 'sb_publishable_test' },
  fetchMemberProviders: jest.fn(), finishMemberCallback: jest.fn(), storeMemberReturn: jest.fn(),
}));

const teamId = '7eda0c52-c288-4c95-a126-1f8d59bbf7f7';
const member = { id: 'member-1', email: 'member@example.invalid', user_metadata: { full_name: 'Jan Testowy', role: 'admin', mlpn_team_id: 'old-site-preference', mlpn_preview_team_id: teamId } };
const originalPublicUrl = process.env.PUBLIC_URL;
const locationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');
let host, root, current, staff, authCallback, unsubscribe;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  process.env.PUBLIC_URL = '/mlpn-preview';
  Object.defineProperty(window, 'location', { configurable: true, value: { origin: 'http://localhost', pathname: '/mlpn-preview/gry', search: '', hash: '', assign: jest.fn() } });
  jest.clearAllMocks();
  unsubscribe = jest.fn();
  memberClient.auth.onAuthStateChange.mockImplementation(callback => { authCallback = callback; return { data: { subscription: { unsubscribe } } }; });
  memberClient.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  memberClient.auth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
  memberClient.auth.signOut.mockResolvedValue({ error: null });
  memberClient.auth.updateUser.mockResolvedValue({ data: { user: member }, error: null });
  memberClient.auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://member-review.supabase.co/auth/v1/authorize?provider=google' }, error: null });
  fetchMemberProviders.mockResolvedValue({ google: true, facebook: true });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  Object.defineProperty(window, 'location', locationDescriptor);
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = originalPublicUrl;
});
function Consumer() { current = useMember(); staff = useAuth(); return <span>{current.user?.id || 'guest'}</span>; }
const render = async strict => act(async () => root.render(strict
  ? <StrictMode><AuthProvider><MemberProvider><Consumer /></MemberProvider></AuthProvider></StrictMode>
  : <AuthProvider><MemberProvider><Consumer /></MemberProvider></AuthProvider>));

test('a member session never provides staff authorization even if user metadata says admin', async () => {
  memberClient.auth.getSession.mockResolvedValue({ data: { session: { user: member } } });
  await render();
  expect(current.user).toEqual(member); expect(current.teamId).toBe(teamId);
  expect(staff.user).toBeNull(); expect(staff.hasAdminAccess).toBe(false); expect(staff.can('users.write')).toBe(false);
  expect(supabase.auth.getSession).not.toHaveBeenCalled(); expect(supabase.auth.onAuthStateChange).not.toHaveBeenCalled(); expect(supabase.from).not.toHaveBeenCalled();
});

test('StrictMode exchanges the callback code only once and returns only after the session resolves', async () => {
  window.location.pathname = '/mlpn-preview/auth/callback'; window.location.search = '?code=strict-mode-code';
  const pending = deferred(); memberClient.auth.exchangeCodeForSession.mockReturnValue(pending.promise);
  await render(true);
  expect(memberClient.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  expect(finishMemberCallback).not.toHaveBeenCalled(); expect(current.loading).toBe(true);
  await act(async () => pending.resolve({ data: { session: { user: member } } }));
  expect(current.user.id).toBe(member.id); expect(current.loading).toBe(false);
  expect(finishMemberCallback).toHaveBeenCalledTimes(1);
});

test('an auth event wins over a stale initial session response', async () => {
  const pending = deferred(); memberClient.auth.getSession.mockReturnValue(pending.promise);
  await render();
  await act(async () => authCallback('SIGNED_IN', { user: member }));
  await act(async () => pending.resolve({ data: { session: null } }));
  expect(current.user).toEqual(member);
});

test('Google and Facebook use the preview callback and unavailable providers cannot start login', async () => {
  await render();
  await act(async () => current.signIn('google'));
  expect(memberClient.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: 'http://localhost/mlpn-preview/auth/callback', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
  expect(window.location.assign).toHaveBeenCalledWith('https://member-review.supabase.co/auth/v1/authorize?provider=google');
  await act(async () => current.signIn('facebook'));
  expect(memberClient.auth.signInWithOAuth).toHaveBeenLastCalledWith({ provider: 'facebook', options: { redirectTo: 'http://localhost/mlpn-preview/auth/callback', skipBrowserRedirect: true, scopes: 'email' } });
  memberClient.auth.signInWithOAuth.mockClear();
  await act(async () => current.signIn('github'));
  expect(memberClient.auth.signInWithOAuth).not.toHaveBeenCalled();
  expect(current.authError).toContain('nie jest jeszcze dostępna');
});

test('OAuth redirects outside the member project or its authorize endpoint are rejected', async () => {
  await render();
  for (const url of ['https://evil.example/auth/v1/authorize', 'https://npbpegyfsxbsuzlixqva.supabase.co/auth/v1/authorize', 'https://member-review.supabase.co/rest/v1/profiles']) {
    memberClient.auth.signInWithOAuth.mockResolvedValue({ data: { url }, error: null });
    await act(async () => current.signIn('google'));
    expect(current.authError).toBeTruthy(); expect(current.pendingProvider).toBe('');
  }
  expect(window.location.assign).not.toHaveBeenCalled();
});

test('disabled social providers cannot start login', async () => {
  fetchMemberProviders.mockResolvedValue({ google: false, facebook: false });
  await render();
  await act(async () => current.signIn('google'));
  await act(async () => current.signIn('facebook'));
  expect(memberClient.auth.signInWithOAuth).not.toHaveBeenCalled();
  expect(window.location.assign).not.toHaveBeenCalled();
  expect(current.providersLoading).toBe(false);
});

test('provider cancellation cleans up callback state and gives a safe error', async () => {
  window.location.pathname = '/mlpn-preview/auth/callback'; window.location.search = '?error=access_denied&error_description=secret';
  await render();
  expect(current.authError).toContain('anulowane');
  expect(current.authError).not.toContain('secret');
  expect(current.loading).toBe(false); expect(finishMemberCallback).toHaveBeenCalledTimes(1);
  expect(memberClient.auth.exchangeCodeForSession).not.toHaveBeenCalled();
});

test('provider cancellation in the URL hash also returns from the callback with a safe error', async () => {
  window.location.pathname = '/mlpn-preview/auth/callback'; window.location.hash = '#error=access_denied&error_description=private';
  await render();
  expect(current.authError).toContain('anulowane'); expect(current.authError).not.toContain('private');
  expect(current.loading).toBe(false); expect(finishMemberCallback).toHaveBeenCalledTimes(1);
  expect(memberClient.auth.exchangeCodeForSession).not.toHaveBeenCalled();
});

test('saving a team updates only a non-privileged preference and rejects invalid identifiers', async () => {
  memberClient.auth.getSession.mockResolvedValue({ data: { session: { user: member } } });
  await render();
  await act(async () => current.saveTeam('admin'));
  expect(memberClient.auth.updateUser).not.toHaveBeenCalled(); expect(current.saveError).toContain('Wybierz drużynę');
  await act(async () => current.saveTeam(teamId));
  expect(memberClient.auth.updateUser).toHaveBeenLastCalledWith({ data: { mlpn_preview_team_id: teamId } });
  expect(staff.hasAdminAccess).toBe(false);
  memberClient.auth.updateUser.mockResolvedValue({ data: { user: { ...member, user_metadata: { ...member.user_metadata, mlpn_preview_team_id: null } } } });
  await act(async () => current.saveTeam(null));
  expect(memberClient.auth.updateUser).toHaveBeenLastCalledWith({ data: { mlpn_preview_team_id: null } });
  expect(current.teamId).toBeNull();
  expect(current.user.user_metadata.mlpn_team_id).toBe('old-site-preference');
});

test('a preference response cannot restore a member who signed out while saving', async () => {
  memberClient.auth.getSession.mockResolvedValue({ data: { session: { user: member } } });
  await render();
  const pending = deferred(); memberClient.auth.updateUser.mockReturnValue(pending.promise);
  let saving;
  await act(async () => { saving = current.saveTeam(teamId); });
  await act(async () => authCallback('SIGNED_OUT', null));
  await act(async () => { pending.resolve({ data: { user: member } }); await saving; });
  expect(current.user).toBeNull(); expect(current.saving).toBe(false);
});

test('logout is local to the member session and handles network failures without losing the UI', async () => {
  memberClient.auth.getSession.mockResolvedValue({ data: { session: { user: member } } });
  await render();
  memberClient.auth.signOut.mockRejectedValueOnce(new Error('offline'));
  await act(async () => current.signOut());
  expect(current.authError).toContain('wylogować'); expect(current.user).toEqual(member);
  await act(async () => current.signOut());
  expect(memberClient.auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
  expect(current.user).toBeNull();
});
