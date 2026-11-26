import { buildFantasyData, selectFantasyRounds } from './gamesData';

// Include the same numbered round from every league, even when their seasons end at different rounds.
export function selectFantasySeasonRounds(rounds, count = 3) {
  const numbers = new Set(selectFantasyRounds(rounds, count).map(round => round.round));
  return rounds.filter(round => numbers.has(round.round));
}

export function buildFantasySeasonData(sourceRounds, reports, catalog, season, fixtures = []) {
  const recorded = buildFantasyData(sourceRounds, reports);
  const byId = new Map((catalog.players || []).map(player => [String(player.id), player]));
  for (const player of recorded.players) {
    if (!byId.has(String(player.id))) byId.set(String(player.id), { ...player, cost: 6,
      valuation: { total: 6, partial: true, historyYears: [],
        summary: 'Cena bazowa — brak pełnej historii i aktualnego wpisu w kadrze.' } });
  }
  const players = [...byId.values()];
  const completeReports = new Map(recorded.rounds.map(round => [round.id, round]));
  const grouped = new Map();
  for (const source of sourceRounds) {
    const number = Number(source.round);
    if (!grouped.has(number)) grouped.set(number, { id: `${season}:fantasy:${number}`, season: Number(season),
      round: number, label: `Kolejka ${number} · ${season}`, stats: {}, players, dataComplete: true });
    const round = grouped.get(number);
    const report = completeReports.get(source.id);
    if (!report) { round.dataComplete = false; continue; }
    for (const [id, stats] of Object.entries(report.stats)) {
      const current = round.stats[id] || { goals: 0, assists: 0, yellows: 0, reds: 0, appearance: 0 };
      round.stats[id] = Object.fromEntries(Object.keys(current).map(key => [key, current[key] + (stats[key] || 0)]));
    }
  }
  for (const fixture of fixtures) {
    const round = grouped.get(Number(fixture.round));
    if (round && (!['completed', 'cancelled', 'walkover_home', 'walkover_away'].includes(fixture.status)
      || (fixture.status === 'completed' && fixture.resultConfirmed === false))) round.dataComplete = false;
  }
  return { players, rounds: [...grouped.values()].sort((a, b) => a.round - b.round), coverage: catalog.coverage };
}
