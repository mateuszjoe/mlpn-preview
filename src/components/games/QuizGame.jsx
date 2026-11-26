import { withAppBasePath } from '../../lib/appPaths';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, CircleHelp, Clock3, Trophy, UserPlus, X } from 'lucide-react';
import { quizQuestions } from './quizQuestions';
import { IS_SIMULATION } from '../../lib/reviewSimulation';
import {
  addQuizPlayer, answerQuiz, emptyQuizState, expireQuiz, getQuizAttempt, mergeQuizStates, parseQuizState,
  QUIZ_DURATION_MS, QUIZ_LENGTH, QUIZ_STORAGE_KEY, quizRanking, quizRoundItems, quizScore, startQuiz,
} from './quizEngine';
import './QuizGame.css';

const DEFAULT_ROUNDS = [1, 2, 3];
function loadQuiz() {
  try {
    const state = parseQuizState(window.localStorage.getItem(QUIZ_STORAGE_KEY), quizQuestions);
    return state ? { state, warning: '' } : { state: emptyQuizState(), warning: 'Nie udało się odczytać poprzedniego zapisu quizu.' };
  } catch {
    return { state: emptyQuizState(), warning: 'Przeglądarka blokuje zapis. Wyniki tego podglądu mogą zniknąć po odświeżeniu.' };
  }
}

export default function QuizGame({ season = 2026, roundNumbers = DEFAULT_ROUNDS, currentRound, seasonComplete = false }) {
  const [initial] = useState(loadQuiz);
  const [state, setState] = useState(initial.state);
  const [warning, setWarning] = useState(initial.warning);
  const rounds = useMemo(() => [...new Set(roundNumbers.filter(number => Number.isInteger(number) && number > 0))].sort((a, b) => a - b), [roundNumbers]);
  const [number, setNumber] = useState(() => {
    const active = Object.values(initial.state.attempts).find(attempt => attempt.playerId === initial.state.activePlayerId && attempt.season === season && !attempt.finished);
    return active?.number || (rounds.includes(currentRound) ? currentRound : rounds[0] || 1);
  });
  const [tab, setTab] = useState('play');
  const [rankingScope, setRankingScope] = useState('season');
  const [previewSeasonEnd, setPreviewSeasonEnd] = useState(false);
  const [addingPlayer, setAddingPlayer] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [nameError, setNameError] = useState('');
  const [now, setNow] = useState(Date.now);
  const headingRef = useRef(null);
  const effectiveNow = useRef(Date.now);
  const attempt = getQuizAttempt(state, season, number);
  const activeAttempt = Object.values(state.attempts).find(item => item.playerId === state.activePlayerId && !item.finished);
  const item = attempt?.items[attempt.index];
  const question = item && quizQuestions.find(candidate => candidate.id === item.id);
  const phase = !attempt ? 'start' : attempt.finished ? 'result' : 'question';
  const score = quizScore(attempt, quizQuestions);
  const remaining = activeAttempt ? Math.max(0, Math.ceil((activeAttempt.deadlineAt - now) / 1000)) : 60;
  const rows = quizRanking(state, quizQuestions, season, rankingScope === 'round' ? number : null);
  const seasonRows = quizRanking(state, quizQuestions, season);
  const seasonPoints = seasonRows.find(row => row.id === state.activePlayerId)?.points || 0;
  const finalists = seasonRows.filter(row => row.position === 1);
  const winnerReady = (seasonComplete || previewSeasonEnd) && seasonRows.length > 0 && !Object.values(state.attempts).some(entry => entry.season === season && !entry.finished);
  const hasPack = quizRoundItems(quizQuestions, season, number).length === QUIZ_LENGTH;

  useEffect(() => {
    const alreadyPresent = document.body.classList.contains('mlpn-quiz-page');
    document.body.classList.add('mlpn-quiz-page');
    return () => { if (!alreadyPresent) document.body.classList.remove('mlpn-quiz-page'); };
  }, []);

  useEffect(() => {
    try {
      const latest = parseQuizState(window.localStorage.getItem(QUIZ_STORAGE_KEY), quizQuestions);
      const merged = mergeQuizStates(state, latest);
      if (merged !== state) setState(merged);
      window.localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(merged));
    }
    catch { setWarning('Nie udało się zapisać postępu. Wynik pozostanie tylko do zamknięcia tego podglądu.'); }
  }, [state]);

  useEffect(() => {
    const update = event => {
      if (event.key !== QUIZ_STORAGE_KEY) return;
      const incoming = parseQuizState(event.newValue, quizQuestions);
      if (incoming) setState(previous => mergeQuizStates(previous, incoming));
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);

  useEffect(() => {
    const wallStart = Date.now();
    const monotonicStart = performance.now();
    effectiveNow.current = () => Math.max(Date.now(), wallStart + performance.now() - monotonicStart);
    const tick = () => {
      const time = effectiveNow.current();
      setNow(time);
      setState(previous => expireQuiz(previous, time));
    };
    const interval = window.setInterval(tick, 250);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => { window.clearInterval(interval); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, []);

  useEffect(() => {
    if (tab === 'play' && phase !== 'start') {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    }
  }, [phase, attempt?.index, tab]);

  const transact = operation => setState(previous => {
    let incoming = null;
    try { incoming = parseQuizState(window.localStorage.getItem(QUIZ_STORAGE_KEY), quizQuestions, effectiveNow.current()); } catch { /* A visible persistence warning is shown by the save effect. */ }
    return operation(mergeQuizStates(previous, incoming));
  });
  const begin = () => {
    const time = effectiveNow.current();
    setNow(time);
    transact(previous => startQuiz(previous, quizQuestions, { season, number, now: time }));
  };
  const answer = option => {
    transact(previous => answerQuiz(previous, option, { season, number, questionId: item.id, now: effectiveNow.current() }));
  };
  const addPlayer = event => {
    event.preventDefault();
    const next = addQuizPlayer(state, playerName);
    if (next === state) { setNameError('Podaj nową nazwę gracza (do 36 znaków).'); return; }
    setState(next); setAddingPlayer(false); setPlayerName(''); setNameError('');
  };
  const chooseNumber = value => { setNumber(Number(value)); setTab('play'); };
  const nextRound = rounds.find(roundNumber => roundNumber > number && !getQuizAttempt(state, season, roundNumber));

  return <section className="mlpn-quiz" aria-labelledby="mlpn-quiz-title">
    <header className="mlpn-quiz-header">
      <div><span className="mlpn-quiz-eyebrow">Sezon {season}</span><h2 id="mlpn-quiz-title"><CircleHelp aria-hidden="true" size={27} />Quiz MLPN</h2></div>
      <div className="mlpn-quiz-best"><Trophy size={18} aria-hidden="true" /><span>Twoje punkty w sezonie<strong>{seasonPoints} pkt</strong></span></div>
    </header>
    {warning && <p className="mlpn-quiz-warning" role="status">{warning}</p>}
    <div className="mlpn-quiz-controls">
      <label>Grasz jako<select aria-label="Gracz quizu" disabled={Boolean(activeAttempt)} value={state.activePlayerId} onChange={event => setState(previous => ({ ...previous, activePlayerId: event.target.value }))}>
        {state.players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
      </select></label>
      <label>Kolejka<select aria-label="Kolejka quizu" disabled={Boolean(activeAttempt)} value={number} onChange={event => chooseNumber(event.target.value)}>
        {rounds.map(roundNumber => <option key={roundNumber} value={roundNumber}>Kolejka {roundNumber}{getQuizAttempt(state, season, roundNumber)?.finished ? ' · rozegrana' : ''}</option>)}
      </select></label>
      <button type="button" className="mlpn-quiz-secondary" disabled={Boolean(activeAttempt)} onClick={() => setAddingPlayer(value => !value)}><UserPlus size={16} />Dodaj gracza</button>
    </div>
    {addingPlayer && <form className="mlpn-quiz-add-player" onSubmit={addPlayer}>
      <label>Nazwa gracza<input aria-label="Nazwa gracza quizu" maxLength={36} value={playerName} onChange={event => setPlayerName(event.target.value)} /></label>
      <button type="submit" className="mlpn-quiz-primary">Zapisz gracza</button>
      {nameError && <p role="alert">{nameError}</p>}
    </form>}
    <nav className="mlpn-quiz-tabs" aria-label="Widok quizu">
      <button type="button" aria-pressed={tab === 'play'} onClick={() => setTab('play')}><CircleHelp size={17} />Pytania</button>
      <button type="button" aria-pressed={tab === 'ranking'} onClick={() => setTab('ranking')}><Trophy size={17} />Ranking</button>
    </nav>

    {activeAttempt && <div className={`mlpn-quiz-timer${remaining <= 10 ? ' is-urgent' : ''}`}>
      <Clock3 size={28} aria-hidden="true" /><div><span>Czas na cały quiz</span><strong role="timer" aria-live="off" aria-label={`Pozostało ${remaining} sekund`}>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong></div>
      <p>5 pytań · 60 sekund<br /><span>Czas biegnie także po wyjściu ze strony.</span></p>
      <div className="mlpn-quiz-timer-bar" aria-hidden="true"><i style={{ width: `${remaining / (QUIZ_DURATION_MS / 1000) * 100}%` }} /></div>
      {remaining <= 10 && <span className="sr-only" role="status">Zostało mniej niż 10 sekund.</span>}
    </div>}

    {tab === 'ranking' ? <div className="mlpn-quiz-ranking">
      <div className="mlpn-quiz-ranking-heading"><h3>Ranking</h3><label>Zakres rankingu<select aria-label="Zakres rankingu quizu" value={rankingScope} onChange={event => setRankingScope(event.target.value)}><option value="season">Sezon {season}</option><option value="round">Kolejka {number}</option></select></label></div>
      <p className="mlpn-quiz-local-note">Ranking graczy zapisanych w tej przeglądarce.</p>
      {!seasonComplete && !IS_SIMULATION && <label className="mlpn-quiz-end-preview"><input type="checkbox" checked={previewSeasonEnd} disabled={Boolean(activeAttempt)} onChange={event => setPreviewSeasonEnd(event.target.checked)} />Podgląd końca sezonu</label>}
      {previewSeasonEnd && !winnerReady && <p className="mlpn-quiz-local-note">Podsumowanie wymaga przynajmniej jednego wyniku i zakończenia trwających prób.</p>}
      {winnerReady && finalists.length > 0 && <div className="mlpn-quiz-winner"><Trophy size={32} /><div><span>{!seasonComplete && 'Podgląd · '}{finalists.length > 1 ? 'Zwycięzcy sezonu' : 'Zwycięzca sezonu'} {season}</span><strong>{finalists.map(row => row.name).join(' · ')}</strong><span>{finalists[0].points} pkt{finalists.length > 1 ? ' · ex aequo' : ''}</span></div></div>}
      {!winnerReady && finalists.length > 0 && rankingScope === 'season' && <p className="mlpn-quiz-leader">{finalists.length > 1 ? 'Liderzy sezonu' : 'Lider sezonu'}: <strong>{finalists.map(row => row.name).join(' · ')}</strong></p>}
      {rows.length ? <div className="mlpn-quiz-ranking-table"><table><thead><tr><th scope="col">#</th><th scope="col">Gracz</th><th scope="col">Kolejki</th><th scope="col">Punkty</th></tr></thead><tbody>{rows.map(row => <tr key={row.id} className={row.id === state.activePlayerId ? 'is-you' : ''}><td>{row.position}</td><th scope="row">{row.name}</th><td>{row.played}</td><td><strong>{row.points}</strong></td></tr>)}</tbody></table></div> : <p className="mlpn-quiz-ranking-empty">Pierwszy ukończony quiz otworzy ranking.</p>}
      <p className="mlpn-quiz-ranking-rule">1 punkt za poprawną odpowiedź. Wyniki kolejek sumują się w sezonie; za pominięte kolejki jest 0 punktów. Przy równej liczbie punktów gracze zajmują miejsce ex aequo.</p>
    </div> : <>
      {phase === 'start' && <div className="mlpn-quiz-start">
        <div className="mlpn-quiz-start-symbol" aria-hidden="true">?</div>
        <h3 ref={headingRef} tabIndex={-1}>Kolejka {number}: sprawdź swoją wiedzę</h3>
        <p>Pięć pytań. Masz 60 sekund na wszystkie odpowiedzi. Jedna próba w każdej kolejce — każdy zdobyty punkt trafia do rankingu sezonu.</p>
        <div className="mlpn-quiz-start-facts"><span><CircleHelp size={15} />5 pytań</span><span><Clock3 size={15} />60 sekund łącznie</span><span><Trophy size={15} />Do 5 punktów</span></div>
        {hasPack && !activeAttempt ? <button type="button" className="mlpn-quiz-primary" onClick={begin}>Rozpocznij · 60 sekund<ArrowRight size={18} aria-hidden="true" /></button>
          : activeAttempt ? <button type="button" className="mlpn-quiz-primary" onClick={() => chooseNumber(activeAttempt.number)}>Wróć do rozpoczętej kolejki</button>
            : <p>Pytania do tej kolejki nie są jeszcze dostępne.</p>}
      </div>}
      {phase === 'question' && <div className="mlpn-quiz-play">
        <div className="mlpn-quiz-progress-label"><span>Pytanie <b>{attempt.index + 1} / {QUIZ_LENGTH}</b></span><span>Kolejka {number}</span></div>
        <div className="mlpn-quiz-progress" aria-label={`Odpowiedziano na ${Object.keys(attempt.answers).length} z ${QUIZ_LENGTH} pytań`}>
          {attempt.items.map((entry, index) => <span aria-hidden="true" key={entry.id} className={`${index === attempt.index ? 'is-current' : ''}${Object.hasOwn(attempt.answers, entry.id) ? ' is-answered' : ''}`} />)}
        </div>
        <p className="mlpn-quiz-category">{question.category}</p>
        <h3 ref={headingRef} tabIndex={-1}>{question.prompt}</h3>
        <div className="mlpn-quiz-options" aria-label="Odpowiedzi">
          {item.options.map((option, index) => <button type="button" key={`${item.id}-${option}`} className="mlpn-quiz-option" disabled={remaining <= 0} onClick={() => answer(option)}><span className="mlpn-quiz-letter" aria-hidden="true">{'ABCD'[index]}</span><span>{option}</span><ArrowRight size={17} aria-hidden="true" /></button>)}
        </div>
        <p className="mlpn-quiz-answer-note">Odpowiedź zatwierdza się od razu. Wynik i poprawne odpowiedzi zobaczysz po zakończeniu.</p>
      </div>}
      {phase === 'result' && <div className="mlpn-quiz-results">
        <div className="mlpn-quiz-result-hero"><Trophy size={36} aria-hidden="true" /><h3 ref={headingRef} tabIndex={-1}>{attempt.finishReason === 'time' ? 'Czas minął' : 'Twój wynik'}</h3><div className="mlpn-quiz-result-score">{score}<span> / {QUIZ_LENGTH}</span></div><p>Kolejka {number} zakończona · wynik zapisany do rankingu{warning ? ' w tym podglądzie' : ''}.</p>
          <div className="mlpn-quiz-result-actions"><button type="button" className="mlpn-quiz-primary" onClick={() => setTab('ranking')}><Trophy size={17} />Zobacz ranking</button>{nextRound && <button type="button" className="mlpn-quiz-secondary" onClick={() => chooseNumber(nextRound)}>Podgląd kolejki {nextRound}<ArrowRight size={17} /></button>}</div>
        </div>
        <h3 className="mlpn-quiz-review-title">Odpowiedzi</h3>
        <ol className="mlpn-quiz-review">{attempt.items.map(entry => {
          const reviewed = quizQuestions.find(candidate => candidate.id === entry.id);
          const selected = attempt.answers[entry.id];
          const correct = selected === reviewed.answer;
          return <li key={entry.id} className={correct ? 'is-correct' : 'is-wrong'}><span className="mlpn-quiz-review-mark">{correct ? <Check size={17} aria-label="Poprawna" /> : <X size={17} aria-label="Niepoprawna lub brak odpowiedzi" />}</span><div><h4>{reviewed.prompt}</h4><p>Twoja odpowiedź: <strong>{selected || 'Brak odpowiedzi'}</strong></p>{!correct && <p>Poprawna odpowiedź: <strong>{reviewed.answer}</strong></p>}<p>{reviewed.explanation}</p><div className="mlpn-quiz-source-links"><a href={withAppBasePath(reviewed.sourceHref)}>{reviewed.sourceLabel}<ArrowRight size={14} /></a>{reviewed.playerHref && <a href={withAppBasePath(reviewed.playerHref)}>Profil: {reviewed.playerLabel}<ArrowRight size={14} /></a>}</div></div></li>;
        })}</ol>
      </div>}
    </>}
  </section>;
}
