import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemberProvider, useMember } from './MemberContext';
import { AuthProvider, useAuth } from './AuthContext';
import { memberClient, fetchMemberProviders, finishMemberCallback } from '../lib/memberAuth';
import { supabase } from '../lib/supabase';
import { uploadMemberAvatar, deleteMemberAvatar } from '../lib/memberAvatar';

jest.mock('../lib/memberAvatar', () => ({ uploadMemberAvatar: jest.fn(), deleteMemberAvatar: jest.fn() }));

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
  uploadMemberAvatar.mockResolvedValue({ path: '00000000-0000-4000-8000-000000000101/avatar-00000000-0000-4000-8000-000000000103.webp' });
  deleteMemberAvatar.mockResolvedValue(undefined);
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

const photoMember = { ...member, id: '00000000-0000-4000-8000-000000000101',
  app_metadata: { provider: 'google', providers: ['google'] },
  identities: [{ provider: 'google', identity_data: { avatar_url: 'https://lh3.googleusercontent.com/test-photo' } }],
  user_metadata: { ...member.user_metadata,
    mlpn_preview_avatar_path: '00000000-0000-4000-8000-000000000101/avatar-00000000-0000-4000-8000-000000000102.webp',
    mlpn_preview_avatar_source: 'upload' } };
const profileEdit = { displayName: 'Nowy gracz', teamId, avatarSource: 'google' };
const signInPhotoMember = async () => {
  memberClient.auth.getSession.mockResolvedValue({ data: { session: { user: photoMember } } });
  memberClient.auth.updateUser.mockImplementation(async ({ data }) => ({ data: { user: { ...photoMember, user_metadata: { ...photoMember.user_metadata, ...data } } }, error: null }));
  await render();
};

test('profile editing updates only preview preferences and can switch back to the provider photo', async () => {
  await signInPhotoMember();
  let saved;
  await act(async () => { saved = await current.saveProfile(profileEdit); });
  expect(saved).toBe(true);
  expect(memberClient.auth.updateUser).toHaveBeenLastCalledWith({ data: {
    mlpn_preview_display_name: 'Nowy gracz', mlpn_preview_team_id: teamId,
    mlpn_preview_avatar_source: 'google', mlpn_preview_avatar_path: photoMember.user_metadata.mlpn_preview_avatar_path,
  } });
  expect(current.profile.displayName).toBe('Nowy gracz');
  expect(current.profile.avatarUrl).toBe('https://lh3.googleusercontent.com/test-photo');
  expect(current.user.user_metadata.full_name).toBe('Jan Testowy');
  expect(current.user.user_metadata.mlpn_team_id).toBe('old-site-preference');
  expect(deleteMemberAvatar).not.toHaveBeenCalled(); expect(uploadMemberAvatar).not.toHaveBeenCalled();
  expect(staff.hasAdminAccess).toBe(false);
});

test('a replaced custom avatar is removed only after its replacement has been saved', async () => {
  await signInPhotoMember();
  const image = { blob: new Blob(['small'], { type: 'image/webp' }), extension: 'webp' };
  const pending = deferred(); memberClient.auth.updateUser.mockReturnValue(pending.promise);
  let saving;
  await act(async () => { saving = current.saveProfile({ ...profileEdit, avatarSource: 'upload', avatarImage: image }); });
  expect(uploadMemberAvatar).toHaveBeenCalledWith(photoMember.id, image);
  expect(deleteMemberAvatar).not.toHaveBeenCalled();
  await act(async () => { pending.resolve({ data: { user: photoMember }, error: null }); await saving; });
  expect(deleteMemberAvatar).toHaveBeenCalledWith(photoMember.id, photoMember.user_metadata.mlpn_preview_avatar_path);
});

test('a failed profile save removes only the new upload and keeps the previous profile', async () => {
  await signInPhotoMember();
  memberClient.auth.updateUser.mockResolvedValue({ data: null, error: new Error('offline') });
  let saved;
  await act(async () => { saved = await current.saveProfile({ ...profileEdit, avatarSource: 'upload', avatarImage: { blob: new Blob(['small']), extension: 'webp' } }); });
  expect(saved).toBe(false); expect(current.user).toEqual(photoMember);
  expect(deleteMemberAvatar).toHaveBeenCalledTimes(1);
  expect(deleteMemberAvatar).toHaveBeenCalledWith(photoMember.id, '00000000-0000-4000-8000-000000000101/avatar-00000000-0000-4000-8000-000000000103.webp');
  expect(current.saveError).toContain('Nie udało się zapisać profilu');
});

test('invalid names or an unavailable photo provider cannot submit profile changes', async () => {
  await signInPhotoMember();
  for (const edit of [{ displayName: 'x' }, { displayName: 'x'.repeat(61) }, { teamId: 'wrong' }, { avatarSource: 'facebook' }]) {
    await act(async () => expect(await current.saveProfile({ ...profileEdit, ...edit })).toBe(false));
  }
  expect(memberClient.auth.updateUser).not.toHaveBeenCalled(); expect(uploadMemberAvatar).not.toHaveBeenCalled();
});

test('a profile upload finishing after sign-out cannot submit metadata or restore the account', async () => {
  await signInPhotoMember();
  const pending = deferred(); uploadMemberAvatar.mockReturnValue(pending.promise);
  let saving;
  await act(async () => { saving = current.saveProfile({ ...profileEdit, avatarSource: 'upload', avatarImage: { blob: new Blob(['small']), extension: 'webp' } }); });
  await act(async () => authCallback('SIGNED_OUT', null));
  await act(async () => { pending.resolve({ path: '00000000-0000-4000-8000-000000000101/avatar-00000000-0000-4000-8000-000000000103.webp' }); await saving; });
  expect(memberClient.auth.updateUser).not.toHaveBeenCalled(); expect(current.user).toBeNull();
});

test('sign-out and upload completion in the same tick cannot submit profile metadata', async () => {
  await signInPhotoMember();
  const pending = deferred(); uploadMemberAvatar.mockReturnValue(pending.promise);
  let saving, saved;
  await act(async () => { saving = current.saveProfile({ ...profileEdit, avatarSource: 'upload', avatarImage: { blob: new Blob(['small']), extension: 'webp' } }); });
  await act(async () => {
    authCallback('SIGNED_OUT', null);
    pending.resolve({ path: '00000000-0000-4000-8000-000000000101/avatar-00000000-0000-4000-8000-000000000103.webp' });
    saved = await saving;
  });
  expect(saved).toBe(false);
  expect(memberClient.auth.updateUser).not.toHaveBeenCalled();
  expect(current.user).toBeNull();
});

test('a same-tick account change wins over the previous profile response', async () => {
  await signInPhotoMember();
  const pending = deferred(); memberClient.auth.updateUser.mockReturnValue(pending.promise);
  const otherMember = { ...photoMember, id: '00000000-0000-4000-8000-000000000104', user_metadata: { full_name: 'Drugi użytkownik' } };
  let saving, saved;
  await act(async () => { saving = current.saveProfile(profileEdit); });
  await act(async () => {
    authCallback('SIGNED_IN', { user: otherMember });
    pending.resolve({ data: { user: photoMember }, error: null });
    saved = await saving;
  });
  expect(saved).toBe(false);
  expect(current.user).toEqual(otherMember);
});

test('duplicate profile submissions share a save lock', async () => {
  await signInPhotoMember();
  const pending = deferred(); memberClient.auth.updateUser.mockReturnValue(pending.promise);
  let saving;
  await act(async () => { saving = current.saveProfile(profileEdit); expect(await current.saveProfile(profileEdit)).toBe(false); });
  expect(memberClient.auth.updateUser).toHaveBeenCalledTimes(1);
  await act(async () => { pending.resolve({ data: { user: photoMember } }); await saving; });
});
