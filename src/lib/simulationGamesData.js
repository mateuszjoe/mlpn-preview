// The simulation has a separate, editable practice pack. These are actual future
// fixtures, never invented matches or results, and not a historical organiser selection.
export function buildSimulationTyperSchedule(pool, season, date) {
  if (!date || Number(season) !== Number(date.slice(0, 4))) return { version: 1, rounds: [] };
  const matches = pool.filter(match => match.season === Number(season) && match.status === 'scheduled'
    && /^\d{4}-\d{2}-\d{2}$/.test(match.date || '') && match.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)) || a.id.localeCompare(b.id))
    .slice(0, 5);
  if (matches.length !== 5) return { version: 1, rounds: [] };
  return { version: 1, rounds: [{ id: `simulation-${date}`, season: Number(season),
    number: matches[0].leagueRound || 1, stage: date.slice(5, 7) >= '07' ? 'autumn' : 'spring',
    matchIds: matches.map(match => match.id), hitMatchId: matches[0].id, published: true, revision: 1 }] };
}

export function addUpcomingFantasyRound(data, fixtures, season, date) {
  if (!date || Number(season) !== Number(date.slice(0, 4))) return data;
  const next = fixtures.filter(match => match.status === 'scheduled' && Number(match.round) > 0
    && ['1st', '2nd', '3rd'].includes(match.league) && /^\d{4}-\d{2}-\d{2}$/.test(match.date || '') && match.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')) || String(a.id).localeCompare(String(b.id)))[0];
  if (!next) return data;
  const number = Number(next.round), id = `${season}:fantasy:${number}`;
  const previous = data.rounds.find(round => round.id === id);
  const upcoming = { ...previous, id, season: Number(season), round: number,
    label: `Kolejka ${number} · ${season}`, players: data.players, stats: previous?.stats || {},
    dataComplete: false, isUpcoming: true, preferred: true };
  return { ...data, rounds: [...data.rounds.filter(round => round.id !== id), upcoming].sort((a, b) => a.round - b.round) };
}
