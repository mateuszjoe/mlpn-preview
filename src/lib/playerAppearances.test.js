import { buildPlayerAppearances, reconcilePlayerCareer } from './playerAppearances';

const match = (id, date = '2026-10-19', status = 'completed') => ({
  id, status, match_date: date, match_time: '19:30:00', round: 22,
  home_team_id: 'home', away_team_id: 'away', home_goals: 0, away_goals: 5,
  home: { name: 'Sami Swoi FC' }, away: { name: 'AL-Komat' },
  seasons: { year: 2026 }, leagues: { name: 'III Liga', code: '3rd' },
});
const lineup = (id, date, status) => ({ match_id: id, team_id: 'away', matches: match(id, date, status) });
const event = (id, type, extra = {}) => ({ id, match_id: 'one', team_id: 'away', player_id: 'player',
  event_type: type, matches: match('one'), ...extra });

test('includes a goalless appearance and sorts by date, not round', () => {
  const rows = buildPlayerAppearances('player', [lineup('one'), lineup('two', '2026-11-14'), lineup('three', '2026-10-24')], []);
  expect(rows.map(row => row.id)).toEqual(['two', 'three', 'one']);
  expect(rows[0]).toMatchObject({ goals: 0, assists: 0, inLineup: true, teamId: 'away', season: 2026 });
});

test('combines attendance, scorer, assist and cards into one appearance', () => {
  const rows = buildPlayerAppearances('player', [lineup('one'), lineup('one')], [
    event('g', 'GOAL'), event('a', 'GOAL', { player_id: 'other', assist_player_id: 'player' }),
    event('y', 'YELLOW_CARD'), event('r', 'RED_CARD'), event('g', 'GOAL'),
  ]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ goals: 1, assists: 1, yellowCards: 1, redCards: 1 });
});

test('own goals are separate and cannot award an assist', () => {
  const rows = buildPlayerAppearances('player', [], [event('og', 'GOAL', { is_own_goal: true, assist_player_id: 'player' })]);
  expect(rows[0]).toMatchObject({ ownGoals: 1, goals: 0, assists: 0, inLineup: false });
});

test('event-only historical appearances retain both teams and evidence label', () => {
  const [row] = buildPlayerAppearances('player', [], [event('a', 'GOAL', { player_id: 'other', assist_player_id: 'player' })]);
  expect(row).toMatchObject({ home: 'Sami Swoi FC', away: 'AL-Komat', inLineup: false, assists: 1 });
});

test('scheduled, live and cancelled matches are not appearances', () => {
  expect(buildPlayerAppearances('player', ['scheduled', 'live', 'cancelled'].map(status => lineup(status, undefined, status)), [])).toEqual([]);
});

test('a walkover is included only when an actual participation record exists', () => {
  const [row] = buildPlayerAppearances('player', [lineup('walk', undefined, 'walkover_home')], []);
  expect(row.status).toBe('walkover_home');
  expect(buildPlayerAppearances('player', [], [])).toEqual([]);
});

test('ignores unrelated events and invalid teams', () => {
  expect(buildPlayerAppearances('player', [{ ...lineup('one'), team_id: 'unrelated' }], [event('g', 'GOAL', { player_id: 'other' })])).toEqual([]);
});

test('replaces all stale 2026 counters using recorded matches and leaves historical imports intact', () => {
  const old = { season: 2025, team: 'AL-Komat', appearances: 18, goals: 9, assists: 5, yellowCards: 3, redCards: 1 };
  const stale = { season: 2026, teamId: 'away', team: 'AL-Komat', leagueCode: '3rd', appearances: 2, goals: 99, assists: 99, yellowCards: 99, redCards: 99 };
  const rows = buildPlayerAppearances('player', [lineup('one'), lineup('two'), lineup('three')], [
    event('g1', 'GOAL'), event('g2', 'GOAL', { matches: match('two') }),
    event('a', 'GOAL', { player_id: 'other', assist_player_id: 'player' }),
    event('og', 'GOAL', { is_own_goal: true }), event('y', 'YELLOW_CARD'), event('r', 'RED_CARD'),
  ]);
  const result = reconcilePlayerCareer([old, stale], rows);
  expect(result.find(r => r.season === 2025)).toBe(old);
  expect(result.find(r => r.season === 2026)).toMatchObject({ appearances: 3, goals: 2, assists: 1, yellowCards: 1, redCards: 1 });
  expect(stale.goals).toBe(99);
});

test('creates missing team and league rows after a transfer without double counting matches', () => {
  const original = buildPlayerAppearances('player', [lineup('one')], [event('g1','GOAL')])[0];
  const transfer = { ...original, id: 'two', teamId: 'home', leagueCode: '2nd' };
  const rows = reconcilePlayerCareer([], [original, original, transfer]);
  expect(rows).toHaveLength(2);
  expect(rows.find(r => r.teamId === 'away')).toMatchObject({ team: 'AL-Komat', appearances: 1, goals: 1, leagueCode: '3rd' });
  expect(rows.find(r => r.teamId === 'home')).toMatchObject({ team: 'Sami Swoi FC', appearances: 1, goals: 1, leagueCode: '2nd' });
});

test('removing the final participation resets stale counters instead of retaining them', () => {
  const [row] = reconcilePlayerCareer([{ season: 2026, teamId: 'away', appearances: 2, goals: 3 }], []);
  expect(row).toMatchObject({ appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0 });
});
