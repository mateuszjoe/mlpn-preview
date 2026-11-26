import { withAppBasePath } from '../../lib/appPaths';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crown, Search, Shield, Shirt, Trophy, UserPlus, ArrowRightLeft, ArrowUpDown, ArrowUp, ArrowDown, LockKeyhole, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  FANTASY_BUDGET, FANTASY_FORMATIONS, FANTASY_TRANSFER_LIMIT, assignFantasyPlayer, chooseFantasyRound,
  compareFantasyPlayers, confirmFantasySquad, fantasyCurrentEntry, fantasyFormation, fantasyPlayerPoints,
  fantasyRoundPlayers, fantasySelectedIds, fantasySquadCost, fantasyStorageKey, normalizeFantasyState, readFantasyState,
  updateFantasyEntry, validateFantasySquad, writeFantasyState,
} from './fantasyEngine';
import './FantasyGame.css';

const shortName = name => {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : parts[0];
};
const LEAGUES = [['1st', 'I Liga'], ['2nd', 'II Liga'], ['3rd', 'III Liga']];
const SORT_COLUMNS = [['surname', 'Nazwisko'], ['team', 'Drużyna'], ['value', 'Wartość']];
const normalizeSearch = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').toLocaleLowerCase('pl');
const amount = number => Number(number).toLocaleString('pl', { maximumFractionDigits: 1 });
function ClubLogo({ player }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player?.logo]);
  return player?.logo && !failed ? <img src={withAppBasePath(player.logo)} alt="" loading="lazy" onError={() => setFailed(true)} /> : <Shield aria-hidden="true" />;
}
function Valuation({ player }) {
  if (!player.valuation) return null;
  const { details, summary, partial, historyYears } = player.valuation;
  return <details className="mlpn-fantasy-valuation"><summary>Skąd ta wartość?</summary>
    {summary && <p>{summary}</p>}
    {Array.isArray(details) && <dl>{details.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{amount(item.value)} mln{item.detail && <small>{item.detail}</small>}</dd></div>)}</dl>}
    {historyYears?.length > 0 && <p>Historia: {historyYears.join(', ')}</p>}
    {partial && <p>Historia tego zawodnika jest częściowa.</p>}
  </details>;
}
export default function FantasyGame({ players = [], rounds = [] }) {
  const [initial] = useState(() => readFantasyState(players, rounds));
  const [savedState, setSavedState] = useState(initial.state);
  const [storageWarning, setStorageWarning] = useState(initial.warning);
  const [notice, setNotice] = useState('');
  const [activeSlot, setActiveSlot] = useState(null);
  const [query, setQuery] = useState('');
  const [league, setLeague] = useState('');
  const [sortBy, setSortBy] = useState('surname-asc');
  const [limit, setLimit] = useState(36);
  const [showResults, setShowResults] = useState(false);
  const marketRef = useRef(null);
  const playerListRef = useRef(null);
  const signature = useRef('');
  const state = useMemo(() => normalizeFantasyState(savedState, players, rounds), [savedState, players, rounds]);
  const entry = fantasyCurrentEntry(state);
  const round = rounds.find(item => String(item.id) === state.roundId);
  const catalog = useMemo(() => fantasyRoundPlayers(players, round), [players, round]);
  const byId = useMemo(() => new Map(catalog.map(player => [String(player.id), player])), [catalog]);
  const formation = fantasyFormation(entry.formationId) || FANTASY_FORMATIONS[0];
  const slots = formation?.rows.flat() || [];
  const selectedIds = fantasySelectedIds(entry);
  const spent = fantasySquadCost(selectedIds, catalog);
  const validation = validateFantasySquad(entry, catalog);
  const results = selectedIds.map(id => ({ player: byId.get(id), score: fantasyPlayerPoints(round?.stats?.[id], entry.captainId === id) })).filter(item => item.player);
  const total = results.reduce((sum, item) => sum + item.score.total, 0);
  const available = catalog.filter(player => (!league || player.leagueId === league) && normalizeSearch(`${player.name} ${player.teamName}`).includes(normalizeSearch(query).trim()))
    .sort((a, b) => {
      const leagueOrder = LEAGUES.findIndex(item => item[0] === a.leagueId) - LEAGUES.findIndex(item => item[0] === b.leagueId);
      const comparison = sortBy.startsWith('value-') ? a.cost - b.cost
        : sortBy.startsWith('team-') ? a.teamName.localeCompare(b.teamName, 'pl') : compareFantasyPlayers(a, b);
      return leagueOrder || comparison * (sortBy.endsWith('-desc') ? -1 : 1)
        || compareFantasyPlayers(a, b) || String(a.id).localeCompare(String(b.id));
    });
  const visible = available.slice(0, limit);
  const complete = round?.dataComplete !== false;
  const changeSort = column => {
    setSortBy(current => `${column}-${current.startsWith(`${column}-`) ? current.endsWith('-asc') ? 'desc' : 'asc' : column === 'value' ? 'desc' : 'asc'}`);
    setLimit(36);
    if (playerListRef.current) playerListRef.current.scrollTop = 0;
  };
  useEffect(() => {
    if (!players.length || !rounds.length) return;
    const nextSignature = JSON.stringify(state);
    if (signature.current === nextSignature) return;
    signature.current = nextSignature;
    setStorageWarning(writeFantasyState(state));
  }, [state, players.length, rounds.length]);
  useEffect(() => {
    const sync = event => {
      if (event.key !== fantasyStorageKey(state.season) || !event.newValue) return;
      try { setSavedState(normalizeFantasyState(JSON.parse(event.newValue), players, rounds)); }
      catch { setStorageWarning('Nie udało się odczytać składu zapisanego w innej karcie.'); }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [players, rounds, state.season]);
  const latestState = () => {
    try {
      const raw = window.localStorage.getItem(fantasyStorageKey(state.season));
      return raw ? chooseFantasyRound(normalizeFantasyState(JSON.parse(raw), players, rounds), state.roundId, rounds) : state;
    } catch { return state; }
  };
  const update = next => { setSavedState(next); setStorageWarning(writeFantasyState(next)); setNotice(''); };
  const changeFormation = direction => {
    const current = latestState();
    const currentEntry = fantasyCurrentEntry(current);
    if (currentEntry.finalized) return;
    const currentFormation = fantasyFormation(currentEntry.formationId) || FANTASY_FORMATIONS[0];
    const index = FANTASY_FORMATIONS.findIndex(item => item.id === currentFormation.id);
    const next = FANTASY_FORMATIONS[(index + direction + FANTASY_FORMATIONS.length) % FANTASY_FORMATIONS.length];
    update(updateFantasyEntry(current, { formationId: next.id }));
    setActiveSlot(null); setShowResults(false);
  };
  const choosePosition = index => {
    const current = latestState();
    if (fantasyCurrentEntry(current).finalized) return;
    if (!fantasyCurrentEntry(current).formationId) update(updateFantasyEntry(current, { formationId: formation.id }));
    setActiveSlot(index); setShowResults(false); setNotice('');
    if (window.matchMedia?.('(max-width: 900px)').matches) requestAnimationFrame(() => marketRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }));
  };
  const assign = player => {
    const current = latestState();
    const result = assignFantasyPlayer(current, activeSlot, player, catalog);
    if (result.error) { setSavedState(current); setNotice(result.error); return; }
    update(result.state);
    const nextEntry = fantasyCurrentEntry(result.state);
    if (!nextEntry.confirmed) {
      const nextEmpty = nextEntry.slots.findIndex((id, index) => !id && index > activeSlot);
      const firstEmpty = nextEntry.slots.findIndex(id => !id);
      setActiveSlot(nextEmpty >= 0 ? nextEmpty : firstEmpty >= 0 ? firstEmpty : activeSlot);
    }
  };
  const confirm = () => {
    const result = confirmFantasySquad(latestState(), catalog);
    if (result.error) { setNotice(result.error); return; }
    update(result.state); setNotice('Skład zatwierdzony. W tej kolejce możesz wykonać jeszcze 2 zmiany.');
  };
  if (!players.length || !rounds.length) return <p className="mlpn-fantasy-empty" role="status">Brakuje danych zawodników do fantasy.</p>;
  return <section className="mlpn-fantasy" aria-label="Fantasy liga">
    <div className="mlpn-fantasy-intro"><div><span className="mlpn-fantasy-kicker">Skład na kolejkę</span><h2>Ustaw swoją ósemkę</h2><p>Wybierz formację, kliknij pozycję i dobierz zawodnika.</p></div>
      <details className="mlpn-fantasy-rules"><summary>Zasady i punktacja</summary><p>Budżet 100 mln · 8 zawodników · maksymalnie 3 z jednego klubu. Po zatwierdzeniu składu: do 2 zmian zawodników w każdej kolejce. Przeniesienie do kolejnej kolejki zamyka wcześniejszy skład.</p><p>Pozycje na boisku przypisujesz samodzielnie. Zmiana formacji zachowuje zawodników.</p><ul><li>Udział w meczu +2 · gol +4 · asysta +3</li><li>Żółta kartka −1 · czerwona −3</li><li>Kapitan: punkty ×2, również ujemne</li></ul></details>
    </div>
    <div className="mlpn-fantasy-selectors"><label>Kolejka<select value={state.roundId} onChange={event => { update(chooseFantasyRound(latestState(), event.target.value, rounds)); setActiveSlot(null); setShowResults(false); }}>{[...rounds].sort((a, b) => (a.round || 0) - (b.round || 0)).map(item => <option key={item.id} value={item.id}>{item.label}{item.isUpcoming ? ' · nadchodząca' : item.dataComplete === false ? ' · niepełne dane' : ''}</option>)}</select></label></div>
    {storageWarning && <p className="mlpn-fantasy-warning" role="alert">{storageWarning}</p>}
    {entry.finalized && <p className="mlpn-fantasy-locked"><LockKeyhole size={16} />Zamknięta kolejka — podgląd zapisanego składu.</p>}
    <div className="mlpn-fantasy-board">
      <div className="mlpn-fantasy-squad"><div className="mlpn-fantasy-meters"><span><strong>{selectedIds.length}<small> / 8</small></strong>zawodników</span><span><strong>{amount(FANTASY_BUDGET - spent)}<small> mln</small></strong>pozostały budżet</span><span className="mlpn-fantasy-transfers"><strong>{entry.confirmed ? `${entry.transfersUsed} / ${FANTASY_TRANSFER_LIMIT}` : '—'}</strong>wykorzystane zmiany</span></div>
        <div className="mlpn-fantasy-formation-title"><h3>{entry.finalized ? 'Formacja' : 'Wybierz formację'}</h3><span aria-live="polite" aria-atomic="true">{formation.id}</span></div>
        <div className="mlpn-fantasy-formation-picker" role="group" aria-label="Wybór formacji">
          <button type="button" className="mlpn-fantasy-formation-arrow" aria-label="Poprzednia formacja" disabled={entry.finalized} onClick={() => changeFormation(-1)}><ChevronLeft size={25} aria-hidden="true" /></button>
          <div className="mlpn-fantasy-field" aria-label={`Boisko — formacja ${formation.id}`}>
          <div className="mlpn-fantasy-field-line" aria-hidden="true" />
          {formation.rows.map((row, rowIndex) => <div className="mlpn-fantasy-field-row" key={rowIndex} style={{ '--players-in-row': row.length }}>{row.map((position, positionIndex) => {
            const index = formation.rows.slice(0, rowIndex).flat().length + positionIndex;
            const player = byId.get(entry.slots[index]);
            return <div className={`mlpn-fantasy-slot${activeSlot === index ? ' is-active' : ''}`} key={index}>
              <button type="button" className="mlpn-fantasy-position" disabled={entry.finalized} aria-pressed={activeSlot === index} aria-label={`Pozycja ${position}${player ? `: ${player.name}` : ': wybierz zawodnika'}`} onClick={() => choosePosition(index)}>
                <span className="mlpn-fantasy-position-label">{position}</span><span className="mlpn-fantasy-slot-crest">{player ? <ClubLogo player={player} /> : <Shirt size={32} strokeWidth={1.3} />}</span>
                <span className="mlpn-fantasy-slot-name" title={player?.name}>{player ? shortName(player.name) : entry.slots[index] ? 'Niedostępny zawodnik' : 'Wybierz'}</span>
              </button>
              {player && <button type="button" className={`mlpn-fantasy-captain${entry.captainId === String(player.id) ? ' is-captain' : ''}`} disabled={entry.finalized} aria-pressed={entry.captainId === String(player.id)} aria-label={`Kapitan: ${player.name}`} onClick={() => update(updateFantasyEntry(latestState(), { captainId: String(player.id) }))}><Crown size={12} /><span>{entry.captainId === String(player.id) ? 'Kapitan' : `${amount(player.cost)} mln`}</span></button>}
            </div>;
          })}</div>)}
          </div>
          <button type="button" className="mlpn-fantasy-formation-arrow" aria-label="Następna formacja" disabled={entry.finalized} onClick={() => changeFormation(1)}><ChevronRight size={25} aria-hidden="true" /></button>
        </div>
        <p className="mlpn-fantasy-captain-hint">{entry.captainId ? `Kapitan: ${byId.get(entry.captainId)?.name || '—'} · punkty ×2` : 'Wybierz kapitana, klikając koronę pod zawodnikiem.'}</p>
        <div className="mlpn-fantasy-actions">{!entry.confirmed && !entry.finalized && <button type="button" className="mlpn-fantasy-primary" disabled={Boolean(validation)} onClick={confirm}><Check size={17} />Zatwierdź skład</button>}
          {entry.confirmed && <button type="button" disabled={!complete || Boolean(validation)} onClick={() => { setShowResults(value => !value); setActiveSlot(null); }}><Trophy size={17} />{showResults ? 'Wróć do składu' : 'Sprawdź punkty'}</button>}
        </div>
        {!entry.confirmed && validation && <p className="mlpn-fantasy-help">{validation}</p>}
        {!complete && <p className="mlpn-fantasy-help">{round?.isUpcoming ? 'Punkty pojawią się po rozegraniu spotkań tej kolejki.' : 'Trwa uzupełnianie protokołów tej kolejki.'}</p>}
        {entry.confirmed && !entry.finalized && <p className="mlpn-fantasy-help">Pozostało zmian: {2 - entry.transfersUsed}. Kliknij zawodnika na boisku, aby go zastąpić.</p>}
        <p className="mlpn-fantasy-feedback" role="status" aria-live="polite">{notice}</p>
      </div>
      {showResults && complete ? <div className="mlpn-fantasy-results"><h3><Trophy size={20} />Wynik Twojej ósemki</h3><p className="mlpn-fantasy-results-round">{round?.label}</p><div className="mlpn-fantasy-result-total"><strong>{total}</strong><span>punktów</span></div><ul>{results.map(({ player, score }) => <li key={player.id}><div><span className="mlpn-fantasy-result-name"><a href={withAppBasePath(player.href)}>{player.name}</a>{entry.captainId === String(player.id) && <Crown size={15} aria-label="Kapitan ×2" />}</span><span className="mlpn-fantasy-result-team">{player.teamName}</span><small>Udział {score.appearance} · gole {score.goals} · asysty {score.assists} · kartki {score.yellows + score.reds}{score.multiplier === 2 ? ' · kapitan ×2' : ''}</small></div><strong>{score.total}</strong></li>)}</ul></div>
        : <div className="mlpn-fantasy-market" ref={marketRef}>
          {activeSlot === null ? <div className="mlpn-fantasy-market-prompt"><UserPlus size={40} strokeWidth={1.4} /><h3>{entry.finalized ? 'Zapisany skład' : formation ? 'Wybierz pozycję' : 'Zacznij od ustawienia'}</h3><p>{entry.finalized ? 'Możesz przejrzeć wynik lub przejść do kolejnej kolejki.' : formation ? 'Kliknij miejsce na boisku. Tutaj pojawią się dostępni zawodnicy.' : 'Po wybraniu formacji uzupełnisz pozycje zawodnikami z I, II i III ligi.'}</p></div>
            : <><div className="mlpn-fantasy-market-heading"><div><span className="mlpn-fantasy-kicker">{byId.get(entry.slots[activeSlot]) ? 'Zmień zawodnika' : 'Wybierz zawodnika'}</span><h3>Pozycja {slots[activeSlot]}</h3></div><span>{available.length}</span></div>
              {entry.confirmed && <p className="mlpn-fantasy-market-notice"><ArrowRightLeft size={16} />Zmiany: {entry.transfersUsed} / 2</p>}
              <div className="mlpn-fantasy-filters"><label>Szukaj zawodnika<div className="mlpn-fantasy-search"><Search size={16} /><input value={query} onChange={event => { setQuery(event.target.value); setLimit(36); }} placeholder="Nazwisko lub drużyna" /></div></label><label>Liga<select value={league} onChange={event => { setLeague(event.target.value); setLimit(36); }}><option value="">Wszystkie ligi</option>{LEAGUES.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
              </div>
              <div className="mlpn-fantasy-player-list" ref={playerListRef}><table className="mlpn-fantasy-player-table" aria-label="Dostępni zawodnicy">
                <colgroup><col /><col /><col className="mlpn-fantasy-value-column" /><col className="mlpn-fantasy-action-column" /></colgroup>
                <thead><tr>{SORT_COLUMNS.map(([column, label]) => {
                  const active = sortBy.startsWith(`${column}-`);
                  const ascending = sortBy.endsWith('-asc');
                  const SortIcon = active ? ascending ? ArrowUp : ArrowDown : ArrowUpDown;
                  return <th key={column} scope="col" aria-sort={active ? ascending ? 'ascending' : 'descending' : 'none'}><button type="button" className="mlpn-fantasy-sort-heading" onClick={() => changeSort(column)}>{label}<SortIcon size={12} aria-hidden="true" /></button></th>;
                })}<th scope="col" aria-label="Wybór zawodnika" /></tr></thead>
                {LEAGUES.map(([id, name]) => {
                const grouped = visible.filter(player => player.leagueId === id);
                if (!grouped.length) return null;
                return <tbody key={id}><tr><th colSpan={4} scope="rowgroup" className="mlpn-fantasy-league-heading">{name}</th></tr>{grouped.map(player => {
                  const picked = selectedIds.includes(String(player.id));
                  return <React.Fragment key={player.id}><tr className={`mlpn-fantasy-player-row${player.valuation ? ' has-valuation' : ''}`}><td className="mlpn-fantasy-player-info"><strong>{player.href ? <a href={withAppBasePath(player.href)}>{player.name}</a> : player.name}</strong></td><td><div className="mlpn-fantasy-player-team"><span className="mlpn-fantasy-market-crest"><ClubLogo player={player} /></span><span>{player.teamName}</span></div></td><td><span className="mlpn-fantasy-price">{amount(player.cost)}<small>mln</small></span></td><td><button type="button" className="mlpn-fantasy-add-player" disabled={picked || entry.finalized || (entry.confirmed && entry.transfersUsed >= 2)} aria-label={picked ? `Wybrany: ${player.name}` : `Dodaj ${player.name}`} onClick={() => assign(player)}>{picked ? <Check size={18} /> : <UserPlus size={18} />}</button></td></tr>{player.valuation && <tr className="mlpn-fantasy-valuation-row"><td colSpan={4}><Valuation player={player} /></td></tr>}</React.Fragment>;
                })}</tbody>;
              })}</table></div>
              {!available.length && <p className="mlpn-fantasy-help">Nie znaleziono zawodników.</p>}
              {available.length > limit && <button type="button" className="mlpn-fantasy-more" onClick={() => setLimit(value => value + 36)}>Pokaż kolejnych zawodników</button>}
            </>}
        </div>}
    </div>
  </section>;
}
