import { buildFantasyCatalog, compareFantasyPlayers, valueFantasyPlayer } from './fantasyValuation';

const player = { id: 'p1', name: 'Adam Żak', lastName: 'Żak', leagueId: '1st' };
const stat = (year, extra = {}) => ({ player_id: 'p1', team_id: 'club', seasons: { year }, leagues: { code: '1st' }, goals: 20, assists: 10, appearances: 20, ...extra });
const roster = (id = 'p1', extra = {}) => ({ id: `roster-${id}`, player_id: id, team_id: 'club', seasons: { year: 2026 }, leagues: { code: '1st' },
  joined_date: '2026-01-01', left_date: null, players: { first_name: 'Adam', last_name: 'Żak', display_name: 'Adam Żak' }, teams: { name: 'Klub' }, ...extra });

test('prices use only the three preceding years, not results of the selected season or future', () => {
  const previous = valueFantasyPlayer(player, 2026, { stats: [stat(2025)] });
  const combined = valueFantasyPlayer(player, 2026, { stats: [stat(2025), stat(2026, { goals: 999 }), stat(2027, { goals: 999 }), stat(2022, { goals: 999 })] });
  expect(combined).toEqual(previous);
  expect(previous.historyYears).toEqual([2025]);
  expect(previous.total).toBeGreaterThan(7);
});

test('higher league and stronger recorded performances affect price within the budget scale', () => {
  const baseline = valueFantasyPlayer({ ...player, leagueId: '3rd' }, 2026);
  const strong = valueFantasyPlayer(player, 2026, { stats: [stat(2025, { goals: 90000 })] });
  expect(baseline.total).toBe(5);
  expect(valueFantasyPlayer(player, 2026).total).toBe(7);
  expect(strong.total).toBeGreaterThan(7);
  expect(strong.total).toBeLessThanOrEqual(18);
  expect(strong.total * 2).toBe(Math.round(strong.total * 2));
});

test('only identity verified past awards contribute, including best eight; name alone never matches', () => {
  const valuation = valueFantasyPlayer(player, 2026, { awards: [
    { playerId: 'p1', year: 2025, label: 'MVP', weight: 1 },
    { playerId: 'p1', year: 2025, label: 'MVP', weight: 1 },
    { playerId: 'p1', year: 2025, label: 'Ósemka', weight: 0.5 },
    { name: 'Adam Żak', year: 2025, label: 'Król strzelców' },
    { playerId: 'p1', year: 2026, label: 'Bieżący MVP', weight: 1 },
  ] });
  expect(valuation.individual).toBe(1.5);
  expect(valuation.details[3].detail).not.toContain('Bieżący');
});

test('team podium counts only with matching historical membership and avoids duplicate imports', () => {
  const teamSeason = { team_id: 'club', seasons: { year: 2025 }, leagues: { code: '1st' }, final_position: 1, champion: true };
  const valuation = valueFantasyPlayer(player, 2026, { stats: [stat(2025), stat(2025)], teamSeasons: [teamSeason, teamSeason,
    { ...teamSeason, team_id: 'other-club' }, { ...teamSeason, seasons: { year: 2026 } }] });
  expect(valuation.team).toBe(1);
  expect(valuation.historicalTotals.goals).toBe(20);
  expect(valueFantasyPlayer(player, 2026, { teamSeasons: [teamSeason] }).team).toBe(0);
});

test('catalog includes roster players without events and resolves transfers by latest registration without duplicate player IDs', () => {
  const result = buildFantasyCatalog(2026, { rosters: [roster(), roster('p1', { id: 'transfer', joined_date: '2026-09-01', team_id: 'new', teams: { name: 'Nowy klub' } }),
    roster('p2'), roster('departed', { left_date: '2026-05-01' }), roster('future', { seasons: { year: 2027 } })] });
  expect(result.players.map(row => row.id)).toEqual(['p1', 'p2']);
  expect(result.players[0].teamName).toBe('Nowy klub');
  expect(result.players[0].href).toBe('/zawodnik/p1?sezon=2026');
  expect(result.players[0].cost).toBe(7);
  expect(result.coverage.playersWithHistory).toBe(0);
  expect(result.coverage.partial).toBe(true);
});

test('player lists are ordered by league then Polish surname rather than first name', () => {
  const players = [{ id: '1', name: 'Adam Żak', lastName: 'Żak', leagueId: '1st' },
    { id: '2', name: 'Zbigniew Adamski', lastName: 'Adamski', leagueId: '1st' },
    { id: '3', name: 'Adam Adamski', lastName: 'Adamski', leagueId: '2nd' },
    { id: '4', name: 'Anna Łącka', lastName: 'Łącka', leagueId: '1st' }];
  expect(players.sort(compareFantasyPlayers).map(row => row.id)).toEqual(['2', '4', '1', '3']);
});

test('unavailable history is disclosed and malformed negative stats cannot lower base cost', () => {
  const valuation = valueFantasyPlayer(player, 2026, { stats: [stat(2025, { goals: -50, assists: 'oops', appearances: -4 })], historyUnavailable: true });
  expect(valuation.total).toBe(7);
  expect(valuation.partial).toBe(true);
  expect(buildFantasyCatalog(2026, { rosters: [roster()], historyUnavailable: true }).coverage.note).toContain('niedostępna');
});

test('goalkeeper valuation explicitly discloses missing historical goalkeeper statistics', () => {
  const valuation = valueFantasyPlayer({ ...player, position: 'BR' }, 2026, { stats: [stat(2025)] });
  expect(valuation.goalkeepingUnavailable).toBe(true);
  expect(valuation.partial).toBe(true);
  expect(valuation.details[2].detail).toContain('Cena bramkarza jest wstępna');
});
