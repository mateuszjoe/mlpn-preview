import { buildPracticeRounds, selectFantasyRounds, buildFantasyData } from './gamesData';
import { gamePath, normalizeGameRoute } from './gamesRoutes';

const match = { id: 'm', league: '1st', round: 20, status: 'completed', home: 'A', away: 'B',
  homeTeamId: 'a', awayTeamId: 'b', homeGoals: 2, awayGoals: 0, date: '2026-11-07' };
const lineup = (id, teamId = 'a', matchId = 'm') => ({ id: `row-${id}`, match_id: matchId, player_id: id, team_id: teamId, players: { display_name: id } });
const event = (id, type = 'GOAL') => ({ id, match_id: 'm', event_type: type, team_id: 'a', player_id: 'p1', players: { display_name: 'p1' } });

test('practice includes only completely resolved rounds and deduplicates matches', () => {
  const fixtures = [match, { ...match, id: 'm2', status: 'scheduled' }];
  expect(buildPracticeRounds([match, match], fixtures)).toEqual([]);
  expect(buildPracticeRounds([match, match], [match])).toHaveLength(1);
  expect(buildPracticeRounds([match, match], [match])[0].matches).toHaveLength(1);
  for (const bad of [{ status: 'live' }, { homeGoals: null }, { awayGoals: -1 }, { round: 0 }, { resultConfirmed: false }]) {
    expect(buildPracticeRounds([{ ...match, ...bad }])).toHaveLength(0);
  }
});

test('walkovers are not offered as matches to predict, and cancelled fixtures do not block a round', () => {
  const rounds = buildPracticeRounds([match, { ...match, id: 'walkover', status: 'walkover_home' }],
    [match, { ...match, id: 'cancelled', status: 'cancelled' }]);
  expect(rounds[0].matches.map(item => item.id)).toEqual(['m']);
});

test('round ids isolate seasons and links preserve team names and season', () => {
  const round = buildPracticeRounds([{ ...match, home: 'A & B' }], [], 2025)[0];
  expect(round.id).toBe('2025:1st:20');
  expect(round.matches[0].home.href).toBe('/druzyna/A%20%26%20B?sezon=2025');
  expect(round.matches[0].href).toBe('/mecz/m?sezon=2025');
  expect(round.stage).toBeNull();
});

test('practice rounds carry verified stage boundaries independently of match dates and completed-round count', () => {
  const fixtures = [
    { ...match, id: 'first-spring', league: '1st', round: 11, date: '2026-11-07' },
    { ...match, id: 'first-autumn', league: '1st', round: 12, date: '2026-07-02' },
    { ...match, id: 'second-spring', league: '2nd', round: 9, date: '2026-09-02' },
    { ...match, id: 'second-autumn', league: '2nd', round: 10, date: '2026-07-03' },
    { ...match, id: 'third-spring', league: '3rd', round: 13, date: '2026-09-26' },
    { ...match, id: 'third-autumn', league: '3rd', round: 14, date: '2026-07-04' },
  ];
  const rounds = buildPracticeRounds(fixtures, fixtures, 2026);
  for (const round of rounds) {
    expect(round.stage).toBe(round.matches[0].id.endsWith('spring') ? 'spring' : 'autumn');
  }
  expect(buildPracticeRounds([fixtures[0]], [fixtures[0]], 2026)[0].stage).toBe('spring');
  expect(buildPracticeRounds([fixtures[3]], [fixtures[3]], 2026)[0].stage).toBe('autumn');
});

test('fantasy sample chooses latest three per league', () => {
  const rounds = buildPracticeRounds(['1st', '2nd', '3rd'].flatMap(league => [1, 2, 3, 4].map(round => ({ ...match, league, round, id: `${league}-${round}` }))));
  const sample = selectFantasyRounds(rounds);
  expect(sample).toHaveLength(9);
  expect(sample.filter(item => item.leagueId === '1st').map(item => item.round)).toEqual([4, 3, 2]);
});

test('fantasy counts recorded goals, assists, cards and unique attendance, not own goals', () => {
  const rounds = buildPracticeRounds([{ ...match, homeGoals: 1, awayGoals: 1 }]);
  const data = buildFantasyData(rounds, {
    lineups: [lineup('p1'), lineup('p1'), lineup('p2', 'b')],
    events: [{ ...event('g'), assist_player_id: 'p3', assist: { display_name: 'p3' } },
      { ...event('own'), is_own_goal: true, assist_player_id: 'p3', assist: { display_name: 'p3' } }, event('y', 'YELLOW_CARD'), event('r', 'RED_CARD')],
  });
  expect(data.rounds[0].stats.p1).toEqual({ goals: 1, assists: 0, yellows: 1, reds: 1, appearance: 1 });
  expect(data.rounds[0].stats.p3).toEqual({ goals: 0, assists: 1, yellows: 0, reds: 0, appearance: 0 });
  expect(data.players.every(player => player.cost >= 6 && player.cost <= 16)).toBe(true);
  expect(data.players.find(player => player.id === 'p2').href).toBe('/zawodnik/p2?sezon=2026');
});

test('wrong clubs, unlinked scorers and goals assigned to the wrong side invalidate the round', () => {
  const rounds = buildPracticeRounds([match]);
  const lineups = [lineup('p1'), lineup('p2', 'b')];
  for (const change of [{ team_id: 'wrong' }, { team_id: 'b' }, { player_id: null }]) {
    expect(buildFantasyData(rounds, { lineups, events: [event('g'), { ...event('g2'), ...change }] }).rounds).toEqual([]);
  }
});

test('a player changing clubs keeps the correct club in each round catalog', () => {
  const rounds = buildPracticeRounds([match, { ...match, id: 'new', league: '2nd', home: 'C', homeTeamId: 'c', homeGoals: 0 }]);
  const result = buildFantasyData(rounds, {
    lineups: [lineup('p1'), lineup('p2', 'b'), lineup('p1', 'c', 'new'), lineup('p2', 'b', 'new')],
    events: [event('g'), event('g2')],
  });
  expect(result.rounds).toHaveLength(2);
  expect(result.rounds.find(item => item.leagueId === '2nd').players.find(player => player.id === 'p1'))
    .toMatchObject({ teamId: 'c', leagueId: '2nd' });
});

test('incomplete goal totals or absent team attendance cannot turn into zero fantasy points', () => {
  const rounds = buildPracticeRounds([match]);
  expect(buildFantasyData(rounds, { lineups: [lineup('p1'), lineup('p2', 'b')], events: [event('g')] })).toEqual({ players: [], rounds: [] });
  expect(buildFantasyData(rounds, { lineups: [lineup('p1')], events: [event('g'), event('g2')] })).toEqual({ players: [], rounds: [] });
});

test('a recorded goalless match is valid for fantasy with both lineups', () => {
  const data = buildFantasyData(buildPracticeRounds([{ ...match, homeGoals: 0 }]), { lineups: [lineup('p1'), lineup('p2', 'b')], events: [] });
  expect(data.rounds).toHaveLength(1);
  expect(data.rounds[0].stats.p1.appearance).toBe(1);
});

test('unlinked attendance cannot silently count as zero appearances', () => {
  const rounds = buildPracticeRounds([{ ...match, homeGoals: 0 }]);
  expect(buildFantasyData(rounds, { events: [], lineups: [lineup('p1'), { ...lineup('p2', 'b'), players: null }] }))
    .toEqual({ players: [], rounds: [] });
});

test('games routes support direct links and safe fallback', () => {
  expect(gamePath('fantasy', 2026)).toBe('/gry/fantasy?sezon=2026');
  expect(gamePath('home')).toBe('/gry');
  expect(normalizeGameRoute('../admin')).toBe('home');
});
