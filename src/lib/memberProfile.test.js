import { getMemberProfile, isMemberAvatarPath, memberUploadedAvatarUrl, safeMemberAvatarUrl } from './memberProfile';

jest.mock('./memberAuth', () => ({ MEMBER_AVATAR_BUCKET: 'mlpn-preview-avatars', memberConfig: { url: 'https://members.supabase.co' } }));
const userId = 'c942df9f-efc3-4131-bc97-f73acd579d23';
const otherId = 'b19bb17c-b92d-447a-9dfb-00cbab1023b4';
const path = `${userId}/avatar-18b57b84-124d-4fc1-b396-82bf7291dd2c.webp`;
const google = 'https://lh3.googleusercontent.com/photo';
const facebook = 'https://graph.facebook.com/photo';
const user = { id: userId, app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Jan Kowalski', avatar_url: google },
  identities: [{ provider: 'facebook', identity_data: { picture: facebook } }] };

test('a logged-out profile is safe and never leaks an email as a display name', () => {
  expect(getMemberProfile(null)).toEqual({ displayName: 'Użytkownik MLPN', avatarUrl: null, avatarSource: 'initials',
    uploadedAvatarPath: null, uploadedAvatarUrl: null, providerAvatars: [], teamId: null });
  expect(getMemberProfile({ email: 'private@example.com' }).displayName).toBe('Użytkownik MLPN');
});

test('provider photos are attributed to their own identity with metadata fallback only for the login provider', () => {
  const profile = getMemberProfile(user);
  expect(profile.providerAvatars).toEqual([{ provider: 'google', label: 'Google', url: google }, { provider: 'facebook', label: 'Facebook', url: facebook }]);
  expect(profile.avatarSource).toBe('google'); expect(profile.avatarUrl).toBe(google);
  expect(getMemberProfile({ ...user, app_metadata: { provider: 'email' }, identities: [] }).providerAvatars).toEqual([]);
  expect(getMemberProfile({ ...user, identities: [{ provider: 'google', identity_data: { picture: `${google}-identity` } }] }).avatarUrl).toBe(`${google}-identity`);
});

test('custom choices select Facebook, initials or a verified upload without changing provider data', () => {
  const profile = metadata => getMemberProfile({ ...user, user_metadata: { ...user.user_metadata, ...metadata } });
  expect(profile({ mlpn_preview_avatar_source: 'facebook' }).avatarUrl).toBe(facebook);
  expect(profile({ mlpn_preview_avatar_source: 'initials' }).avatarUrl).toBeNull();
  const uploaded = profile({ mlpn_preview_avatar_source: 'upload', mlpn_preview_avatar_path: path });
  expect(uploaded.avatarUrl).toBe(`https://members.supabase.co/storage/v1/object/public/mlpn-preview-avatars/${path}`);
  expect(uploaded.uploadedAvatarUrl).toBe(uploaded.avatarUrl); expect(uploaded.avatarSource).toBe('upload');
  const retained = profile({ mlpn_preview_avatar_source: 'google', mlpn_preview_avatar_path: path });
  expect(retained.avatarUrl).toBe(google); expect(retained.uploadedAvatarPath).toBe(path);
});

test('missing chosen photos fall back to initials and unsafe URLs are never rendered', () => {
  for (const value of ['javascript:alert(1)', 'data:image/png;base64,abc', 'http://unsafe.test/photo', 'https://u:p@example.com/photo', '/photo.png', null]) {
    expect(safeMemberAvatarUrl(value)).toBeNull();
    expect(getMemberProfile({ ...user, identities: [], user_metadata: { avatar_url: value, mlpn_preview_avatar_source: 'google' } }).avatarSource).toBe('initials');
  }
  expect(getMemberProfile({ ...user, user_metadata: { mlpn_preview_avatar_source: 'upload', mlpn_preview_avatar_path: path.replace(userId, otherId) } }).avatarUrl).toBeNull();
});

test('upload paths cannot cross users, buckets or directories', () => {
  expect(isMemberAvatarPath(path, userId)).toBe(true);
  for (const value of [path.replace(userId, otherId), `../${path}`, `${userId}/../../photo.webp`, `${path}?x=1`, `${path}.svg`, `${userId}/photo.webp`, `https://evil.test/${path}`]) {
    expect(isMemberAvatarPath(value, userId)).toBe(false);
    expect(memberUploadedAvatarUrl(value, userId)).toBeNull();
  }
  expect(memberUploadedAvatarUrl(path, userId, null)).toBeNull();
  expect(memberUploadedAvatarUrl(path, userId, { url: 'http://insecure.test' })).toBeNull();
});

test('namespaced preferences take priority; names are bounded and invalid team IDs are discarded', () => {
  expect(getMemberProfile({ ...user, user_metadata: { ...user.user_metadata, mlpn_preview_display_name: '  Jan\n   MLPN  ', mlpn_preview_team_id: otherId } }))
    .toEqual(expect.objectContaining({ displayName: 'Jan MLPN', teamId: otherId }));
  expect(getMemberProfile({ user_metadata: { full_name: 'a'.repeat(100), mlpn_preview_team_id: '../bad' } })).toEqual(expect.objectContaining({ displayName: 'a'.repeat(60), teamId: null }));
});
