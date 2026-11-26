import { fetchFantasyCatalog } from './fantasyCatalog';
import { publicSupabase } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({ publicSupabase: { from: jest.fn() } }));
let requests, response;
const roster = { id: 'r', player_id: 'p', team_id: 'c', seasons: { year: 2026 }, leagues: { code: '3rd' },
  players: { display_name: 'Adam Żak', last_name: 'Żak' }, teams: { name: 'FC Faworyt' } };
beforeEach(() => {
  requests = [];
  response = request => ({ data: request.table === 'team_players' ? [roster] : [], error: null });
  publicSupabase.from.mockImplementation(table => {
    const request = { table, filters: [] };
    const builder = { select: columns => { request.columns = columns; return builder; },
      order: column => { request.order = column; return builder; },
      range: (from, to) => { request.range = [from, to]; requests.push(request); return Promise.resolve(response(request)); } };
    ['eq', 'is', 'gte', 'lt'].forEach(method => { builder[method] = (...args) => { request.filters.push([method, ...args]); return builder; }; });
    return builder;
  });
});

test('reads the full public roster and paginated historical aggregates, never events or private fields', async () => {
  const result = await fetchFantasyCatalog(2026);
  expect(result.players).toHaveLength(1);
  expect(result.players[0]).toMatchObject({ name: 'Adam Żak', cost: 5, logo: '/fc faworyt.png' });
  expect(requests.map(row => row.table)).toEqual(['team_players', 'player_season_stats', 'season_teams']);
  expect(requests[0].filters).toContainEqual(['eq', 'seasons.year', 2026]);
  expect(requests[0].filters).toContainEqual(['is', 'left_date', null]);
  requests.slice(1).forEach(request => {
    expect(request.filters).toContainEqual(['gte', 'seasons.year', 2023]);
    expect(request.filters).toContainEqual(['lt', 'seasons.year', 2026]);
  });
  expect(requests.every(request => request.order === 'id' && !/email|phone|birth|private/i.test(request.columns))).toBe(true);
});

test('does not truncate a roster above the API page limit', async () => {
  response = request => ({ data: request.table !== 'team_players' ? [] : request.range[0] === 0
    ? Array.from({ length: 500 }, (_, index) => ({ ...roster, id: `r${index}`, player_id: `p${index}` }))
    : [{ ...roster, player_id: 'tail' }], error: null });
  const result = await fetchFantasyCatalog(2026);
  expect(result.players).toHaveLength(501);
  expect(requests.find(request => request.range[0] === 500).range).toEqual([500, 999]);
});

test('optional unavailable history retains roster with an explicit partial valuation', async () => {
  response = request => request.table === 'team_players' ? { data: [roster], error: null } : { data: null, error: new Error('offline') };
  const result = await fetchFantasyCatalog(2026);
  expect(result.players[0].cost).toBe(5);
  expect(result.coverage.historyUnavailable).toBe(true);
  expect(result.coverage.note).toContain('niepełne');
});

test('roster errors and invalid seasons cannot masquerade as an empty player pool', async () => {
  response = () => ({ data: null, error: new Error('roster offline') });
  await expect(fetchFantasyCatalog(2026)).rejects.toThrow('roster offline');
  requests = [];
  await expect(fetchFantasyCatalog('invalid')).rejects.toThrow('Nieprawidłowy sezon');
  expect(requests).toHaveLength(0);
});
