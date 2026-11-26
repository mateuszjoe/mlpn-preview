import { fetchPlayerAppearances } from './playerAppearancesService';
import { publicSupabase } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({ publicSupabase: { from: jest.fn() } }));
let requests, rows, failure;
beforeEach(() => {
  requests = []; rows = { match_lineups: [], match_events: [] }; failure = null;
  publicSupabase.from.mockImplementation(table => {
    const request = { table, filters: [] }; requests.push(request);
    const builder = {
      select: value => { request.select = value; return builder; },
      eq: (key, value) => { request.filters.push([key, value]); return builder; },
      in: () => builder, or: value => { request.or = value; return builder; }, order: () => builder,
      range: (from, to) => { request.range = [from, to]; return builder; },
      then: (resolve, reject) => Promise.resolve({ data: rows[table].slice(request.range[0], request.range[1] + 1), error: failure }).then(resolve, reject),
    };
    return builder;
  });
});

test('requests the selected season on both sources and includes scorer and assister', async () => {
  await fetchPlayerAppearances('player', 2026);
  expect(requests).toHaveLength(2);
  requests.forEach(request => expect(request.filters).toContainEqual(['matches.seasons.year', 2026]));
  expect(requests[0].filters).toContainEqual(['player_id', 'player']);
  expect(requests[1].or).toBe('player_id.eq.player,assist_player_id.eq.player');
  expect(requests[0].select).toContain('seasons!inner(year)');
});

test('does not truncate a prolific player at the API page limit', async () => {
  rows.match_events = Array.from({ length: 1001 }, (_,i) => ({ id: `event-${i}`, player_id: 'player', team_id: 'home', event_type: 'GOAL', matches: {
    id: `match-${i}`, status: 'completed', home_team_id: 'home', away_team_id: 'away', seasons: { year: 2026 },
  } }));
  const result = await fetchPlayerAppearances('player', 2026);
  expect(result).toHaveLength(1001);
  expect(requests.filter(r => r.table === 'match_events').map(r => r.range)).toEqual([[0, 999], [1000, 1999]]);
});

test('a database failure is not reported as an empty appearance list', async () => {
  failure = { message: 'Network unavailable' };
  await expect(fetchPlayerAppearances('player', 2026)).rejects.toBe(failure);
});
