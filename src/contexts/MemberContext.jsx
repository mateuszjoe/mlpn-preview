import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { withAppBasePath } from '../lib/appPaths';
import {
  memberClient, memberConfig, fetchMemberProviders, initialMemberSession,
  finishMemberCallback, storeMemberReturn, memberAuthMessage,
} from '../lib/memberAuth';
import { getMemberProfile } from '../lib/memberProfile';
import { uploadMemberAvatar, deleteMemberAvatar } from '../lib/memberAvatar';

const MemberContext = createContext({ user: null, loading: false, configured: false });

export function MemberProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(memberClient));
  const [providers, setProviders] = useState({ google: false, facebook: false });
  const [providersLoading, setProvidersLoading] = useState(Boolean(memberClient));
  const [authError, setAuthError] = useState('');
  const [pendingProvider, setPendingProvider] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const userRef = useRef(null);

  useEffect(() => {
    if (!memberClient) return undefined;
    let active = true, revision = 0;
    const callback = window.location.pathname === withAppBasePath('/auth/callback');
    const { data: { subscription } } = memberClient.auth.onAuthStateChange((_event, session) => {
      revision += 1;
      if (active) {
        // Async saves must see session changes before React batches the next render.
        userRef.current = session?.user || null;
        setUser(userRef.current); setLoading(false); setSaveError('');
      }
    });
    const initialRevision = revision;
    initialMemberSession(memberClient).then(({ data, error }) => {
      if (error) throw error;
      if (active && revision === initialRevision) {
        userRef.current = data?.session?.user || null;
        setUser(userRef.current);
      }
    }).catch(error => { if (active) setAuthError(memberAuthMessage(error)); })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        if (callback) finishMemberCallback();
      });
    fetchMemberProviders().then(value => { if (active) setProviders(value); })
      .catch(() => { if (active) setAuthError('Nie udało się połączyć z logowaniem. Odśwież stronę i spróbuj ponownie.'); })
      .finally(() => { if (active) setProvidersLoading(false); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const signIn = async provider => {
    if (!memberClient || !['google', 'facebook'].includes(provider) || !providers[provider]) {
      setAuthError('Ta metoda logowania nie jest jeszcze dostępna.'); return;
    }
    setAuthError(''); setPendingProvider(provider);
    try {
      storeMemberReturn();
      const { data, error } = await memberClient.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}${withAppBasePath('/auth/callback')}`,
          skipBrowserRedirect: true,
          ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : { scopes: 'email' }),
        },
      });
      if (error) throw error;
      const url = new URL(data.url);
      if (url.origin !== memberConfig.url || url.pathname !== '/auth/v1/authorize') throw new Error('Nieprawidłowy adres logowania.');
      window.location.assign(url.href);
    } catch (error) { setAuthError(memberAuthMessage(error)); setPendingProvider(''); }
  };

  const signOut = async () => {
    if (!memberClient) return;
    const userId = userRef.current?.id;
    setAuthError('');
    try {
      const { error } = await memberClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
      if (!userRef.current || userRef.current.id === userId) {
        userRef.current = null;
        setUser(null); setSaveError('');
      }
    } catch { setAuthError('Nie udało się wylogować. Spróbuj ponownie.'); }
  };

  const saveTeam = async teamId => {
    if (!memberClient || !userRef.current || savingRef.current) return false;
    if (teamId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamId)) {
      setSaveError('Wybierz drużynę z listy.'); return false;
    }
    const userId = userRef.current.id;
    savingRef.current = true; setSaving(true); setSaveError('');
    try {
      // A preference only; never used to grant staff permissions or manage a team.
      const { data, error } = await memberClient.auth.updateUser({ data: { mlpn_preview_team_id: teamId } });
      if (error) throw error;
      if (userRef.current?.id === userId) {
        userRef.current = data.user;
        setUser(data.user);
      }
      return userRef.current?.id === userId;
    } catch {
      if (userRef.current?.id === userId) setSaveError('Nie udało się zapisać drużyny. Spróbuj ponownie.');
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  };

  const saveProfile = async ({ displayName, teamId, avatarSource, avatarImage } = {}) => {
    const currentUser = userRef.current;
    if (!memberClient || !currentUser || savingRef.current) return false;
    const name = typeof displayName === 'string' ? displayName.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2 || name.length > 60 || /[\u0000-\u001f\u007f]/.test(name)) {
      setSaveError('Nazwa użytkownika musi mieć od 2 do 60 znaków.'); return false;
    }
    if (teamId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamId)) {
      setSaveError('Wybierz drużynę z listy.'); return false;
    }
    const previous = getMemberProfile(currentUser);
    if (!['initials', 'upload', ...previous.providerAvatars.map(item => item.provider)].includes(avatarSource)
      || (avatarSource === 'upload' && !avatarImage && !previous.uploadedAvatarPath)
      || (avatarImage && avatarSource !== 'upload')) {
      setSaveError('Wybierz zdjęcie profilowe.'); return false;
    }
    const userId = currentUser.id;
    let uploadedPath = null;
    savingRef.current = true; setSaving(true); setSaveError('');
    try {
      if (avatarImage) ({ path: uploadedPath } = await uploadMemberAvatar(userId, avatarImage));
      if (userRef.current?.id !== userId) throw new Error('session-changed');
      // Separate preview preferences: provider identity and staff permissions stay intact.
      const { data, error } = await memberClient.auth.updateUser({ data: {
        mlpn_preview_display_name: name,
        mlpn_preview_team_id: teamId,
        mlpn_preview_avatar_source: avatarSource,
        mlpn_preview_avatar_path: uploadedPath || previous.uploadedAvatarPath || null,
      } });
      if (error) throw error;
      if (userRef.current?.id !== userId) return false;
      userRef.current = data.user;
      setUser(data.user);
      if (uploadedPath && previous.uploadedAvatarPath && previous.uploadedAvatarPath !== uploadedPath) {
        // A failed cleanup must not undo the newly saved profile.
        await deleteMemberAvatar(userId, previous.uploadedAvatarPath).catch(() => {});
      }
      return true;
    } catch {
      if (uploadedPath) await deleteMemberAvatar(userId, uploadedPath).catch(() => {});
      if (userRef.current?.id === userId) setSaveError('Nie udało się zapisać profilu. Spróbuj ponownie.');
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  };

  return <MemberContext.Provider value={{
    user, loading, configured: Boolean(memberClient), providers, providersLoading, authError,
    clearAuthError: () => setAuthError(''), pendingProvider, signIn, signOut,
    profile: getMemberProfile(user),
    teamId: user?.user_metadata?.mlpn_preview_team_id || null, saveTeam, saveProfile, saving, saveError,
  }}>{children}</MemberContext.Provider>;
}

export const useMember = () => useContext(MemberContext);
