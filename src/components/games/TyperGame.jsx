import { withAppBasePath } from '../../lib/appPaths';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ListOrdered, Pencil, Plus, RotateCcw, Save, Shield, Star, Trophy } from 'lucide-react';
import { TYPER_STORAGE_KEY, LEGACY_TYPER_STORAGE_KEY, isTyperChoice, cleanTyperState, emptyTyperState, completePredictions, predictionsReady, resultsReady, resetTyperRound, revealTyperRound, scorePrediction, scoreTyperRound, summarizeTyperRound, updateTyperPrediction } from './typerEngine';
import { TYPER_PLAYERS_STORAGE_KEY, cleanTyperPlayers, emptyTyperPlayers, addTyperPlayer, renameTyperPlayer, getTyperPlayerNameError, changeActiveTyperPlayer, updateActiveTyperGame } from './typerRanking';
import TyperLeaderboard from './TyperLeaderboard';
import { getLocalTeamLogo, resolvePreferredTeamLogo } from '../../lib/teamLogos';
import './TyperGame.css';

function readSavedGame() {
  let game = emptyTyperState();
  let storageError = false;
  try {
    const raw = window.localStorage.getItem(TYPER_STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_TYPER_STORAGE_KEY);
    if (raw) game = cleanTyperState(JSON.parse(raw));
  } catch (error) { storageError = true; }
  try {
    const raw = window.localStorage.getItem(TYPER_PLAYERS_STORAGE_KEY);
    return { players: raw ? cleanTyperPlayers(JSON.parse(raw), game) : emptyTyperPlayers(game), storageError };
  } catch (error) { return { players: emptyTyperPlayers(game), storageError: true }; }
}

function persistPlayers(players) {
  window.localStorage.setItem(TYPER_PLAYERS_STORAGE_KEY, JSON.stringify(players));
  // Keep the original player's save compatible without mixing participants.
  const original = players.players.find(player => player.id === 'local-player');
  if (original) window.localStorage.setItem(TYPER_STORAGE_KEY, JSON.stringify(original.game));
}

function Team({ team }) {
  const [failedSources, setFailedSources] = useState([]);
  const sources = [...new Set([resolvePreferredTeamLogo(team?.name, team?.logo), getLocalTeamLogo(team?.name)].filter(Boolean))];
  const source = sources.find(value => !failedSources.includes(value));
  useEffect(() => { setFailedSources([]); }, [team?.name, team?.logo]);
  return <><span className="mlpn-typer-crest">{source
    ? <img src={withAppBasePath(source)} alt="" width={48} height={48} decoding="async"
      onError={() => setFailedSources(previous => [...previous, source])} />
    : <Shield size={29} aria-hidden="true" />}</span><span className="mlpn-typer-choice-name">{team?.name || 'Drużyna'}</span></>;
}

export default function TyperGame({ rounds = [] }) {
  const [initial] = useState(readSavedGame);
  const [players, setPlayers] = useState(initial.players);
  const activePlayer = players.players.find(player => player.id === players.activePlayerId) || players.players[0];
  const game = activePlayer.game;
  const setGame = update => setPlayers(previous => {
    const current = previous.players.find(player => player.id === previous.activePlayerId);
    return updateActiveTyperGame(previous, typeof update === 'function' ? update(current.game) : update);
  });
  const [view, setView] = useState('picks');
  const [profileEditor, setProfileEditor] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [nameError, setNameError] = useState('');
  const [storageError, setStorageError] = useState(initial.storageError);
  const [notice, setNotice] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const formRef = useRef(null);
  const summaryRef = useRef(null);
  const viewTabsRef = useRef(null);
  const id = useId();
  const availableRounds = useMemo(() => rounds.filter(round => round.matches?.length > 0), [rounds]);
  const round = availableRounds.find(item => item.id === game.selectedRoundId) || availableRounds[0];
  const saved = round ? game.rounds[round.id] : undefined;
  const predictions = saved?.predictions || {};
  const revealed = !!saved?.revealed && completePredictions(predictions, round?.matches || []);
  const summary = round ? summarizeTyperRound(round, predictions) : null;
  const roundScore = revealed ? scoreTyperRound(round, predictions) : null;
  const finalResultsAvailable = resultsReady(round?.matches || []);

  useEffect(() => {
    try {
      persistPlayers(players);
      setStorageError(false);
    } catch (error) { setStorageError(true); }
  }, [players]);

  useEffect(() => {
    if (revealed) summaryRef.current?.focus({ preventScroll: true });
  }, [revealed]);

  useEffect(() => {
    // A corrected result or changed round must not leave incomplete predictions locked.
    if (round && saved?.revealed && !revealed) {
      setGame(previous => ({ ...previous, rounds: { ...previous.rounds, [round.id]: { ...previous.rounds[round.id], revealed: false } } }));
    }
  }, [round, saved, revealed]);

  const selectRound = value => {
    setGame(previous => ({ ...previous, selectedRoundId: value }));
    setNotice(''); setShowErrors(false); setConfirmReset(false);
  };

  const checkResults = event => {
    event.preventDefault();
    if (!predictionsReady(predictions, round.matches)) {
      setShowErrors(true); setNotice('Wybierz drużynę lub remis w każdym meczu.');
      const missingIndex = round.matches.findIndex(match => !isTyperChoice(predictions[match.id]));
      formRef.current?.querySelectorAll('.mlpn-typer-choices')[missingIndex]?.querySelector('button')?.focus();
      return;
    }
    if (!finalResultsAvailable) {
      setShowErrors(false); setNotice('Wyniki sprawdzisz po zakończeniu wszystkich spotkań tej kolejki.');
      return;
    }
    setGame(previous => revealTyperRound(previous, round));
    setShowErrors(false); setNotice('');
  };

  const savePredictions = () => {
    try {
      persistPlayers(players);
      setStorageError(false); setNotice('Typy zapisane na tym urządzeniu. Możesz wrócić do nich później.');
    } catch (error) { setStorageError(true); setNotice(''); }
  };

  const closeEditor = () => { setProfileEditor(''); setPlayerName(''); setNameError(''); };
  const switchView = next => {
    setView(next);
    viewTabsRef.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    viewTabsRef.current?.querySelectorAll('button')[next === 'picks' ? 0 : 1]?.focus({ preventScroll: true });
  };
  const switchPlayer = value => {
    setPlayers(previous => changeActiveTyperPlayer(previous, value));
    setNotice(''); setShowErrors(false); setConfirmReset(false); closeEditor();
  };
  const savePlayer = () => {
    const error = getTyperPlayerNameError(players, playerName, profileEditor === 'rename' ? activePlayer.id : '');
    if (error) { setNameError(error); return; }
    const playerId = `player-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setPlayers(previous => {
      if (profileEditor === 'rename') return renameTyperPlayer(previous, activePlayer.id, playerName);
      const added = addTyperPlayer(previous, playerName, playerId);
      return added === previous ? previous : updateActiveTyperGame(added, { ...emptyTyperState(), selectedRoundId: round?.id || '' });
    });
    setNotice(''); setShowErrors(false); setConfirmReset(false); closeEditor();
  };

  return <section className="mlpn-typer" aria-label="Typer 1X2">
    <div className="mlpn-typer-player-bar">
      {players.players.length > 1 ? <label htmlFor={`${id}-player`}>Gracz<select id={`${id}-player`} value={activePlayer.id} onChange={event => switchPlayer(event.target.value)}>
        {players.players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
      </select></label> : <div className="mlpn-typer-player-name"><span>Grasz jako</span><strong>{activePlayer.name}</strong></div>}
      <div className="mlpn-typer-player-actions">
        <button type="button" className="mlpn-typer-button is-quiet" onClick={() => { setProfileEditor('rename'); setPlayerName(activePlayer.name); setNameError(''); }}><Pencil size={15} aria-hidden="true" />Zmień nazwę</button>
        <button type="button" className="mlpn-typer-button" onClick={() => { setProfileEditor('add'); setPlayerName(''); setNameError(''); }}><Plus size={16} aria-hidden="true" />Dodaj gracza</button>
      </div>
    </div>
    {profileEditor && <div className="mlpn-typer-profile-editor" role="group" aria-label={profileEditor === 'add' ? 'Nowy gracz' : 'Zmiana nazwy gracza'}>
      <label htmlFor={`${id}-nickname`}>Pseudonim<input id={`${id}-nickname`} autoFocus value={playerName} maxLength={32} autoComplete="off"
        aria-invalid={!!nameError} aria-describedby={nameError ? `${id}-name-error` : undefined}
        onChange={event => { setPlayerName(event.target.value); setNameError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); savePlayer(); } if (event.key === 'Escape') closeEditor(); }} /></label>
      <button type="button" className="mlpn-typer-button is-primary" onClick={savePlayer}>{profileEditor === 'add' ? 'Dodaj i przełącz' : 'Zapisz nazwę'}</button>
      <button type="button" className="mlpn-typer-button is-quiet" onClick={closeEditor}>Anuluj</button>
      {nameError && <p id={`${id}-name-error`} role="alert">{nameError}</p>}
    </div>}
    <div className="mlpn-typer-tabs" ref={viewTabsRef} role="tablist" aria-label="Widok typera">
      {[['picks', 'Typowanie', Check], ['ranking', 'Ranking', ListOrdered]].map(([key, label, Icon]) => <button key={key} type="button" role="tab"
        id={`${id}-tab-${key}`} aria-selected={view === key} aria-controls={`${id}-panel-${key}`} tabIndex={view === key ? 0 : -1}
        onClick={() => switchView(key)} onKeyDown={event => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            event.preventDefault(); const next = event.key === 'Home' ? 'picks' : event.key === 'End' ? 'ranking' : view === 'picks' ? 'ranking' : 'picks';
            switchView(next);
          }
        }}><Icon size={18} aria-hidden="true" />{label}</button>)}
    </div>
    {view === 'ranking' ? <div id={`${id}-panel-ranking`} role="tabpanel" aria-labelledby={`${id}-tab-ranking`}>
      <TyperLeaderboard players={players.players} rounds={availableRounds} activePlayerId={activePlayer.id} selectedRoundId={round?.id} onPlay={roundId => {
        if (roundId && availableRounds.some(item => item.id === roundId)) selectRound(roundId);
        switchView('picks');
      }} />
    </div> : <div id={`${id}-panel-picks`} role="tabpanel" aria-labelledby={`${id}-tab-picks`}>
    <header className="mlpn-typer-heading">
      <div><span className="mlpn-typer-eyebrow">5 spotkań · 1 hit kolejki</span><h2 id={`${id}-heading`}>Kolejka typera</h2><p>Kliknij drużynę, która wygra, albo wybierz remis.</p></div>
      <Trophy size={36} aria-hidden="true" />
    </header>
    {!round ? <p className="mlpn-typer-empty">Organizator nie wyznaczył jeszcze spotkań do typera.</p> : <>
      <div className="mlpn-typer-toolbar">
        <label htmlFor={`${id}-round`}>Wybierz kolejkę<select id={`${id}-round`} value={round.id} onChange={event => selectRound(event.target.value)}>
          {availableRounds.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>
        <div className="mlpn-typer-progress" aria-live="polite"><strong>{summary.completed}/{round.matches.length}</strong><span>{revealed ? 'ocenionych typów' : 'uzupełnionych typów'}</span></div>
      </div>
      <div className="mlpn-typer-rules"><span><b>1</b> gospodarze</span><span><b>X</b> remis</span><span><b>2</b> goście</span><span><b>1 pkt</b> za trafny typ</span><span><b>+1 pkt</b> za trafiony hit</span><span><b>10 pkt</b> łącznie za komplet 5/5</span></div>
      {revealed && <div className="mlpn-typer-summary" ref={summaryRef} tabIndex={-1} aria-label="Podsumowanie kolejki">
        <Trophy size={30} aria-hidden="true" /><div><strong>{roundScore.points}<small> / {roundScore.maxPoints} pkt</small></strong><p>Trafione typy: {summary.hits} z {round.matches.length}</p>{(roundScore.hitBonus > 0 || roundScore.perfectBonus > 0) && <p className="mlpn-typer-bonus">{roundScore.basePoints} pkt za trafienia + {roundScore.perfectBonus || roundScore.hitBonus} pkt {roundScore.perfectBonus ? 'za komplet' : 'za hit kolejki'}</p>}</div>
        <button type="button" className="mlpn-typer-button" onClick={() => switchView('ranking')}>Zobacz ranking</button>
      </div>}
      <form ref={formRef} onSubmit={checkResults} noValidate>
        <div className="mlpn-typer-fixtures">
          {round.matches.map((match, index) => {
            const prediction = predictions[match.id] || '';
            const score = revealed ? scorePrediction(prediction, match) : null;
            const missing = showErrors && !isTyperChoice(prediction);
            const featured = round.hitMatchId ? round.hitMatchId === match.id : match.isHit;
            const matchPoints = score ? score.points + (featured ? roundScore.hitBonus : 0) : 0;
            const statusLabel = match.status === 'completed' ? 'Zakończony' : ['live', 'ongoing', 'in_progress'].includes(match.status) ? 'W trakcie' : match.status ? 'Przed meczem' : '';
            return <article key={match.id} className={`mlpn-typer-match${featured ? ' is-featured' : ''}${score ? ` is-${score.kind}` : ''}${missing ? ' is-missing' : ''}`}>
              <div className="mlpn-typer-match-top"><span className="mlpn-typer-match-label">Mecz {index + 1}{featured && <span className="mlpn-typer-featured-badge"><Star size={13} aria-hidden="true" />Hit kolejki</span>}</span>{score && <span className={`mlpn-typer-points is-${score.kind}`}>{matchPoints > 0 && <Check size={13} aria-hidden="true" />}{matchPoints} pkt</span>}</div>
              {(match.leagueName || match.date || match.time || statusLabel) && <div className="mlpn-typer-match-meta">{[match.leagueName, match.date, match.time, statusLabel].filter(Boolean).join(' · ')}</div>}
              <div className="mlpn-typer-choices" role="group" aria-label={`Mecz ${index + 1}: ${match.home.name} — ${match.away.name}`} aria-invalid={missing || undefined}>
                {[{ value: '1', team: match.home }, { value: 'X' }, { value: '2', team: match.away }].map(choice => <button key={choice.value}
                  type="button" className={`mlpn-typer-choice${choice.team ? '' : ' mlpn-typer-choice--draw'}${prediction === choice.value ? ' is-selected' : ''}`}
                  aria-label={`${choice.value} — ${choice.team?.name || 'Remis'}, mecz ${index + 1}`}
                  aria-pressed={prediction === choice.value} disabled={revealed}
                  onClick={() => { setGame(previous => updateTyperPrediction(previous, round.id, match.id, choice.value)); setNotice(''); }}>
                  <span className="mlpn-typer-choice-code">{choice.value}</span>
                  {choice.team ? <Team team={choice.team} /> : <span className="mlpn-typer-choice-name">Remis</span>}
                  {prediction === choice.value && <Check className="mlpn-typer-choice-check" size={16} aria-hidden="true" />}
                </button>)}
              </div>
              {score && <><div className="mlpn-typer-result"><span>Wynik meczu <strong>{match.homeGoals} : {match.awayGoals}</strong></span>{match.href && <a href={withAppBasePath(match.href)}>Szczegóły meczu →</a>}</div>
                {(match.home.href || match.away.href) && <div className="mlpn-typer-team-links" aria-label="Profile drużyn">{[match.home, match.away].filter(team => team.href).map((team, teamIndex) => <a key={teamIndex} href={withAppBasePath(team.href)}>{team.name}</a>)}</div>}</>}
            </article>;
          })}
        </div>
        {!revealed && !finalResultsAvailable && <p className="mlpn-typer-waiting">Wyniki sprawdzisz po zakończeniu wszystkich spotkań tej kolejki.</p>}
        {notice && <p className={showErrors ? 'mlpn-typer-warning' : 'mlpn-typer-notice'} role={showErrors ? 'alert' : 'status'}>{notice}</p>}
        <div className="mlpn-typer-actions">
          {!revealed && <><button className="mlpn-typer-button is-primary" type="submit" disabled={!finalResultsAvailable}><Check size={18} aria-hidden="true" />Sprawdź wyniki</button><button className="mlpn-typer-button" type="button" onClick={savePredictions}><Save size={17} aria-hidden="true" />Zapisz typy</button></>}
          <button type="button" className="mlpn-typer-button is-quiet" onClick={() => setConfirmReset(true)} disabled={summary.completed === 0 && !Object.keys(predictions).length}><RotateCcw size={16} aria-hidden="true" />{revealed ? 'Spróbuj ponownie' : 'Wyczyść typy'}</button>
          {revealed && availableRounds.length > 1 && <button type="button" className="mlpn-typer-button is-primary" onClick={() => selectRound(availableRounds[(availableRounds.indexOf(round) + 1) % availableRounds.length].id)}>Następna kolejka →</button>}
        </div>
        {confirmReset && <div className="mlpn-typer-reset" role="group" aria-label="Potwierdzenie nowej próby"><p>Usunąć typy i wynik tej kolejki? Pozostałe kolejki zostaną zachowane.</p><div><button type="button" className="mlpn-typer-button" onClick={() => { setGame(previous => resetTyperRound(previous, round.id)); setConfirmReset(false); setShowErrors(false); setNotice(''); }}>Tak, zacznij od nowa</button><button type="button" className="mlpn-typer-button is-quiet" onClick={() => setConfirmReset(false)}>Anuluj</button></div></div>}
      </form>
    </>}
    </div>}
    {storageError && <p className="mlpn-typer-warning" role="alert">Przeglądarka nie pozwala zapisać gry. Możesz grać, ale po odświeżeniu stracisz postęp.</p>}
  </section>;
}
