import { withAppBasePath } from '../lib/appPaths';
import React, { useEffect, useState } from 'react';
import { fetchPlayerAppearances } from '../services/playerAppearancesService';
import SeasonNavigation from './SeasonNavigation';
import './PlayerAppearances.css';

const dateLabel = date => date ? date.split('-').reverse().join('.') : 'Brak daty';

export default function PlayerAppearances({ playerId, career, currentSeason, darkMode, onOpenMatch, appearancesBySeason }) {
  const years = [...new Set([Number(currentSeason), ...career.map(row => Number(row.season))])]
    .filter(Boolean).sort((a, b) => b - a);
  const [season, setSeason] = useState(Number(currentSeason) || years[0]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRows([]);
    setLoading(true);
    setError(false);
    if (Array.isArray(appearancesBySeason?.[season])) {
      setRows(appearancesBySeason[season]);
      setLoading(false);
      return () => { cancelled = true; };
    }
    fetchPlayerAppearances(playerId, season).then(result => {
      if (!cancelled) { setRows(result); setLoading(false); }
    }).catch(() => {
      if (!cancelled) { setError(true); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [playerId, season, retry, appearancesBySeason]);

  return (
    <section className={`player-appearances${darkMode ? ' player-appearances--dark' : ''}`} aria-labelledby="appearances-title">
      <div className="player-appearances__header">
        <div>
          <h2 id="appearances-title">Występy zawodnika</h2>
          <p>Lista meczów w wybranym sezonie.</p>
        </div>
        <div className="player-appearances__season">
          <span>Sezon</span>
          <SeasonNavigation
            currentSeason={season}
            availableSeasons={[...years].reverse()}
            onSeasonChange={setSeason}
            darkMode={darkMode}
          />
        </div>
      </div>
      {loading ? <p role="status">Ładowanie występów…</p> : error ? (
        <div role="alert" className="player-appearances__error">
          Nie udało się pobrać występów. <button onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button>
        </div>
      ) : (
        <>
          <p className="player-appearances__count">Mecze: <strong>{rows.length}</strong></p>
          {!rows.length ? <p>Brak szczegółowych zapisów występów w sezonie {season}.</p> : (
            <ul className="player-appearances__list">
              {rows.map(row => {
                const isHome = row.teamId === row.homeTeamId;
                const gf = isHome ? row.homeGoals : row.awayGoals;
                const ga = isHome ? row.awayGoals : row.homeGoals;
                const result = gf == null || ga == null ? '' : gf > ga ? 'Wygrana' : gf < ga ? 'Porażka' : 'Remis';
                const walkover = row.status.startsWith('walkover');
                return (
                  <li key={row.id} className="player-appearances__match">
                    <div className="player-appearances__date">
                      <strong>{dateLabel(row.date)}{row.time ? ` · ${row.time}` : ''}</strong>
                      <span>{row.league} · kolejka {row.round ?? '—'}</span>
                    </div>
                    <div className="player-appearances__fixture">
                      <a href={withAppBasePath(`/mecz/${row.id}?sezon=${season}`)} onClick={event => {
                        if (!onOpenMatch || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                        event.preventDefault(); onOpenMatch(row.id, season);
                      }} aria-label={`${row.home} — ${row.away}, ${dateLabel(row.date)}. Szczegóły meczu`}>
                        <span className={isHome ? 'player-appearances__own-team' : ''}>{row.home}</span>
                        <strong className="player-appearances__score">{row.homeGoals ?? '—'}:{row.awayGoals ?? '—'}</strong>
                        <span className={!isHome ? 'player-appearances__own-team' : ''}>{row.away}</span>
                      </a>
                      <span className="player-appearances__result">{result}{walkover ? ' · walkower — zachowany zapis udziału' : ''}</span>
                    </div>
                    <div className="player-appearances__stats" aria-label="Statystyki zawodnika w meczu">
                      <span>Bramki <b>{row.goals}</b></span><span>Asysty <b>{row.assists}</b></span>
                      <span>Żółte <b>{row.yellowCards}</b></span><span>Czerwone <b>{row.redCards}</b></span>
                      {row.ownGoals > 0 && <span>Samobóje <b>{row.ownGoals}</b></span>}
                    </div>
                    {!row.inLineup && <p className="player-appearances__source">Udział potwierdzony zdarzeniami meczu; brak pełnej listy obecności.</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
