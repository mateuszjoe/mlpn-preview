import React, { useEffect, useId, useRef, useState } from 'react';
import { Facebook, LogOut, Upload, UserRound } from 'lucide-react';
import { useMember } from '../contexts/MemberContext';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';
import { prepareMemberAvatar } from '../lib/memberAvatar';
import MatchDetailsDialog from './MatchDetailsDialog';
import './MemberAccount.css';

function GoogleMark() {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.06a10 10 0 0 0 0 9.02l3.35-2.59Z"/><path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.64 9.64 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.35 2.59C7.2 7.72 9.4 5.96 12 5.96Z"/></svg>;
}

const leagues = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };
const accountName = member => member.profile?.displayName || member.user?.user_metadata?.full_name || member.user?.user_metadata?.name || 'Użytkownik MLPN';

function Avatar({ src, name, className = '' }) {
  const [failedSource, setFailedSource] = useState(null);
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  const initials = words.length ? `${words[0][0]}${words.length > 1 ? words[words.length - 1][0] : ''}`.toLocaleUpperCase('pl') : '';
  return <span className={`mlpn-member-avatar ${className}`} aria-hidden="true">
    {src && src !== failedSource ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailedSource(src)} />
      : initials ? <span>{initials}</span> : <UserRound size={19} />}
  </span>;
}

function AccountProfileForm({ member, activeSeason }) {
  const prefix = useId();
  const initialProfile = useRef(member.profile || {});
  const profile = initialProfile.current;
  const [displayName, setDisplayName] = useState(() => String(accountName(member)).slice(0, 60));
  const [teamId, setTeamId] = useState(() => profile.teamId || member.teamId || '');
  const [avatarSource, setAvatarSource] = useState(() => profile.avatarSource || 'initials');
  const [avatarImage, setAvatarImage] = useState(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [directory, setDirectory] = useState(null);
  const [directoryError, setDirectoryError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileRequest = useRef(0);
  const saving = member.saving || submitting;
  const providers = profile.providerAvatars || [];
  const uploadedUrl = imageUrl || profile.uploadedAvatarUrl || (profile.avatarSource === 'upload' ? profile.avatarUrl : '');
  const avatarUrl = avatarSource === 'upload' ? uploadedUrl : providers.find(provider => provider.provider === avatarSource)?.url;
  const teams = Number(directory?.season) === Number(activeSeason) ? directory.teams : null;
  const selectedTeamValid = Boolean(teams) && (!teamId || teams.some(team => String(team.id) === String(teamId)));
  const validName = displayName.trim().length >= 2 && displayName.trim().length <= 60;
  const validAvatar = avatarSource === 'initials' || (avatarSource === 'upload' ? Boolean(uploadedUrl) : providers.some(provider => provider.provider === avatarSource));

  useEffect(() => {
    let cancelled = false;
    setDirectory(null); setDirectoryError('');
    if (!activeSeason) return undefined;
    fetchActiveSeasonDirectory(activeSeason).then(value => { if (!cancelled) setDirectory(value); })
      .catch(() => { if (!cancelled) setDirectoryError('Nie udało się pobrać drużyn.'); });
    return () => { cancelled = true; };
  }, [activeSeason, retry]);
  useEffect(() => () => { fileRequest.current += 1; }, []);
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  const chooseFile = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = ++fileRequest.current;
    setPreparing(true); setImageError(''); setSaved(false);
    try {
      const result = await prepareMemberAvatar(file);
      if (request !== fileRequest.current) return;
      const preview = URL.createObjectURL(result.blob);
      setAvatarImage(result); setImageUrl(preview); setAvatarSource('upload');
    } catch (error) {
      if (request === fileRequest.current) setImageError(error?.message || 'Nie udało się wczytać zdjęcia. Wybierz inny plik.');
    } finally { if (request === fileRequest.current) setPreparing(false); }
  };
  const save = async event => {
    event.preventDefault();
    if (saving || preparing || !validName || !selectedTeamValid || !validAvatar) return;
    setSubmitting(true); setSaved(false);
    try {
      const success = await member.saveProfile({ displayName: displayName.trim(), teamId: teamId || null, avatarSource,
        avatarImage: avatarSource === 'upload' ? avatarImage : null });
      if (success) { setSaved(true); if (avatarSource === 'upload') setAvatarImage(null); }
    } finally { setSubmitting(false); }
  };

  return <form className="mlpn-member-profile" onSubmit={save}>
    {member.user.email && <p className="mlpn-member-account-email">{member.user.email}</p>}
    <fieldset className="mlpn-member-profile-photo" disabled={saving || preparing}>
      <legend>Zdjęcie profilowe</legend>
      <div className="mlpn-member-profile-photo-row">
        <Avatar src={avatarUrl} name={displayName} className="mlpn-member-avatar--large" />
        <div className="mlpn-member-profile-upload">
          <label htmlFor={`${prefix}-photo`} className="mlpn-member-profile-upload-button"><Upload size={16} aria-hidden="true" />{preparing ? 'Wczytywanie…' : 'Dodaj zdjęcie'}</label>
          <input id={`${prefix}-photo`} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={chooseFile} />
          <small>JPG, PNG lub WebP · do 10 MB</small>
        </div>
      </div>
      <div className="mlpn-member-avatar-options">
        {[...providers.map(provider => ({ value: provider.provider, label: provider.label || (provider.provider === 'facebook' ? 'Facebook' : 'Google') })),
          ...(uploadedUrl ? [{ value: 'upload', label: 'Własne zdjęcie' }] : []), { value: 'initials', label: 'Inicjały' }].map(option =>
          <label key={option.value} className={avatarSource === option.value ? 'is-selected' : ''}>
            <input type="radio" name={`${prefix}-avatar`} value={option.value} checked={avatarSource === option.value}
              onChange={() => { setAvatarSource(option.value); setSaved(false); }} />{option.label}
          </label>)}
      </div>
      {imageError && <p className="mlpn-member-error" role="alert">{imageError}</p>}
    </fieldset>
    <label className="mlpn-member-profile-field" htmlFor={`${prefix}-name`}>Nazwa użytkownika
      <input id={`${prefix}-name`} type="text" autoComplete="nickname" value={displayName} minLength={2} maxLength={60} required
        disabled={saving} onChange={event => { setDisplayName(event.target.value); setSaved(false); }} />
    </label>
    <div className="mlpn-member-profile-field">
      <label htmlFor={`${prefix}-team`}>Twoja drużyna</label>
      <select id={`${prefix}-team`} value={teamId} disabled={saving || !teams}
        onChange={event => { setTeamId(event.target.value); setSaved(false); }}>
        <option value="">Bez wybranej drużyny</option>
        {teamId && !teams?.some(team => String(team.id) === String(teamId)) && <option value={teamId} disabled>{teams ? 'Drużyna spoza aktualnego sezonu' : 'Obecnie wybrana drużyna'}</option>}
        {(teams || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'pl')).map(team =>
          <option key={team.id} value={team.id}>{team.name} · {leagues[team.league || team.leagueCode] || team.league || team.leagueCode || ''}</option>)}
      </select>
      {!teams && !directoryError && <p role="status">Ładowanie drużyn…</p>}
      {directoryError && <div className="mlpn-member-profile-load-error"><p className="mlpn-member-error" role="alert">{directoryError}</p>
        <button type="button" onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button></div>}
    </div>
    {member.saveError && <p className="mlpn-member-error" role="alert">{member.saveError}</p>}
    {saved && <p className="mlpn-member-profile-saved" role="status">Zapisano zmiany.</p>}
    <button type="submit" className="mlpn-member-profile-save" disabled={saving || preparing || !validName || !selectedTeamValid || !validAvatar}>
      {saving ? 'Zapisywanie…' : 'Zapisz zmiany'}
    </button>
  </form>;
}

export default function MemberAccount({ darkMode, open, onOpen, onClose, activeSeason }) {
  const member = useMember();
  const [signingOut, setSigningOut] = useState(false);
  const rawName = accountName(member);
  const name = typeof rawName === 'string' && rawName.trim() ? rawName.trim().slice(0, 120) : 'Użytkownik MLPN';
  useEffect(() => { if (member.authError) onOpen(); }, [member.authError, onOpen]);
  const close = () => { member.clearAuthError(); onClose(); };
  return <>
    <button type="button" className="mlpn-member-account-trigger" onClick={onOpen}
      aria-haspopup="dialog" aria-label={member.user ? 'Twoje konto' : 'Zaloguj się'}
      title={member.user ? `Twoje konto: ${name}` : 'Zaloguj się'}>
      {member.user ? <Avatar src={member.profile?.avatarUrl} name={name} /> : <UserRound size={19} aria-hidden="true" />}
      {member.user && <span className="mlpn-member-account-dot" />}
    </button>
    {open && <MatchDetailsDialog title={member.user ? 'Twoje konto' : 'Zaloguj się'} darkMode={darkMode}
      className="mlpn-member-dialog" closeLabel="Zamknij okno konta" onClose={close}>
      <div className="mlpn-member-account-content">
        {member.user ? <>
          <AccountProfileForm key={member.user.id} member={member} activeSeason={activeSeason} />
          <button type="button" className="mlpn-member-provider" disabled={signingOut || member.saving} onClick={async () => {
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
