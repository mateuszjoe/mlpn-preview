import { fetchGamesMatchReports } from './gamesRepository';
import { publicSupabase } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({ publicSupabase: { from: jest.fn() } }));
let requests, response;
beforeEach(() => {
  requests = [];
  response = () => ({ data: [], error: null });
  publicSupabase.from.mockImplementation(table => {
    const request = { table };
    const builder = {
      select: columns => { request.columns = columns; return builder; },
      in: (column, ids) => { request.column = column; request.ids = ids; return builder; },
      order: column => { request.order = column; return builder; },
      range: (from, to) => { request.range = [from, to]; requests.push(request); return Promise.resolve(response(request)); },
    };
    return builder;
  });
});

test('does no network reads for empty match pack', async () => {
  await expect(fetchGamesMatchReports([])).resolves.toEqual({ events: [], lineups: [] });
  expect(requests).toHaveLength(0);
});

test('filters both reports by requested matches and paginates ordered results', async () => {
  response = ({ table, range }) => ({ data: table === 'match_events' && range[0] === 0
    ? Array.from({ length: 500 }, (_, id) => ({ id })) : [{ id: 'tail' }], error: null });
  const result = await fetchGamesMatchReports(['m', 'm']);
  expect(result.events).toHaveLength(501);
  expect(result.lineups).toHaveLength(1);
  expect(requests.every(item => item.ids.join() === 'm' && item.order === 'id')).toBe(true);
  expect(requests.find(item => item.range[0] === 500).range).toEqual([500, 999]);
});

test('database error propagates instead of inventing empty stats', async () => {
  const error = { message: 'offline' };
  response = () => ({ data: null, error });
  await expect(fetchGamesMatchReports(['m'])).rejects.toBe(error);
});

test('large packs are split into bounded queries', async () => {
  await fetchGamesMatchReports(Array.from({ length: 65 }, (_, index) => String(index)));
  expect(requests).toHaveLength(4);
  expect(requests.every(item => item.ids.length <= 60)).toBe(true);
});
