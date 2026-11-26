import React, { useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Mail, MessageCircle, Phone, Send, Shield, Users } from 'lucide-react';
import { CONTACT_LIMITS, createContactSubmissionId, getContactSubmissionError, normalizeContactFields, submitContactMessage, validateContactFields } from '../services/contactService';
import { IS_REVIEW_PREVIEW, PREVIEW_READ_ONLY_MESSAGE } from '../lib/readOnlyPreview';
import { withAppBasePath } from '../lib/appPaths';
import './TournamentRegistration.css';

const DEFAULT_CONTACT = {
  phone: '517611687',
  email: 'kontakt@mlpn.pl',
  facebookUrl: 'https://www.facebook.com/MLPN-w-Sulej%C3%B3wku-475269012595910/',
};
const EMPTY_FORM = { teamName: '', name: '', email: '', phone: '', message: '', website: '' };
const FIELD_LIMITS = { teamName: 120, name: CONTACT_LIMITS.name, email: CONTACT_LIMITS.email, phone: 32, message: 4000 };

function safeFacebookUrl(value) {
  const address = String(value || '').trim();
  try {
    const url = new URL(address);
    const host = url.hostname.toLowerCase();
    const allowedHost = host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'm.me' || host === 'messenger.com' || host.endsWith('.messenger.com');
    return url.protocol === 'https:' && !url.username && !url.password && allowedHost ? address : '';
  } catch { return ''; }
}

function submissionFields(tournament, fields) {
  return normalizeContactFields({
    name: fields.name,
    email: fields.email,
    subject: `Zgłoszenie drużyny: ${tournament.name}`.slice(0, CONTACT_LIMITS.subject),
    message: [
      `Turniej: ${tournament.name}`,
      `Identyfikator turnieju: ${tournament.slug}`,
      tournament.date ? `Data: ${tournament.date}` : '',
      `Drużyna: ${fields.teamName.trim()}`,
      fields.phone.trim() ? `Telefon kontaktowy: ${fields.phone.trim()}` : '',
      fields.message.trim() ? `Wiadomość:\n${fields.message.trim()}` : '',
    ].filter(Boolean).join('\n'),
    website: fields.website,
  });
}

function validate(tournament, fields) {
  const errors = validateContactFields(submissionFields(tournament, fields));
  if (fields.teamName.trim().length < 2 || fields.teamName.trim().length > FIELD_LIMITS.teamName) errors.teamName = 'Podaj nazwę drużyny (od 2 do 120 znaków).';
  if (fields.phone.trim() && (!/^[+\d\s().-]+$/.test(fields.phone.trim()) || fields.phone.replace(/\D/g, '').length < 7 || fields.phone.length > FIELD_LIMITS.phone)) errors.phone = 'Podaj poprawny numer telefonu lub pozostaw to pole puste.';
  if (fields.message.length > FIELD_LIMITS.message) errors.message = 'Wiadomość może mieć maksymalnie 4000 znaków.';
  return errors;
}

function RegistrationForm({ tournament }) {
  const id = useId();
  const formRef = useRef(null);
  const pending = useRef(false);
  const attempt = useRef(null);
  const [fields, setFields] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const sending = state === 'sending';
  const change = event => {
    const { name, value } = event.target;
    setFields(current => ({ ...current, [name]: value }));
    setErrors(current => ({ ...current, [name]: undefined }));
    setError('');
  };
  const submit = async event => {
    event.preventDefault();
    if (IS_REVIEW_PREVIEW) { setError(PREVIEW_READ_ONLY_MESSAGE); return; }
    if (pending.current || state === 'success' || tournament.registration?.open === false) return;
    const invalid = validate(tournament, fields);
    setErrors(invalid); setError('');
    if (Object.keys(invalid).length) {
      if (invalid.website) setError(invalid.website);
      const first = ['teamName', 'name', 'email', 'phone', 'message'].find(key => invalid[key]);
      formRef.current?.elements.namedItem(first)?.focus();
      return;
    }
    pending.current = true; setState('sending');
    try {
      const values = submissionFields(tournament, fields);
      const signature = JSON.stringify(values);
      if (attempt.current?.signature !== signature) attempt.current = { signature, id: createContactSubmissionId() };
      await submitContactMessage(values, attempt.current.id);
      setState('success');
    } catch (cause) {
      setState('error'); setError(getContactSubmissionError(cause));
    } finally { pending.current = false; }
  };
  const inputProps = (name, required = false) => ({
    id: `${id}-${name}`, name, value: fields[name], onChange: change, required,
    maxLength: FIELD_LIMITS[name],
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${id}-${name}-error` : undefined,
  });
  const fieldError = name => errors[name] && <span className="tr-field-error" id={`${id}-${name}-error`}>{errors[name]}</span>;
  if (state === 'success') return <div className="tr-success" role="status"><CheckCircle2 size={23} aria-hidden="true" /><div><strong>Zgłoszenie wysłane</strong><p>Organizator skontaktuje się z Tobą, aby potwierdzić udział drużyny.</p></div></div>;
  return <form className="tr-form" ref={formRef} onSubmit={submit} noValidate aria-label="Zgłoszenie drużyny" aria-busy={sending}>
    {IS_REVIEW_PREVIEW && <p className="tr-status">Podgląd formularza — zgłoszenia nie są wysyłane.</p>}
    <fieldset disabled={sending || IS_REVIEW_PREVIEW}>
      <legend>Zgłoś drużynę</legend>
      <div className="tr-fields">
        <label htmlFor={`${id}-teamName`}>Nazwa drużyny<input {...inputProps('teamName', true)} autoComplete="organization" />{fieldError('teamName')}</label>
        <label htmlFor={`${id}-name`}>Imię i nazwisko<input {...inputProps('name', true)} autoComplete="name" />{fieldError('name')}</label>
        <label htmlFor={`${id}-email`}>Adres e-mail<input {...inputProps('email', true)} type="email" autoComplete="email" />{fieldError('email')}</label>
        <label htmlFor={`${id}-phone`}>Telefon <small>(opcjonalnie)</small><input {...inputProps('phone')} type="tel" autoComplete="tel" />{fieldError('phone')}</label>
        <label className="tr-message" htmlFor={`${id}-message`}>Wiadomość <small>(opcjonalnie)</small><textarea {...inputProps('message')} rows={3} />{fieldError('message')}</label>
      </div>
      <div className="tr-honeypot" aria-hidden="true"><label htmlFor={`${id}-website`}>Strona internetowa — pozostaw puste</label><input id={`${id}-website`} name="website" value={fields.website} onChange={change} autoComplete="off" tabIndex={-1} /></div>
      <div className="tr-submit-row"><p>Udział drużyny wymaga potwierdzenia przez organizatora.</p><button type="submit" className="tr-submit"><Send size={16} aria-hidden="true" />{sending ? 'Wysyłanie…' : state === 'error' ? 'Wyślij ponownie' : 'Wyślij zgłoszenie'}</button></div>
    </fieldset>
    {sending && <p role="status" className="tr-status">Wysyłanie zgłoszenia…</p>}
    {error && <p role="alert" className="tr-error">{error}</p>}
    {Object.keys(errors).some(key => errors[key] && key !== 'website') && <p className="tr-sr-only" role="alert">Popraw zaznaczone pola formularza.</p>}
  </form>;
}

function RegistrationTeam({ team, teamHref, onOpenTeam }) {
  const [imageFailed, setImageFailed] = useState(false);
  const mark = <span className="tr-team-mark" aria-hidden="true">{team.logo && !imageFailed ? <img src={withAppBasePath(team.logo)} alt="" onError={() => setImageFailed(true)} /> : <Shield size={20} />}</span>;
  const contents = <>{mark}<span>{team.name}</span></>;
  if (!team.id || !teamHref) return <span className="tr-team-name">{contents}</span>;
  return <a className="tr-team-name" href={withAppBasePath(teamHref(team.id))} onClick={event => {
    if (!onOpenTeam || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onOpenTeam(team.id);
  }}>{contents}</a>;
}

export default function TournamentRegistration({ tournament, darkMode = false, teamHref, onOpenTeam }) {
  const id = useId();
  const [formOpen, setFormOpen] = useState(false);
  const settings = { ...DEFAULT_CONTACT, ...tournament.registration };
  const teams = Array.isArray(tournament.teams) ? tournament.teams : [];
  const phone = String(settings.phone || '').trim();
  const email = String(settings.email || '').trim();
  const facebookUrl = safeFacebookUrl(settings.facebookUrl);
  const maxTeams = Number.isInteger(Number(settings.maxTeams)) && Number(settings.maxTeams) > 0 ? Number(settings.maxTeams) : null;
  return <div className={`tournament-registration${darkMode ? ' is-dark' : ''}`}>
    <section className="tr-contact" aria-labelledby={`${id}-heading`}>
      <div className="tr-heading"><div><span className="tr-eyebrow">{settings.open === false ? 'Zapisy zamknięte' : 'Zgłoszenia'}</span><h2 id={`${id}-heading`}>{settings.open === false ? 'Kontakt z organizatorem' : 'Zgłoś swoją drużynę'}</h2></div><Users size={28} aria-hidden="true" /></div>
      <div className="tr-channels">
        {settings.open !== false && <button className="tr-channel is-primary" type="button" aria-expanded={formOpen} aria-controls={`${id}-form`} onClick={() => setFormOpen(value => !value)}><Send size={20} aria-hidden="true" /><span>Formularz zgłoszeniowy</span><ChevronDown size={16} className={formOpen ? 'is-expanded' : ''} aria-hidden="true" /></button>}
        {phone && <a className="tr-channel" href={`tel:${phone.replace(/[^+\d]/g, '')}`}><Phone size={20} aria-hidden="true" /><span><b>Zadzwoń</b><small>{phone}</small></span></a>}
        {facebookUrl && <a className="tr-channel" href={facebookUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} aria-hidden="true" /><span><b>Napisz na Facebooku</b><small>MLPN Sulejówek</small></span></a>}
        {email && <a className="tr-channel" href={`mailto:${email}?subject=${encodeURIComponent(`Zgłoszenie drużyny: ${tournament.name}`)}`}><Mail size={20} aria-hidden="true" /><span><b>Wyślij e-mail</b><small>{email}</small></span></a>}
      </div>
      {settings.open !== false && <div id={`${id}-form`} hidden={!formOpen}><RegistrationForm key={tournament.slug} tournament={tournament} /></div>}
    </section>
    <section className="tr-teams" aria-labelledby={`${id}-teams`}>
      <div className="tr-teams-heading"><h2 id={`${id}-teams`}>Zgłoszone drużyny</h2><span className="tr-team-count" aria-label={`Zgłoszone drużyny: ${teams.length}${maxTeams ? ` z ${maxTeams}` : ''}`}><b>{teams.length}</b>{maxTeams && <span> / {maxTeams}</span>}</span></div>
      {teams.length ? <ol className="tr-team-list">{teams.map((team, index) => <li key={team.id || `${team.name}-${index}`}><span className="tr-team-number">{index + 1}.</span><RegistrationTeam team={team} teamHref={teamHref} onOpenTeam={onOpenTeam} /></li>)}</ol> : <p className="tr-team-empty">Lista zgłoszonych drużyn jest jeszcze pusta.</p>}
    </section>
  </div>;
}
