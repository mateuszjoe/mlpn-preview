import React, { useEffect, useId, useMemo, useState } from 'react';
import { Check, Search, Star, X } from 'lucide-react';
import { getTyperRoundErrors, isReviewTyperPreview } from './typerSchedule';
import './TyperOrganizer.css';

const copyRound = round => ({ ...round, matchIds: [...(round.matchIds || [])] });
const emptyRound = (season, rounds) => ({ season, number: Math.max(0, ...rounds.map(round => Number(round.number) || 0)) + 1,
  stage: 'spring', matchIds: [], hitMatchId: '', published: false });
const matchName = match => `${match?.home?.name || 'Gospodarze'} — ${match?.away?.name || 'Goście'}`;
const configurationSignature = round => JSON.stringify([Number(round.season), round.stage, [...round.matchIds].sort(), round.hitMatchId]);
const configurationChanged = (saved, draft) => {
  const previous = saved?.lastPublishedSignature || (saved?.published ? configurationSignature(saved) : '');
  return previous && previous !== configurationSignature(draft);
};

export default function TyperOrganizer({ season, pool = [], schedule = { rounds: [] }, onSave, onClose, storageError }) {
  const id = useId();
  const rounds = useMemo(() => (schedule.rounds || []).filter(round => Number(round.season) === Number(season))
    .slice().sort((a, b) => a.number - b.number), [schedule, season]);
  const [draft, setDraft] = useState(() => emptyRound(season, rounds));
  const [query, setQuery] = useState('');
  const [league, setLeague] = useState('all');
  const [date, setDate] = useState('');
  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [saving, setSaving] = useState(false);
  const [baseSignature, setBaseSignature] = useState('');
  const saved = rounds.find(round => round.id === draft.id);
  const byId = useMemo(() => new Map(pool.map(match => [match.id, match])), [pool]);
  const leagues = [...new Map(pool.map(match => [match.leagueId, match.leagueName || match.leagueId])).entries()];
  const visiblePool = pool.filter(match => (league === 'all' || match.leagueId === league) && (!date || match.date === date)
    && matchName(match).toLocaleLowerCase('pl').includes(query.trim().toLocaleLowerCase('pl')));

  useEffect(() => {
    setDraft(emptyRound(season, rounds)); setErrors([]); setNotice(''); setConfirmPublish(false);
    setBaseSignature('');
    setQuery(''); setDate(''); setLeague('all');
    // A saved configuration change must not wipe the currently edited draft.
  }, [season]);

  const update = patch => { setDraft(previous => ({ ...previous, ...patch })); setErrors([]); setNotice(''); setConfirmPublish(false); };
  const selectRound = value => {
    const next = rounds.find(round => round.id === value);
    setDraft(next ? copyRound(next) : emptyRound(season, rounds));
    setBaseSignature(next ? JSON.stringify(next) : '');
    setErrors([]); setNotice(''); setConfirmPublish(false);
  };
  const toggleMatch = matchId => {
    const selected = draft.matchIds.includes(matchId);
    if (!selected && draft.matchIds.length >= 5) { setErrors(['Wybierz dokładnie 5 spotkań. Najpierw usuń jedno z zaznaczonych.']); return; }
    update({ matchIds: selected ? draft.matchIds.filter(value => value !== matchId) : [...draft.matchIds, matchId],
      hitMatchId: selected && draft.hitMatchId === matchId ? '' : draft.hitMatchId });
  };
  const save = async (publish, confirmed = false) => {
    if (saving) return;
    if (saved && baseSignature && JSON.stringify(saved) !== baseSignature) {
      setErrors(['Zestaw został zmieniony w innej przeglądarce. Wybierz go ponownie, żeby wczytać aktualną wersję.']);
      setNotice(''); setConfirmPublish(false); return;
    }
    const next = { ...draft, season: Number(season), number: Number(draft.number) };
    const validation = getTyperRoundErrors(next, pool, { publish });
    if (validation.length) { setErrors(validation); setNotice(''); return; }
    if (publish && configurationChanged(saved, next) && !confirmed) { setConfirmPublish(true); return; }
    setSaving(true);
    try {
      const result = await onSave(next, pool, { publish });
      if (result) { setDraft(copyRound(result)); setBaseSignature(JSON.stringify(result)); }
      setErrors([]); setConfirmPublish(false);
      setNotice(publish ? isReviewTyperPreview() ? 'Kolejka jest dostępna w typerze w tej przeglądarce.' : 'Kolejka jest dostępna w lokalnym typerze.' : saved?.published ? 'Kolejka została wycofana z podglądu.' : 'Szkic zapisany.');
    } catch (error) {
      setErrors([error?.message || 'Nie udało się zapisać kolejki.']); setNotice('');
    } finally { setSaving(false); }
  };

  return <section className="mlpn-typer-organizer" aria-labelledby={`${id}-title`}>
      <header className="mto-heading"><div><h2 id={`${id}-title`}>Organizator typera</h2><p>{isReviewTyperPreview() ? 'Zmiany zapisują się tylko w tej przeglądarce.' : 'Podgląd lokalny — wspólny zestaw w przeglądarkach.'}</p></div>
      {onClose && <button type="button" className="mto-button" disabled={saving} onClick={onClose}><X size={16} aria-hidden="true" />Wróć do typera</button>}</header>
    <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <div className="mto-setup">
      <label htmlFor={`${id}-configuration`}>Zestaw<select id={`${id}-configuration`} value={draft.id || ''} onChange={event => selectRound(event.target.value)}>
        <option value="">Nowa kolejka</option>{rounds.map(round => <option key={round.id} value={round.id}>Kolejka {round.number} · {round.published ? 'Udostępniona' : 'Szkic'}</option>)}
      </select></label>
      <label htmlFor={`${id}-number`}>Numer kolejki typera<input id={`${id}-number`} type="number" min="1" step="1" value={draft.number} onChange={event => update({ number: event.target.value })} /></label>
      <label htmlFor={`${id}-stage`}>Runda<select id={`${id}-stage`} value={draft.stage} onChange={event => update({ stage: event.target.value })}><option value="spring">Wiosenna</option><option value="autumn">Jesienna</option></select></label>
      <div className="mto-season"><span>Sezon</span><strong>{season}</strong></div>
    </div>
    <section className="mto-selected" aria-labelledby={`${id}-selected`}>
      <div className="mto-section-heading"><h3 id={`${id}-selected`}>Wybrane spotkania</h3><strong>{draft.matchIds.length}/5</strong></div>
      <p className="mto-hint">Zaznacz jeden hit kolejki.</p>
      {!draft.matchIds.length && <p className="mto-empty">Wybierz 5 spotkań z listy poniżej.</p>}
      <div className="mto-selected-list">{draft.matchIds.map((matchId, index) => {
        const match = byId.get(matchId);
        return <div key={matchId} className={`mto-selected-row${draft.hitMatchId === matchId ? ' is-hit' : ''}`}>
          <span className="mto-number">{index + 1}</span><div className="mto-selected-team"><strong>{match ? matchName(match) : 'Mecz niedostępny'}</strong>
            {match && <span>{match.leagueName} · {match.date || 'Termin nieustalony'} {match.time || ''}</span>}</div>
          <label className="mto-hit"><input type="radio" name={`${id}-hit`} checked={draft.hitMatchId === matchId} onChange={() => update({ hitMatchId: matchId })} aria-label={`Hit kolejki: ${match ? matchName(match) : matchId}`} /><Star size={16} fill={draft.hitMatchId === matchId ? 'currentColor' : 'none'} aria-hidden="true" /><span>Hit</span></label>
          <button type="button" className="mto-remove" aria-label={`Usuń: ${match ? matchName(match) : matchId}`} onClick={() => toggleMatch(matchId)}><X size={17} aria-hidden="true" /></button>
        </div>;
      })}</div>
    </section>
    <div className="mto-actions">
      <button type="button" className="mto-button" onClick={() => save(false)}>{saved?.published ? 'Wycofaj z podglądu' : 'Zapisz szkic'}</button>
      <button type="button" className="mto-button is-primary" onClick={() => save(true)}><Check size={17} aria-hidden="true" />Udostępnij w podglądzie</button>
    </div>
    {confirmPublish && <div className="mto-confirm" role="group" aria-label="Potwierdzenie zmiany zestawu"><p>Zmiana zestawu rozpocznie nową próbę tej kolejki w typerze. Poprzednie typy nie będą liczone do nowej wersji.</p>
      <button type="button" className="mto-button is-primary" onClick={() => save(true, true)}>Zmień i udostępnij</button><button type="button" className="mto-button" onClick={() => setConfirmPublish(false)}>Anuluj</button></div>}
    {errors.length > 0 && <div className="mto-error" role="alert"><ul>{errors.map((error, index) => <li key={index}>{error}</li>)}</ul></div>}
    {storageError && <p className="mto-error" role="alert">{isReviewTyperPreview() ? 'Nie udało się zapisać zestawu w tej przeglądarce.' : 'Nie udało się zapisać wspólnego zestawu. Spróbuj ponownie.'}</p>}
    {saving && <p className="mto-notice" role="status">Zapisywanie zestawu…</p>}
    {notice && <p className="mto-notice" role="status">{notice}</p>}
    <section aria-labelledby={`${id}-pool`}>
      <div className="mto-section-heading"><h3 id={`${id}-pool`}>Wybierz spotkania</h3></div>
      <div className="mto-filters">
        <label htmlFor={`${id}-search`}><span><Search size={14} aria-hidden="true" />Drużyna</span><input id={`${id}-search`} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Szukaj drużyny" /></label>
        <label htmlFor={`${id}-league`}>Liga<select id={`${id}-league`} value={league} onChange={event => setLeague(event.target.value)}><option value="all">Wszystkie ligi</option>{leagues.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label htmlFor={`${id}-date`}>Data<input id={`${id}-date`} type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      </div>
      <p className="mto-hint">{visiblePool.length} spotkań</p>
      {!visiblePool.length && <p className="mto-empty">Brak spotkań dla wybranych filtrów.</p>}
      <div className="mto-pool">{visiblePool.map(match => {
        const checked = draft.matchIds.includes(match.id);
        return <label key={match.id} className={`mto-match${checked ? ' is-selected' : ''}`}>
          <input type="checkbox" checked={checked} disabled={!checked && draft.matchIds.length >= 5} onChange={() => toggleMatch(match.id)} aria-label={`Wybierz: ${matchName(match)}`} />
          <div><span className="mto-match-meta">{match.leagueName} · kolejka {match.leagueRound} · {match.date || 'Termin nieustalony'} {match.time || ''}</span><strong>{matchName(match)}</strong></div>
        </label>;
      })}</div>
    </section>
    </fieldset>
  </section>;
}
