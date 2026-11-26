import React, { useEffect, useMemo, useState } from 'react';
import TyperOrganizer from '../../components/games/TyperOrganizer';
import { buildTyperMatchPool, isLocalTyperPreview } from '../../components/games/typerSchedule';
import useTyperSchedule from '../../hooks/useTyperSchedule';
import { fetchAllMatches } from '../../services/supabaseQueries';

export default function AdminLocalTyper({ darkMode = false, seasons = [] }) {
  const [chosenYear, setChosenYear] = useState(null);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState({ year: null, loading: true, pool: [], error: '' });
  const { schedule, saveRound, storageError, loading: scheduleLoading, error: scheduleError, retry: retrySchedule } = useTyperSchedule();
  const localPreview = isLocalTyperPreview();
  const seasonOptions = useMemo(() => seasons.filter(item => Number.isInteger(Number(item.year)))
    .slice().sort((a, b) => b.year - a.year), [seasons]);
  const defaultYear = Number((seasonOptions.find(item => item.is_current) || seasonOptions[0])?.year) || new Date().getFullYear();
  const season = chosenYear && seasonOptions.some(item => Number(item.year) === chosenYear) ? chosenYear : defaultYear;

  useEffect(() => {
    if (!localPreview) return undefined;
    let active = true;
    setData({ year: season, loading: true, pool: [], error: '' });
    fetchAllMatches(season).then(({ matches, fixtures }) => {
      if (active) setData({ year: season, loading: false, pool: buildTyperMatchPool(matches, fixtures, season), error: '' });
    }).catch(() => {
      if (active) setData({ year: season, loading: false, pool: [], error: 'Nie udało się wczytać spotkań.' });
    });
    return () => { active = false; };
  }, [season, retry, localPreview]);

  if (!localPreview) return null;
  const palette = darkMode ? { '--games-ink': '#f1f5f9', '--games-muted': '#bac6d7', '--games-line': '#34475d', '--games-paper': '#192d44', '--games-soft': '#223951' }
    : { '--games-ink': '#172b49', '--games-muted': '#58677b', '--games-line': '#dce4ee', '--games-paper': '#ffffff', '--games-soft': '#edf2f7' };
  return <div className={`mlpn-games${darkMode ? ' is-dark' : ''}`} style={palette}>
    <div className="mto-admin-season"><label htmlFor="admin-typer-season">Sezon konfiguracji typera</label>
      <select id="admin-typer-season" value={season} onChange={event => setChosenYear(Number(event.target.value))}>
        {(seasonOptions.length ? seasonOptions : [{ year: season }]).map(item => <option key={item.year} value={item.year}>{item.name || item.year}</option>)}
      </select>
    </div>
    {scheduleError ? <div className="mto-error" role="alert"><p>{scheduleError}</p><button type="button" className="mto-button" onClick={retrySchedule}>Spróbuj ponownie</button></div> : (data.loading || data.year !== season || scheduleLoading) ? <p role="status">Ładowanie spotkań…</p> : data.error ? <div className="mto-error" role="alert">
      <p>{data.error}</p><button type="button" className="mto-button" onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button>
    </div> : <TyperOrganizer key={season} season={season} pool={data.pool} schedule={schedule} onSave={saveRound} storageError={storageError} />}
  </div>;
}
