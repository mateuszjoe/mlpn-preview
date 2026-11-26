import React, { useId, useMemo, useState } from 'react';
import { ArrowRight, Trophy } from 'lucide-react';
import { buildTyperRanking } from './typerRanking';
import { LEAGUE_STAGES } from '../../lib/leagueStages';
import './TyperLeaderboard.css';

export default function TyperLeaderboard({ players = [], rounds = [], activePlayerId, selectedRoundId, onPlay }) {
  const id = useId();
  const [scope, setScope] = useState('season');
  const [rankingRoundId, setRankingRoundId] = useState(selectedRoundId || '');
  const [stage, setStage] = useState(() => rounds.find(round => round.id === selectedRoundId)?.stage || 'spring');
  const selectedRound = rounds.find(round => round.id === rankingRoundId)
    || rounds.find(round => round.id === selectedRoundId) || rounds[0];
  const roundScope = scope === 'round';
  const stageScope = scope === 'stage';
  const stageKnown = rounds.length > 0 && rounds.every(round => LEAGUE_STAGES.some(item => item.id === round.stage));
  const stageRounds = rounds.filter(round => round.stage === stage);
  const unavailable = stageScope ? !stageKnown ? 'Brak podziału na rundy dla tego sezonu.'
    : !stageRounds.length ? 'Brak kolejek w tej rundzie.' : ''
    : roundScope && !selectedRound ? 'Brak kolejek do wyświetlenia.' : '';
  const seasons = [...new Set((roundScope && selectedRound ? [selectedRound] : rounds).map(round => round.season).filter(Boolean))];
  const seasonLabel = seasons.length ? `Sezon ${seasons.join(', ')}` : 'Sezon';
  const caption = roundScope ? selectedRound?.label || 'Kolejka'
    : stageScope ? `${LEAGUE_STAGES.find(item => item.id === stage)?.label || 'Runda'} · ${seasonLabel}` : seasonLabel;
  const ranking = useMemo(() => unavailable ? [] : buildTyperRanking(players, rounds, {
    roundId: roundScope ? selectedRound?.id : 'all',
    stage: stageScope ? stage : 'all',
  }), [players, rounds, roundScope, stageScope, stage, selectedRound, unavailable]);
  const active = ranking.find(player => player.id === activePlayerId);
  const hasResults = ranking.some(player => player.playedRounds > 0);

  return <section className="mlpn-typer-ranking" aria-labelledby={`${id}-title`}>
    <header className="mlpn-typer-ranking-heading">
      <div><h2 id={`${id}-title`}>Ranking typera</h2><p>Ranking treningowy · gracze z tej przeglądarki.</p></div>
      <Trophy size={34} aria-hidden="true" />
    </header>
    <div className="mlpn-typer-ranking-filters">
      <label htmlFor={`${id}-scope`}>Klasyfikacja<select id={`${id}-scope`} value={scope} onChange={event => setScope(event.target.value)}>
        <option value="round">Kolejka</option>
        <option value="stage">Runda</option>
        <option value="season">Sezon</option>
      </select></label>
      {roundScope && <label htmlFor={`${id}-matchday`} className="mlpn-typer-ranking-subfilter">Kolejka w rankingu<select id={`${id}-matchday`} value={selectedRound?.id || ''} disabled={!rounds.length} onChange={event => setRankingRoundId(event.target.value)}>
        {!rounds.length && <option value="">Brak kolejek</option>}
        {rounds.map(round => <option key={round.id} value={round.id}>{round.label}</option>)}
      </select></label>}
      {stageScope && <label htmlFor={`${id}-stage`} className="mlpn-typer-ranking-subfilter">Runda w rankingu<select id={`${id}-stage`} value={stage} onChange={event => setStage(event.target.value)}>
        {LEAGUE_STAGES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>}
    </div>
    <p className="mlpn-typer-ranking-round">{caption}</p>
    {unavailable && <p className="mlpn-typer-ranking-unavailable" role="status">{unavailable}</p>}
    {active && <div className="mlpn-typer-ranking-personal" aria-label="Twój wynik w rankingu">
      <div><span>Twoje miejsce</span><strong>{active.rank ?? '—'}</strong></div>
      <div><span>Punkty</span><strong>{active.points}</strong></div>
      <div><span>Skuteczność</span><strong>{active.accuracy === null ? '—' : `${active.accuracy}%`}</strong></div>
    </div>}
    {!unavailable && !hasResults && <div className="mlpn-typer-ranking-empty">
      <p>{stageScope ? 'Brak sprawdzonych typów w tej rundzie.' : roundScope ? 'Brak sprawdzonych typów w tej kolejce.' : 'Rozegraj i sprawdź kolejkę, żeby pojawić się w rankingu.'}</p>
      {onPlay && <button type="button" onClick={() => onPlay(roundScope ? selectedRound.id : stageScope ? stageRounds[0]?.id : undefined)}>Typuj kolejkę<ArrowRight size={16} aria-hidden="true" /></button>}
    </div>}
    {ranking.length > 0 && <div className="mlpn-typer-ranking-board">
      <table>
        <caption className="sr-only">{caption} — ranking typera</caption>
        <thead><tr><th scope="col" className="mlpn-typer-ranking-place"><span aria-hidden="true">#</span><span className="sr-only">Miejsce</span></th><th scope="col">Gracz</th><th scope="col" className="mlpn-typer-ranking-points">Pkt</th><th scope="col" className="mlpn-typer-ranking-accuracy">Skuteczność</th><th scope="col" className="mlpn-typer-ranking-rounds">Kolejki</th></tr></thead>
        <tbody>{ranking.map(player => <tr key={player.id} data-player-id={player.id} className={player.id === activePlayerId ? 'is-current' : undefined}>
          <td className="mlpn-typer-ranking-place"><span className={`mlpn-typer-ranking-medal${player.rank && player.rank <= 3 ? ` is-place-${player.rank}` : ''}`}>{player.rank ?? '—'}</span></td>
          <th scope="row"><div className="mlpn-typer-ranking-player"><span>{player.name}</span>{player.id === activePlayerId && player.name !== 'Ty' && <small>Ty</small>}</div><span className="mlpn-typer-ranking-record">{player.playedRounds ? `${player.hits}/${player.picks} trafionych` : 'Nie rozegrano kolejki'}</span></th>
          <td className="mlpn-typer-ranking-points"><strong>{player.points}</strong></td>
          <td className="mlpn-typer-ranking-accuracy">{player.accuracy === null ? '—' : `${player.accuracy}%`}</td>
          <td className="mlpn-typer-ranking-rounds">{player.playedRounds}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <p className="mlpn-typer-ranking-rules">Trafiony typ: 1 pkt. Trafiony hit: dodatkowy 1 pkt. Komplet 5 trafień: 10 pkt łącznie, bez osobnej premii za hit. Przy równej liczbie punktów gracze zajmują to samo miejsce. Liczą się tylko sprawdzone kolejki. Nowa próba zastępuje poprzedni wynik kolejki.</p>
  </section>;
}
