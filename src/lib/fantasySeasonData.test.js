import { selectFantasySeasonRounds, buildFantasySeasonData } from './fantasySeasonData';

const source = (league, round, home = 'a', away = 'b') => ({ id: `2026:${league}:${round}`, season: 2026, round,
  leagueId: league, leagueName: league, matches: [{ id: `${league}-${round}`, home: { id: home, name: home },
    away: { id: away, name: away }, homeGoals: 0, awayGoals: 0 }] });
const attendance = (round, player = 'p1') => round.matches.flatMap(match => [
  { match_id: match.id, player_id: player, team_id: match.home.id, players: { display_name: 'Adam Nowak' } },
  { match_id: match.id, player_id: `p-${match.away.id}`, team_id: match.away.id, players: { display_name: 'Jan Kowalski' } },
]);

test('selects peers from all leagues for the same numbered round', () => {
  const rounds = [source('1st', 20), source('1st', 19), source('1st', 18), source('1st', 17),
    source('3rd', 19), source('3rd', 18), source('3rd', 17), source('3rd', 16)];
  expect(selectFantasySeasonRounds(rounds, 1).map(round => round.id))
    .toEqual(['2026:1st:20', '2026:1st:19', '2026:3rd:19']);
});

test('combines leagues, preserves historical prices and includes players without recent appearances', () => {
  const rounds = [source('1st', 20), source('2nd', 20, 'c', 'd'), source('1st', 19)];
  const catalog = { players: [{ id: 'p1', cost: 14, valuation: { total: 14 } }, { id: 'reserve', cost: 8 }], coverage: { seasons: [2025] } };
  const result = buildFantasySeasonData(rounds, { lineups: rounds.flatMap(round => attendance(round)), events: [] }, catalog, 2026);
  expect(result.rounds.map(round => round.round)).toEqual([19, 20]);
  expect(result.rounds[1].stats.p1.appearance).toBe(2);
  expect(result.players.find(player => player.id === 'p1').cost).toBe(14);
  expect(result.rounds[1].players.some(player => player.id === 'reserve')).toBe(true);
  expect(result.rounds.every(round => round.dataComplete)).toBe(true);
  expect(result.players.find(player => player.id === 'p-b').valuation.partial).toBe(true);
});

test('missing reports never become a complete zero-point result', () => {
  const rounds = [source('1st', 20), source('2nd', 20)];
  const result = buildFantasySeasonData(rounds, { lineups: attendance(rounds[0]), events: [] }, { players: [] }, 2026);
  expect(result.rounds[0].dataComplete).toBe(false);
  expect(result.rounds[0].stats.p1.appearance).toBe(1);
});

test('a pending game in another league prevents a final total for the shared round', () => {
  const rounds = [source('1st', 20)];
  const result = buildFantasySeasonData(rounds, { lineups: attendance(rounds[0]), events: [] }, { players: [] }, 2026,
    [{ league: '2nd', round: 20, status: 'scheduled' }]);
  expect(result.rounds[0].dataComplete).toBe(false);
});

test('a completed status without a confirmed score cannot make an all-league total final', () => {
  const rounds = [source('1st', 20)];
  const result = buildFantasySeasonData(rounds, { lineups: attendance(rounds[0]), events: [] }, { players: [] }, 2026,
    [{ league: '2nd', round: 20, status: 'completed', resultConfirmed: false }]);
  expect(result.rounds[0].dataComplete).toBe(false);
});
