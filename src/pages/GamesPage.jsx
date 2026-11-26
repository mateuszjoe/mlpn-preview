import React, { useEffect, useMemo, useState } from 'react';
import { Trophy, Users, CircleHelp, Gamepad2, Shield, Shirt, Star, Check, ArrowRight, ArrowLeft } from 'lucide-react';
import TyperGame from '../components/games/TyperGame';
import TyperOrganizer from '../components/games/TyperOrganizer';
import { buildTyperMatchPool, buildOrganizerTyperRounds, isTyperPreview } from '../components/games/typerSchedule';
import useTyperSchedule from '../hooks/useTyperSchedule';
import FantasyGame from '../components/games/FantasyGame';
import QuizGame from '../components/games/QuizGame';
import { buildPracticeRounds } from '../lib/gamesData';
import { selectFantasySeasonRounds, buildFantasySeasonData } from '../lib/fantasySeasonData';
import { fetchFantasyCatalog } from '../services/fantasyCatalog';
import { normalizeGameRoute, gamePath } from '../lib/gamesRoutes';
import { fetchGamesMatchReports } from '../services/gamesRepository';
import { SIMULATION_DATE, IS_SIMULATION } from '../lib/reviewSimulation';
import { addUpcomingFantasyRound, buildSimulationTyperSchedule } from '../lib/simulationGamesData';
import './GamesPage.css';

const GAMES = [
  { id: 'typer', number: '01', name: 'Typer', description: 'Wybierz zwycięzcę lub remis i zbieraj punkty.', Icon: Trophy, Illustration: TyperIllustration },
  { id: 'fantasy', number: '02', name: 'Fantasy liga', description: 'Ułóż własny skład z zawodników MLPN.', Icon: Users, Illustration: FantasyIllustration },
  { id: 'quiz', number: '03', name: 'Quiz MLPN', description: 'Sprawdź wiedzę o lidze, drużynach i zawodnikach.', Icon: CircleHelp, Illustration: QuizIllustration },
];

function TyperIllustration() {
  return <div className="mlpn-games-scoreboard">
    <span className="mlpn-games-art-label">Twój typ</span>
    <div className="mlpn-games-score">
      <Shield className="mlpn-games-crest" strokeWidth={1.5} />
      <span>1</span><span>X</span><span>2</span>
      <Shield className="mlpn-games-crest is-away" strokeWidth={1.5} />
    </div>
    <span className="mlpn-games-art-label">Gospodarze · Remis · Goście</span>
  </div>;
}

function FantasyIllustration() {
  return <div className="mlpn-games-pitch">
    <div className="mlpn-games-pitch-lines" />
    {[1, 3, 3, 1].map((count, row) => <div className="mlpn-games-pitch-row" key={row}>
      {Array.from({ length: count }, (_, index) => <span className={`mlpn-games-shirt${row === 3 ? ' is-keeper' : ''}`} key={index}>
        <Shirt size={25} strokeWidth={1.5} />
        {row === 0 && <Star className="mlpn-games-captain" size={12} fill="currentColor" />}
      </span>)}
    </div>)}
  </div>;
}

function QuizIllustration() {
  return <div className="mlpn-games-question">
    <span className="mlpn-games-art-label">Pytanie 01</span>
    <span className="mlpn-games-question-mark">?</span>
    <div className="mlpn-games-answers">
      {['A', 'B', 'C', 'D'].map(letter => <span key={letter} className={letter === 'B' ? 'is-correct' : ''}>
        <b>{letter}</b><i />{letter === 'B' && <Check size={14} strokeWidth={3} />}
      </span>)}
    </div>
  </div>;
}

const EMPTY = [];

export default function GamesPage({ darkMode = false, route = 'home', season = 2026, matches = EMPTY, fixtures = EMPTY, dataReady = true, onNavigate }) {
  const selected = normalizeGameRoute(route);
  const game = GAMES.find(item => item.id === selected);
  const rounds = useMemo(() => buildPracticeRounds(matches, fixtures, season), [matches, fixtures, season]);
  const { schedule, saveRound, storageError: scheduleStorageError, loading: scheduleLoading, error: scheduleError, retry: retrySchedule } = useTyperSchedule();
  const typerReady = dataReady && !scheduleLoading && !scheduleError;
  const typerPool = useMemo(() => dataReady ? buildTyperMatchPool(matches, fixtures, season) : [], [matches, fixtures, season, dataReady]);
  const simulationSchedule = useMemo(() => buildSimulationTyperSchedule(typerPool, season, SIMULATION_DATE), [typerPool, season]);
  const effectiveSchedule = useMemo(() => IS_SIMULATION && !schedule.rounds.length
    ? simulationSchedule : schedule, [schedule, simulationSchedule]);
  const typerRounds = useMemo(() => buildOrganizerTyperRounds(effectiveSchedule, typerPool, season), [effectiveSchedule, typerPool, season]);
  const isSimulatedSeason = IS_SIMULATION && Number(season) === Number(SIMULATION_DATE?.slice(0, 4));
  const quizRound = simulationSchedule.rounds[0]?.number || 1;
  const quizRoundNumbers = useMemo(() => Array.from({ length: quizRound }, (_, index) => index + 1), [quizRound]);
  const [organizerOpen, setOrganizerOpen] = useState(false);
  const fantasySource = useMemo(() => selectFantasySeasonRounds(rounds), [rounds]);
  const sourceKey = `${season}|${fantasySource.map(round => `${round.id}:${round.matches.map(match => `${match.id}:${match.homeGoals}:${match.awayGoals}`).join(',')}`).join('|')}|${fixtures.map(match => `${match.id}:${match.status}`).join(',')}`;
  const [fantasy, setFantasy] = useState({ key: '', status: 'idle', players: [], rounds: [] });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (selected !== 'fantasy' || !dataReady || (fantasy.key === sourceKey && fantasy.status === 'ready')) return undefined;
    let cancelled = false;
    setFantasy({ key: sourceKey, status: 'loading', players: [], rounds: [] });
    Promise.all([
      fetchGamesMatchReports(fantasySource.flatMap(round => round.matches.map(match => match.id))),
      fetchFantasyCatalog(season),
    ]).then(([reports, catalog]) => {
        if (!cancelled) setFantasy({ key: sourceKey, status: 'ready', ...addUpcomingFantasyRound(
          buildFantasySeasonData(fantasySource, reports, catalog, season, fixtures), fixtures, season, SIMULATION_DATE) });
      }).catch(() => {
        if (!cancelled) setFantasy({ key: sourceKey, status: 'error', players: [], rounds: [] });
      });
    return () => { cancelled = true; };
    // Cache the report pack until the season or available rounds change.
  }, [selected, sourceKey, retry, dataReady]);
  const navigate = (event, target) => {
    if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const gameLink = (target, children, className) => <a href={gamePath(target, season)} className={className}
    onClick={event => navigate(event, target)}>{children}</a>;
  const GameIcon = game?.Icon || Gamepad2;
  return (
    <section className={`mlpn-games${darkMode ? ' is-dark' : ''}`} aria-label="Gry MLPN">
      {game && gameLink('home', <><ArrowLeft size={16} />Wszystkie gry</>, 'mlpn-games-back')}
      <header className={`mlpn-games-heading${game ? ' mlpn-games-heading--playing' : ''}`}>
        <div>
          <span className="mlpn-games-eyebrow">{game ? 'Gry MLPN' : 'Typer · Fantasy · Quiz'}</span>
          <h1>{game ? game.name : 'Gry MLPN'}<span className="mlpn-games-title-dot">.</span></h1>
        </div>
        <div className="mlpn-games-header-art" aria-hidden="true">
          <span className="mlpn-games-orbit" />
          <GameIcon size={96} strokeWidth={1.25} />
          <Star className="mlpn-games-header-star" size={24} fill="currentColor" />
        </div>
      </header>
      <p className="mlpn-games-practice-note">Tryb treningowy · postęp zapisuje się w tej przeglądarce.</p>
      {game && <nav className="mlpn-games-switcher" aria-label="Wybierz grę">
        {GAMES.map(item => <a key={item.id} href={gamePath(item.id, season)} aria-current={selected === item.id ? 'page' : undefined}
          onClick={event => navigate(event, item.id)}>{item.name}</a>)}
      </nav>}
      {!game && <div className="mlpn-games-list">
        {GAMES.map(({ id, number, name, description, Icon, Illustration }) => (
          <article className={`mlpn-games-item mlpn-games-item--${id}`} key={id}>
            <div className="mlpn-games-art" aria-hidden="true">
              <span className="mlpn-games-number">{number}</span>
              <Illustration />
            </div>
            <div className="mlpn-games-copy">
              <div className="mlpn-games-card-heading">
                <Icon className="mlpn-games-icon" size={24} strokeWidth={1.8} aria-hidden="true" />
                <h2>{name}</h2>
              </div>
              <p>{description}</p>
              {gameLink(id, <>Zagraj <span className="sr-only">— {name}</span><ArrowRight size={17} /></>, 'mlpn-games-play')}
            </div>
          </article>
        ))}
      </div>}
      {selected === 'typer' && (!dataReady || scheduleLoading) && <p className="mlpn-games-loading" role="status">Ładowanie spotkań sezonu…</p>}
      {selected === 'typer' && scheduleError && <div className="mlpn-games-loading" role="alert"><p>{scheduleError}</p><button type="button" onClick={retrySchedule}>Spróbuj ponownie</button></div>}
      {selected === 'typer' && typerReady && isTyperPreview() && <div className="mlpn-games-organizer-link">
        <button type="button" onClick={() => setOrganizerOpen(value => !value)}>{organizerOpen ? 'Wróć do typowania' : 'Panel organizatora — podgląd'}</button>
      </div>}
      {selected === 'typer' && typerReady && IS_SIMULATION && <p className="mlpn-games-practice-note">Testowy zestaw: 5 najbliższych spotkań · 1 hit.</p>}
      {selected === 'typer' && typerReady && (organizerOpen && isTyperPreview() ? <TyperOrganizer key={season} season={season} pool={typerPool} schedule={effectiveSchedule}
        onSave={saveRound} onClose={() => setOrganizerOpen(false)} storageError={scheduleStorageError} /> : <TyperGame rounds={typerRounds} />)}
      {selected === 'quiz' && (!isSimulatedSeason || dataReady) && <QuizGame key={isSimulatedSeason ? `${season}:${quizRound}` : season} season={season}
        {...(isSimulatedSeason ? { roundNumbers: quizRoundNumbers, currentRound: quizRound } : {})} />}
      {selected === 'quiz' && isSimulatedSeason && !dataReady && <p className="mlpn-games-loading" role="status">Ładowanie kolejki quizu…</p>}
      {selected === 'fantasy' && (fantasy.key !== sourceKey || fantasy.status === 'idle' || fantasy.status === 'loading') &&
        <div className="mlpn-games-loading" role="status">Ładowanie zawodników i protokołów meczowych…</div>}
      {selected === 'fantasy' && fantasy.key === sourceKey && fantasy.status === 'error' && <div className="mlpn-games-loading" role="alert">
        <p>Nie udało się pobrać danych do fantasy.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button>
      </div>}
      {selected === 'fantasy' && fantasy.key === sourceKey && fantasy.status === 'ready' && <FantasyGame key={season} players={fantasy.players} rounds={fantasy.rounds} coverage={fantasy.coverage} />}
    </section>
  );
}
