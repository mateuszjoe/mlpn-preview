/** @jest-environment node */
import 'whatwg-fetch';
import { createSimulationFetch } from './simulationFetch';

const origin = 'https://public.supabase.co', date = '2026-10-01';
const matches = [
  { id: 'past', season_id: 's26', season_year: 2026, league_id: 'l1', league_code: '1st', home_team_id: 'A', away_team_id: 'B', home_team_name: 'A', away_team_name: 'B', status: 'completed', match_date: '2026-09-27', round: 14, home_goals: 1, away_goals: 0 },
  { id: 'future', season_id: 's26', season_year: 2026, league_id: 'l1', league_code: '1st', home_team_id: 'A', away_team_id: 'B', home_team_name: 'A', away_team_name: 'B', status: 'completed', match_date: '2026-10-04', round: 15, home_goals: 9, away_goals: 0 },
];
let read, fetchSim;
beforeEach(() => {
  read = jest.fn(async input => {
    const url = new URL(input), table = url.pathname.split('/').pop();
    const data = {
      seasons: [{ id: 's26', year: 2026, status: 'completed', is_current: true }],
      v_matches: matches,
      season_teams: [{ id: 'st', season_id: 's26', league_id: 'l1', team_id: 'A', champion: true, final_position: 1, left_round: null }],
      v_standings: [{ season_id: 's26', league_id: 'l1', team_id: 'A', played: 20, points: 60 }],
      match_events: [{ id: 'e1', match_id: 'past', team_id: 'A', player_id: 'p1', event_type: 'GOAL' }],
      match_lineups: [{ id: 'l1', match_id: 'past', team_id: 'A', player_id: 'p1' }],
      v_top_scorers: [{ season_id: 's26', league_id: 'l1', team_id: 'B', team_name: 'Future club', player_id: 'p1', goals: 20 }],
      player_season_stats: [{ season_id: 's25', league_id: 'l1', team_id: 'A', player_id: 'p1', goals: 30 }, { season_id: 's26', league_id: 'l1', team_id: 'A', player_id: 'p1', goals: 20 }],
      team_players: [
        { id: 'r1', player_id: 'p1', team_id: 'A', league_id: 'l1', season_id: 's26', joined_date: '2026-03-01', left_date: '2026-10-10', teams: { name: 'Original club' } },
        { id: 'r2', player_id: 'p1', team_id: 'B', league_id: 'l1', season_id: 's26', joined_date: '2026-10-10', left_date: null, teams: { name: 'Future club' } },
      ],
    }[table] || [];
    return new Response(JSON.stringify(data), { status: 200 });
  });
  fetchSim = createSimulationFetch({ origin, read, date });
});
const load = async (table, query = '') => (await fetchSim(`${origin}/rest/v1/${table}?${query}`, { method: 'GET' })).json();

test('season status and fixtures reflect October1 instead of completed season', async () => {
  expect(await load('seasons', 'select=id,status')).toEqual([expect.objectContaining({ status: 'active', is_current: true })]);
  const data = await load('v_matches', 'select=id,home_goals');
  expect(data[0]).toMatchObject({ status: 'completed', home_goals: 1 });
  expect(data[1]).toMatchObject({ status: 'scheduled', home_goals: null });
  expect(new URL(read.mock.calls[1][0]).searchParams.get('select')).toContain('season_year');
});

test('tables, rankings, careers and honours use the same snapshot while old seasons stay intact', async () => {
  const [table, ranking, career, teams] = await Promise.all([load('v_standings'), load('v_top_scorers'), load('player_season_stats'), load('season_teams')]);
  expect(table[0]).toMatchObject({ played: 1, points: 3 });
  expect(ranking[0]).toMatchObject({ goals: 1, appearances: 1, team_id: 'A', team_name: 'Original club' });
  expect(career[0].goals).toBe(30);
  expect(career[1].goals).toBe(1);
  expect(teams[0]).toMatchObject({ champion: false, final_position: null });
  expect(read.mock.calls.filter(([url]) => new URL(url).pathname.endsWith('/v_matches'))).toHaveLength(1);
  expect(read.mock.calls.filter(([url]) => new URL(url).pathname.endsWith('/match_events'))).toHaveLength(1);
});

test('future events are excluded before pagination, preserving existing match filters', async () => {
  await load('match_events', 'select=id&match_id=in.(past,future)&offset=1000&limit=1000');
  const call = read.mock.calls.find(([url]) => new URL(url).searchParams.get('offset') === '1000');
  const url = new URL(call[0]);
  expect(url.searchParams.get('match_id')).toBe('in.(past,future)');
  expect(url.searchParams.get('and')).toBe('(match_id.not.in.(future))');
});

test('rosters include players who left after cutoff and exclude later joiners before pagination', async () => {
  const roster = await load('team_players', 'left_date=is.null&select=player_id');
  const request = read.mock.calls.find(([url]) => new URL(url).pathname.endsWith('/team_players') && new URL(url).searchParams.has('and'));
  const url = new URL(request[0]);
  expect(url.searchParams.has('left_date')).toBe(false);
  expect(url.searchParams.get('and')).toContain('joined_date.lt.2026-10-01');
  expect(url.searchParams.get('and')).toContain('season_id.neq.s26');
  expect(url.searchParams.get('and')).toContain('left_date.gte.2026-10-01');
  expect(roster[0].left_date).toBeNull();
});

test('future withdrawal is included before server pagination, while past-season left-round filters retain their meaning', async () => {
  await load('season_teams', 'select=team_id&left_round=is.null');
  const request = read.mock.calls.find(([url]) => new URL(url).pathname.endsWith('/season_teams') && new URL(url).searchParams.has('and'));
  const url = new URL(request[0]);
  expect(url.searchParams.has('left_round')).toBe(false);
  expect(url.searchParams.get('and')).toContain('season_id.eq.s26');
  expect(url.searchParams.get('and')).toContain('league_id.eq.l1,left_round.gt.14');
});

test('snapshot failure rejects rather than showing actual end-of-season totals', async () => {
  read.mockImplementation(async () => new Response('{}', { status: 503 }));
  await expect(load('v_standings')).rejects.toThrow('danych symulacji');
  expect(read.mock.calls.some(([url]) => new URL(url).pathname.endsWith('/v_standings'))).toBe(false);
});

test('news cutoff is applied before the latest-news limit in Warsaw time', async () => {
  await load('news', 'limit=30&order=published_at.desc');
  const url = new URL(read.mock.calls[0][0]);
  expect(url.searchParams.get('published_at')).toBe('lt.2026-10-01T00:00:00+02:00');
  expect(url.searchParams.get('limit')).toBe('30');
});
