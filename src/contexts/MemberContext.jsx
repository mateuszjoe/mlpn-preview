import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { withAppBasePath } from '../lib/appPaths';
import {
  memberClient, memberConfig, fetchMemberProviders, initialMemberSession,
  finishMemberCallback, storeMemberReturn, memberAuthMessage,
} from '../lib/memberAuth';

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
  const userRef = useRef(null);
  userRef.current = user;

  useEffect(() => {
    if (!memberClient) return undefined;
    let active = true, revision = 0;
    const callback = window.location.pathname === withAppBasePath('/auth/callback');
    const { data: { subscription } } = memberClient.auth.onAuthStateChange((_event, session) => {
      revision += 1;
      if (active) { setUser(session?.user || null); setLoading(false); setSaveError(''); }
    });
    const initialRevision = revision;
    initialMemberSession(memberClient).then(({ data, error }) => {
      if (error) throw error;
      if (active && revision === initialRevision) setUser(data?.session?.user || null);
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
    setAuthError('');
    try {
      const { error } = await memberClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setUser(null); setSaveError('');
    } catch { setAuthError('Nie udało się wylogować. Spróbuj ponownie.'); }
  };

  const saveTeam = async teamId => {
    if (!memberClient || !userRef.current || saving) return;
    if (teamId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamId)) {
      setSaveError('Wybierz drużynę z listy.'); return;
    }
    const userId = userRef.current.id;
    setSaving(true); setSaveError('');
    try {
      // A preference only; never used to grant staff permissions or manage a team.
      const { data, error } = await memberClient.auth.updateUser({ data: { mlpn_preview_team_id: teamId } });
      if (error) throw error;
      if (userRef.current?.id === userId) setUser(data.user);
    } catch {
      if (userRef.current?.id === userId) setSaveError('Nie udało się zapisać drużyny. Spróbuj ponownie.');
    } finally { setSaving(false); }
  };

  return <MemberContext.Provider value={{
    user, loading, configured: Boolean(memberClient), providers, providersLoading, authError,
    clearAuthError: () => setAuthError(''), pendingProvider, signIn, signOut,
    teamId: user?.user_metadata?.mlpn_preview_team_id || null, saveTeam, saving, saveError,
  }}>{children}</MemberContext.Provider>;
}

export const useMember = () => useContext(MemberContext);
