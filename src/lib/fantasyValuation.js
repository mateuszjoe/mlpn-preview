import { season2026Honours } from '../data/season2026Honours';

export const FANTASY_HISTORY_YEARS = 3;
export const FANTASY_PRICE_MIN = 5;
export const FANTASY_PRICE_MAX = 18;
export const FANTASY_LEAGUES = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };

const validNumber = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
const half = value => Math.round(value * 2) / 2;
const yearOf = row => Number(row?.year ?? row?.seasons?.year);
const leagueOf = row => row?.leagueId || row?.leagues?.code || '';
const playerIdOf = row => String(row?.playerId || row?.player_id || '');
const teamIdOf = row => String(row?.teamId || row?.team_id || '');
const previous = (row, season) => yearOf(row) >= season - FANTASY_HISTORY_YEARS && yearOf(row) < season;
const yearWeight = (year, season) => [1, 0.7, 0.5][season - year - 1] || 0;

// Only identity-verified organiser selections, never a name-only match.
export const verifiedFantasyAwards = Object.entries(season2026Honours).flatMap(([leagueId, honours]) => [
  ...honours.awards.map(award => ({ year: honours.year, leagueId, playerId: award.playerId, label: award.category, weight: 1 })),
  ...honours.bestEight.map(award => ({ year: honours.year, leagueId, playerId: award.playerId, label: 'Najlepsza ósemka', weight: 0.5 })),
]);

export function compareFantasyPlayers(a, b) {
  const surname = player => player.lastName || String(player.name || '').trim().split(/\s+/).slice(1).join(' ') || player.name || '';
  return String(a.leagueId).localeCompare(String(b.leagueId))
    || surname(a).localeCompare(surname(b), 'pl')
    || String(a.name || '').localeCompare(String(b.name || ''), 'pl')
    || String(a.id).localeCompare(String(b.id));
}

export function valueFantasyPlayer(player, season, { stats = [], teamSeasons = [], awards = verifiedFantasyAwards, historyUnavailable = false } = {}) {
  const year = Number(season);
  const id = String(player.id);
  const uniqueStats = new Map();
  stats.filter(row => playerIdOf(row) === id && previous(row, year)).forEach(row => {
    // The public cache is unique per player/season/league. Deduplicate joins defensively.
    const key = `${yearOf(row)}:${leagueOf(row)}`;
    if (!uniqueStats.has(key)) uniqueStats.set(key, row);
  });
  const history = [...uniqueStats.values()];
  const historyYears = [...new Set(history.map(yearOf))].sort((a, b) => a - b);
  const historicalTotals = history.reduce((totals, row) => ({
    goals: totals.goals + validNumber(row.goals), assists: totals.assists + validNumber(row.assists),
    appearances: totals.appearances + validNumber(row.appearances),
  }), { goals: 0, assists: 0, appearances: 0 });
  const weightedPerformance = history.reduce((sum, row) => sum + yearWeight(yearOf(row), year)
    * (validNumber(row.goals) * 0.12 + validNumber(row.assists) * 0.08 + validNumber(row.appearances) * 0.035), 0);
  const eligibleAwards = [...new Map(awards.filter(award => playerIdOf(award) === id && previous(award, year))
    .map(award => [`${yearOf(award)}:${leagueOf(award)}:${award.label}`, award])).values()];
  const podium = [...new Map(teamSeasons.filter(row => previous(row, year)
    && (row.champion || [1, 2, 3].includes(Number(row.final_position)))
    && history.some(stat => yearOf(stat) === yearOf(row) && teamIdOf(stat) === teamIdOf(row)
      && leagueOf(stat) === leagueOf(row) && (validNumber(stat.appearances) > 0 || validNumber(stat.goals) > 0 || validNumber(stat.assists) > 0)))
    .map(row => [`${yearOf(row)}:${teamIdOf(row)}:${leagueOf(row)}`, row])).values()];
  const base = 5;
  const league = { '1st': 2, '2nd': 1, '3rd': 0 }[player.leagueId] || 0;
  const performance = half(Math.min(7, Math.sqrt(weightedPerformance) * 1.8));
  const individual = half(Math.min(2.5, eligibleAwards.reduce((sum, award) => sum + (award.weight ?? 1) * yearWeight(yearOf(award), year), 0)));
  const team = half(Math.min(1.5, podium.reduce((sum, row) => sum + (row.champion || Number(row.final_position) === 1 ? 1 : 0.5) * yearWeight(yearOf(row), year), 0)));
  const total = Math.min(FANTASY_PRICE_MAX, Math.max(FANTASY_PRICE_MIN, half(base + league + performance + individual + team)));
  // No complete historical award register exists yet. A missing record is not proof of no award.
  const goalkeepingUnavailable = player.position === 'BR';
  const partial = historyUnavailable || goalkeepingUnavailable || historyYears.length < FANTASY_HISTORY_YEARS || year - FANTASY_HISTORY_YEARS < 2026;
  const summary = `Wycena na sezon ${year}: liga oraz dostępne statystyki i osiągnięcia z lat ${year - FANTASY_HISTORY_YEARS}–${year - 1}.`;
  return {
    base, league, performance, individual, team, total, historyYears, partial, summary, historicalTotals, goalkeepingUnavailable,
    details: [
      { label: 'Cena bazowa', value: base, detail: 'Jednakowa dla każdego zawodnika.' },
      { label: 'Liga', value: league, detail: FANTASY_LEAGUES[player.leagueId] || 'Nieustalona liga' },
      { label: 'Statystyki poprzednich sezonów', value: performance,
        detail: (history.length ? `${historicalTotals.goals} goli · ${historicalTotals.assists} asyst · ${historicalTotals.appearances} występów w dostępnych zestawieniach. Nowszy sezon ma większą wagę.` : 'Brak dostępnych wcześniejszych statystyk.')
          + (goalkeepingUnavailable ? ' Brakuje historycznych statystyk bramkarskich: czystych kont i obronionych strzałów. Cena bramkarza jest wstępna.' : '') },
      { label: 'Wyróżnienia indywidualne', value: individual,
        detail: eligibleAwards.length ? eligibleAwards.map(award => `${award.label} ${yearOf(award)}`).join(', ') : 'Brak potwierdzonych wcześniejszych wyróżnień w dostępnej bazie.' },
      { label: 'Osiągnięcia z drużyną', value: team,
        detail: podium.length ? `${podium.length} potwierdzonych miejsc na podium z drużyną, w której zawodnik występował.` : 'Brak potwierdzonego wcześniejszego podium z drużyną.' },
    ],
  };
}

export function buildFantasyCatalog(season, { rosters = [], stats = [], teamSeasons = [], awards = verifiedFantasyAwards, historyUnavailable = false } = {}) {
  const year = Number(season);
  if (!Number.isInteger(year)) throw new Error('Nieprawidłowy sezon fantasy.');
  const registrations = new Map();
  rosters.filter(row => yearOf(row) === year && !row.left_date && FANTASY_LEAGUES[leagueOf(row)])
    .sort((a, b) => String(b.joined_date || '').localeCompare(String(a.joined_date || ''))
      || leagueOf(a).localeCompare(leagueOf(b)) || String(a.id).localeCompare(String(b.id)))
    .forEach(row => { if (row.player_id && row.players && row.teams && !registrations.has(String(row.player_id))) registrations.set(String(row.player_id), row); });
  const players = [...registrations].map(([id, row]) => {
    const player = { id, name: row.players.display_name || `${row.players.first_name || ''} ${row.players.last_name || ''}`.trim(),
      firstName: row.players.first_name || '', lastName: row.players.last_name || '', position: row.players.position || '',
      teamId: row.team_id, teamName: row.teams.name, leagueId: leagueOf(row), leagueName: FANTASY_LEAGUES[leagueOf(row)],
      logo: row.teams.logo_url || '', href: `/zawodnik/${encodeURIComponent(id)}?sezon=${year}` };
    const valuation = valueFantasyPlayer(player, year, { stats, teamSeasons, awards, historyUnavailable });
    return { ...player, cost: valuation.total, valuation };
  }).filter(player => player.name && player.teamId).sort(compareFantasyPlayers);
  return { players, coverage: {
    season: year, historyFrom: year - FANTASY_HISTORY_YEARS, historyTo: year - 1, players: players.length,
    playersWithHistory: players.filter(player => player.valuation.historyYears.length).length,
    historyYears: [...new Set(players.flatMap(player => player.valuation.historyYears))].sort((a, b) => a - b),
    partial: historyUnavailable || players.some(player => player.valuation.partial), historyUnavailable,
    note: historyUnavailable ? 'Część historii jest chwilowo niedostępna. Wyceny są niepełne.'
      : `Wyceny na podstawie dostępnych zestawień z lat ${year - FANTASY_HISTORY_YEARS}–${year - 1}. Archiwum wyróżnień indywidualnych jest niepełne.`,
  } };
}
