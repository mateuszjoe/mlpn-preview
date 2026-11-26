import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Shield, X } from 'lucide-react';
import { withAppBasePath } from '../lib/appPaths';
import { nextTeamMatch, normalizeTeamSearch, teamMatchOpponent, teamMatchWhen } from '../lib/myTeam';
import { IS_SIMULATION, simulationNow } from '../lib/reviewSimulation';
import { resolvePreferredTeamLogo } from '../lib/teamLogos';
import './MyTeamBar.css';

const leagues = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };
const follow = (event, callback, value) => {
  if (!callback || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  callback(value);
};

function TeamCrest({ team }) {
  const logo = resolvePreferredTeamLogo(team.name, team.logoUrl);
  const [failedSource, setFailedSource] = useState(null);
  return <span className="mlpn-my-team__crest" aria-hidden="true">
    {logo && logo !== failedSource
      ? <img src={logo} alt="" onError={() => setFailedSource(logo)} />
      : <Shield size={24} className="mlpn-my-team__symbol" />}
  </span>;
}

export default function MyTeamBar({ teams = [], fixtures = [], teamId, season, onTeamChange, onOpenMatch, onOpenTeam, darkMode = false, loading = false, saving = false, error = '', now }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [clock, setClock] = useState(simulationNow);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const panelId = `mlpn-my-team-${useId().replace(/:/g, '')}`;
  const currentTime = now || clock;
  const selectedTeam = teams.find(team => String(team.id) === String(teamId));
  const nextMatch = nextTeamMatch(fixtures, selectedTeam, season, currentTime);
  const filteredTeams = useMemo(() => {
    const terms = normalizeTeamSearch(query).split(/\s+/).filter(Boolean);
    return teams.filter(team => terms.every(term => normalizeTeamSearch(team.name).includes(term)))
      .slice().sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }, [teams, query]);

  useEffect(() => {
    if (now || IS_SIMULATION) return undefined;
    const update = () => setClock(simulationNow());
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [now]);

  useEffect(() => {
    if (!open) return undefined;
    inputRef.current?.focus({ preventScroll: true });
    const outside = event => { if (!containerRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => { setOpen(false); triggerRef.current?.focus({ preventScroll: true }); };
  const choose = id => { onTeamChange?.(id); close(); };
  const moveFocus = (event, direction) => {
    const options = [...containerRef.current.querySelectorAll('.mlpn-my-team__option')];
    if (!options.length) return;
    event.preventDefault();
    const index = options.indexOf(document.activeElement);
    const next = index < 0 ? (direction > 0 ? 0 : options.length - 1) : (index + direction + options.length) % options.length;
    options[next].focus();
  };

  return <div className={`mlpn-my-team${darkMode ? ' is-dark' : ''}`} ref={containerRef} aria-label="Twoja drużyna"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (!open) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
      if (event.key === 'ArrowDown') moveFocus(event, 1);
      if (event.key === 'ArrowUp') moveFocus(event, -1);
    }}>
    <div className="mlpn-my-team__summary">
      {selectedTeam ? <>
        <a className="mlpn-my-team__name" href={withAppBasePath(`/druzyna/${encodeURIComponent(selectedTeam.name)}${season ? `?sezon=${season}` : ''}`)}
          title={`Twoja drużyna: ${selectedTeam.name}`} onClick={event => follow(event, onOpenTeam, selectedTeam.name)}>
          <TeamCrest key={selectedTeam.id} team={selectedTeam} /><span>{selectedTeam.name}</span>
        </a>
        {loading ? <span className="mlpn-my-team__muted">Ładowanie terminarza…</span> : nextMatch ?
          <a className="mlpn-my-team__match" href={withAppBasePath(`/mecz/${encodeURIComponent(nextMatch.id)}${season ? `?sezon=${season}` : ''}`)}
            onClick={event => follow(event, onOpenMatch, nextMatch.id)}>
            <span className={nextMatch.status === 'live' ? 'mlpn-my-team__live' : 'mlpn-my-team__muted'}>{nextMatch.status === 'live' ? 'LIVE' : 'Najbliższy mecz'}</span>
            <span className="mlpn-my-team__opponent">z {teamMatchOpponent(nextMatch, selectedTeam)}</span>
            <span className="mlpn-my-team__when">{teamMatchWhen(nextMatch, currentTime)}</span>
          </a> : !error && <span className="mlpn-my-team__muted">Kolejny mecz nie jest jeszcze zaplanowany.</span>}
      </> : <><Shield size={24} aria-hidden="true" className="mlpn-my-team__symbol" /><span className="mlpn-my-team__muted">Twoja drużyna</span></>}
    </div>
    <button ref={triggerRef} type="button" className="mlpn-my-team__choose" aria-expanded={open} aria-controls={panelId}
      aria-label={selectedTeam ? 'Zmień swoją drużynę' : 'Wybierz swoją drużynę'} disabled={saving}
      onClick={() => { setQuery(''); setOpen(value => !value); }}>
      {saving ? 'Zapisywanie…' : selectedTeam ? 'Zmień' : 'Wybierz'}<ChevronDown size={14} aria-hidden="true" />
    </button>
    {error && <span className="mlpn-my-team__error" role="alert">{error}</span>}
    {open && <div id={panelId} className="mlpn-my-team__picker" role="dialog" aria-labelledby={`${panelId}-title`}>
      <div className="mlpn-my-team__picker-heading"><strong id={`${panelId}-title`}>Wybierz swoją drużynę</strong><button type="button" onClick={close} aria-label="Zamknij wybór drużyny"><X size={18} aria-hidden="true" /></button></div>
      <label className="mlpn-my-team__search"><Search size={16} aria-hidden="true" /><input ref={inputRef} type="search" aria-label="Szukaj swojej drużyny" placeholder="Nazwa drużyny" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" /></label>
      <div className="mlpn-my-team__options" aria-label="Drużyny w aktualnym sezonie" aria-busy={loading}>
        {loading ? <p>Ładowanie drużyn…</p> : !filteredTeams.length ? !error && <p>{query ? 'Nie znaleziono drużyny.' : 'Brak drużyn w aktualnym sezonie.'}</p> : filteredTeams.map(team =>
          <button type="button" key={team.id} className={`mlpn-my-team__option${String(team.id) === String(teamId) ? ' is-selected' : ''}`} disabled={saving}
            aria-pressed={String(team.id) === String(teamId)} onClick={() => choose(team.id)}>
            <TeamCrest team={team} />
            <span className="mlpn-my-team__team-label"><span>{team.name}</span><small>{leagues[team.league] || team.league || ''}</small></span>
            {String(team.id) === String(teamId) && <Check size={16} aria-hidden="true" />}
          </button>)}
      </div>
      {teamId && <button type="button" className="mlpn-my-team__remove" disabled={saving} onClick={() => choose(null)}>Usuń wybór drużyny</button>}
    </div>}
  </div>;
}
