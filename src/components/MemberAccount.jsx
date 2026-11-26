import React, { useEffect, useState } from 'react';
import { Facebook, LogOut, UserRound } from 'lucide-react';
import { useMember } from '../contexts/MemberContext';
import MatchDetailsDialog from './MatchDetailsDialog';
import './MemberAccount.css';

function GoogleMark() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.06a10 10 0 0 0 0 9.02l3.35-2.59Z"/><path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.64 9.64 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.35 2.59C7.2 7.72 9.4 5.96 12 5.96Z"/></svg>;
}

export default function MemberAccount({ darkMode, open, onOpen, onClose }) {
  const member = useMember();
  const [signingOut, setSigningOut] = useState(false);
  const rawName = member.user?.user_metadata?.full_name || member.user?.user_metadata?.name;
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim().slice(0, 120) : 'Użytkownik MLPN';
  useEffect(() => { if (member.authError) onOpen(); }, [member.authError, onOpen]);
  const close = () => { member.clearAuthError(); onClose(); };
  return <>
    <button type="button" className="mlpn-member-account-trigger" onClick={onOpen}
      aria-haspopup="dialog" aria-label={member.user ? 'Twoje konto' : 'Zaloguj się'}
      title={member.user ? `Twoje konto: ${name}` : 'Zaloguj się'}>
      <UserRound size={19} aria-hidden="true" />
      {member.user && <span className="mlpn-member-account-dot" />}
    </button>
    {open && <MatchDetailsDialog title={member.user ? 'Twoje konto' : 'Zaloguj się'} darkMode={darkMode}
      className="mlpn-member-dialog" closeLabel="Zamknij okno konta" onClose={close}>
      <div className="mlpn-member-account-content">
        {member.user ? <>
          <div className="mlpn-member-account-name">{name}</div>
          {member.user.email && <p className="mlpn-member-account-email">{member.user.email}</p>}
          <p>Swoją drużynę wybierzesz na pasku u góry strony.</p>
          <button type="button" className="mlpn-member-provider" disabled={signingOut} onClick={async () => {
            setSigningOut(true);
            try { await member.signOut(); } finally { setSigningOut(false); }
          }}><LogOut size={18} />{signingOut ? 'Wylogowywanie…' : 'Wyloguj się'}</button>
        </> : <>
          <p>Zaloguj się, aby zapisać swoją drużynę.</p>
          <button type="button" className="mlpn-member-provider" onClick={() => member.signIn('google')}
            disabled={member.loading || member.providersLoading || !member.providers?.google || Boolean(member.pendingProvider)}>
            <GoogleMark />{member.pendingProvider === 'google' ? 'Łączenie z Google…' : 'Kontynuuj z Google'}
          </button>
          <button type="button" className="mlpn-member-provider mlpn-member-provider--facebook" onClick={() => member.signIn('facebook')}
            disabled={member.loading || member.providersLoading || !member.providers?.facebook || Boolean(member.pendingProvider)}>
            <Facebook size={20} aria-hidden="true" />{member.pendingProvider === 'facebook' ? 'Łączenie z Facebookiem…' : 'Kontynuuj z Facebookiem'}
          </button>
          {member.providersLoading ? <p role="status">Sprawdzanie logowania…</p> : <>
            {!member.providers?.google && !member.providers?.facebook ? <p role="status">Logowanie Google i Facebook nie jest jeszcze uruchomione w podglądzie.</p>
              : !member.providers?.google ? <p>Logowanie Google nie jest jeszcze dostępne.</p>
                : !member.providers?.facebook ? <p>Logowanie Facebook nie jest jeszcze dostępne.</p> : null}
          </>}
        </>}
        {member.authError && <p className="mlpn-member-error" role="alert">{member.authError}</p>}
      </div>
    </MatchDetailsDialog>}
  </>;
}
