import { fetchActiveSeasonDirectory } from './activeSeasonDirectory';
import { publicSupabase } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({ publicSupabase: { from: jest.fn() } }));
const team = { id: 'st', team_id: 'club', seasons: { year: 2026 }, leagues: { code: '3rd' }, teams: { id: 'club', name: 'FC Faworyt' } };
const roster = { id: 'roster', player_id: 'player', team_id: 'club', seasons: { year: 2026 }, players: { first_name: 'Adam', last_name: 'Żak', display_name: 'Adam Żak' } };
let requests, response, clock = Date.now();
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(clock += 10 * 60 * 1000);
  requests = [];
  response = request => ({ data: request.table === 'season_teams' ? [team] : [roster], error: null });
  publicSupabase.from.mockImplementation(table => {
    const request = { table, filters: [] };
    const builder = { select: columns => { request.columns = columns; return builder; },
      order: column => { request.order = column; return builder; },
      range: (from, to) => { request.range = [from, to]; requests.push(request); return Promise.resolve(response(request)); } };
    ['eq', 'is'].forEach(method => { builder[method] = (...args) => { request.filters.push([method, ...args]); return builder; }; });
    return builder;
  });
});
afterEach(() => jest.restoreAllMocks());

test('reads minimal public identity data only for the actual season and shares the request with the team picker', async () => {
  const first = fetchActiveSeasonDirectory(2026), second = fetchActiveSeasonDirectory(2026);
  expect(first).toBe(second);
  const directory = await first;
  expect(directory.teams[0]).toMatchObject({ id: 'club', name: 'FC Faworyt', league: '3rd', leagueCode: '3rd', logoUrl: '/fc faworyt.png' });
  expect(directory.players[0].name).toBe('Adam Żak');
  expect(requests.map(item => item.table)).toEqual(['season_teams', 'team_players']);
  requests.forEach(request => {
    expect(request.filters).toContainEqual(['eq', 'seasons.year', 2026]);
    expect(request.order).toBe('id');
    expect(request.columns).not.toMatch(/email|phone|birth|address|city/);
  });
  expect(requests[0].filters).toContainEqual(['is', 'left_round', null]);
  expect(requests[1].filters).toContainEqual(['is', 'left_date', null]);
});

test('does not lose players beyond the first API page', async () => {
  response = request => ({ data: request.table === 'season_teams' ? [team] : request.range[0] === 0
    ? Array.from({ length: 500 }, (_, i) => ({ ...roster, id: `r${i}`, player_id: `p${i}` }))
    : [{ ...roster, id: 'last', player_id: 'last' }], error: null });
  const result = await fetchActiveSeasonDirectory(2026);
  expect(result.players).toHaveLength(501);
  expect(requests.find(request => request.range[0] === 500).range).toEqual([500, 999]);
});

test('a failed read is retryable and invalid season never queries the API', async () => {
  response = () => ({ data: null, error: new Error('offline') });
  await expect(fetchActiveSeasonDirectory(2026)).rejects.toThrow('offline');
  response = request => ({ data: request.table === 'season_teams' ? [team] : [roster], error: null });
  expect((await fetchActiveSeasonDirectory(2026)).players).toHaveLength(1);
  requests = [];
  await expect(fetchActiveSeasonDirectory(null)).rejects.toThrow('Nieprawidłowy');
  expect(requests).toHaveLength(0);
});
