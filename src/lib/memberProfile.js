import { MEMBER_AVATAR_BUCKET, memberConfig } from './memberAuth';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_FILE = /^avatar-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/i;
const PROVIDERS = [{ provider: 'google', label: 'Google' }, { provider: 'facebook', label: 'Facebook' }];

export function isMemberAvatarPath(path, userId) {
  if (typeof path !== 'string' || typeof userId !== 'string' || !UUID.test(userId)) return false;
  const parts = path.split('/');
  return parts.length === 2 && parts[0] === userId && AVATAR_FILE.test(parts[1]);
}

export function safeMemberAvatarUrl(value) {
  try {
    if (typeof value !== 'string' || value.length > 4096) return null;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function memberUploadedAvatarUrl(path, userId, config = memberConfig) {
  if (!config?.url || !isMemberAvatarPath(path, userId)) return null;
  try {
    const origin = new URL(config.url);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) return null;
    return `${origin.origin}/storage/v1/object/public/${MEMBER_AVATAR_BUCKET}/${path}`;
  } catch { return null; }
}

export function normalizeMemberDisplayName(value) {
  return typeof value === 'string' ? Array.from(value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 60).join('') : '';
}

export function getMemberProfile(user) {
  const metadata = user?.user_metadata || {};
  const loginProvider = user?.app_metadata?.provider;
  const providerAvatars = PROVIDERS.flatMap(({ provider, label }) => {
    const identity = user?.identities?.find(item => item.provider === provider && (
      safeMemberAvatarUrl(item.identity_data?.avatar_url) || safeMemberAvatarUrl(item.identity_data?.picture)));
    const url = safeMemberAvatarUrl(identity?.identity_data?.avatar_url) || safeMemberAvatarUrl(identity?.identity_data?.picture)
      || (loginProvider === provider ? safeMemberAvatarUrl(metadata.avatar_url) || safeMemberAvatarUrl(metadata.picture) : null);
    return url ? [{ provider, label, url }] : [];
  });
  const uploadedAvatarPath = isMemberAvatarPath(metadata.mlpn_preview_avatar_path, user?.id) ? metadata.mlpn_preview_avatar_path : null;
  const uploadedAvatarUrl = memberUploadedAvatarUrl(uploadedAvatarPath, user?.id);
  const requestedSource = metadata.mlpn_preview_avatar_source;
  const defaultSource = providerAvatars.some(item => item.provider === loginProvider) ? loginProvider : 'initials';
  let avatarSource = ['google', 'facebook', 'upload', 'initials'].includes(requestedSource) ? requestedSource : defaultSource;
  const avatarUrl = avatarSource === 'upload' ? uploadedAvatarUrl : providerAvatars.find(item => item.provider === avatarSource)?.url || null;
  if (!avatarUrl) avatarSource = 'initials';
  return {
    displayName: normalizeMemberDisplayName(metadata.mlpn_preview_display_name) || normalizeMemberDisplayName(metadata.full_name)
      || normalizeMemberDisplayName(metadata.name) || 'Użytkownik MLPN',
    avatarUrl, avatarSource, uploadedAvatarPath, uploadedAvatarUrl, providerAvatars,
    teamId: typeof metadata.mlpn_preview_team_id === 'string' && UUID.test(metadata.mlpn_preview_team_id) ? metadata.mlpn_preview_team_id : null,
  };
}
