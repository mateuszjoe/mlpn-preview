import { fetchSeasonConfig, fetchTopRed, fetchPlayerProfile, fetchAllMatches } from './supabaseQueries';
import { publicSupabase } from '../lib/supabase';
import { fetchPlayerAppearances } from './playerAppearancesService';

jest.mock('../lib/supabase', () => ({ publicSupabase: { from: jest.fn() } }));
jest.mock('./playerAppearancesService', () => ({ fetchPlayerAppearances: jest.fn() }));

let responses, requests;

beforeEach(() => {
  responses = {};
  requests = [];
  fetchPlayerAppearances.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  publicSupabase.from.mockReset().mockImplementation(table => {
    const request = { table, filters: [] };
    requests.push(request);
    const builder = {
      select: () => builder,
      eq: (column, value) => { request.filters.push([column, value]); return builder; },
      gt: () => builder,
      order: () => builder,
      single: () => builder,
      then: (resolve, reject) => Promise.resolve(responses[table]).then(resolve, reject),
    };
    return builder;
  });
});

afterEach(() => { jest.restoreAllMocks(); });

test('a failed season lookup is an error, not a fabricated 18-round season', async () => {
  const error = { message: 'connection failed' };
  responses.seasons = { data: null, error };
  await expect(fetchSeasonConfig(2026)).rejects.toBe(error);
  expect(requests.map(request => request.table)).toEqual(['seasons']);
});

test('a failed fixture query is an error, not a season with no matches', async () => {
  const error = { message: 'fixture request failed' };
  responses.seasons = { data: { id: 'season', status: 'active' }, error: null };
  responses.v_matches = { data: null, error };
  await expect(fetchSeasonConfig(2026)).rejects.toBe(error);
});

test('an actually empty season still returns a valid empty configuration', async () => {
  responses.seasons = { data: { id: 'season', status: 'active' }, error: null };
  responses.v_matches = { data: [], error: null };
  await expect(fetchSeasonConfig(2026)).resolves.toEqual({
    currentRound: 1, playedRounds: 0, totalRounds: 0, totalRoundsByLeague: {}, playedRoundsByLeague: {},
  });
});

test('the next chronological match sets the current round, not a later postponed spring fixture', async () => {
  jest.spyOn(require('../lib/reviewSimulation'), 'simulationDateKey').mockReturnValue('2026-10-01');
  responses.seasons = { data: { id: 'season', status: 'active' }, error: null };
  responses.v_matches = { data: [
    { round: 7, status: 'scheduled', match_date: '2026-10-20', match_time: '18:00', league_code: '1st' },
    { round: 22, status: 'completed', match_date: '2026-09-25', league_code: '3rd' },
    { round: 15, status: 'scheduled', match_date: '2026-10-03', match_time: '16:00', league_code: '2nd' },
    { round: 18, status: 'scheduled', match_date: '2026-10-03', match_time: '14:30', league_code: '3rd' },
  ], error: null };
  await expect(fetchSeasonConfig(2026)).resolves.toMatchObject({ currentRound: 18 });
});

test('red-card ranking falls back to player statistics for the requested season when the view is missing', async () => {
  responses.v_top_red_cards = { data: null, error: { message: 'missing view' } };
  responses.player_season_stats = { data: [{
    player_id: 'player', red_cards: 2, yellow_cards: 5,
    players: { display_name: 'Jan Kowalski' }, teams: { name: 'Zespół' }, leagues: { code: '1' },
  }], error: null };
  await expect(fetchTopRed(2025)).resolves.toEqual([{
    playerId: 'player', name: 'Jan Kowalski', team: 'Zespół', league: '1', red: 2, yellow: 5,
  }]);
  expect(requests[1].filters).toContainEqual(['seasons.year', 2025]);
});

test('a failed red-card fallback propagates the error instead of overwriting good cached rankings with an empty list', async () => {
  const error = { message: 'fallback connection failed' };
  responses.v_top_red_cards = { data: null, error: { message: 'missing view' } };
  responses.player_season_stats = { data: null, error };
  await expect(fetchTopRed(2026)).rejects.toBe(error);
});

test('Filipowicz profile and appearance list share three matches and two goals instead of the stale two appearances', async () => {
  responses.players = { data: { id: 'player', display_name: 'Filipowicz a' } };
  responses.player_season_stats = { data: [{ season_id: 's26', league_id: 'l3', team_id: 'alk', seasons: { year: 2026 }, leagues: { code: '3rd', name: 'III Liga' }, teams: { name: 'AL-Komat' }, appearances: 2, goals: 2 }] };
  responses.team_players = { data: [] };
  const matches = [0,1,2].map(i => ({ id: 'match-'+i, season: 2026, seasonId: 's26', leagueId: 'l3', leagueCode: '3rd', league: 'III Liga', teamId: 'alk', homeTeamId: 'alk', home: 'AL-Komat', goals: i < 2 ? 1 : 0, assists: 0, yellowCards: 0, redCards: 0 }));
  fetchPlayerAppearances.mockResolvedValue(matches);
  const profile = await fetchPlayerProfile('player');
  expect(profile.career).toHaveLength(1);
  expect(profile.career[0]).toMatchObject({ appearances: 3, goals: 2, assists: 0, yellowCards: 0, redCards: 0 });
  expect(profile.appearancesBySeason[2026]).toBe(matches);
  expect(fetchPlayerAppearances).toHaveBeenCalledWith('player', 2026);
});

test('a recorded appearance adds a missing 2026 summary', async () => {
  responses.players = { data: { id: 'player' } };
  responses.player_season_stats = { data: [] };
  responses.team_players = { data: [] };
  fetchPlayerAppearances.mockResolvedValue([{ id: 'match', season: 2026, teamId: 'alk', homeTeamId: 'alk', home: 'AL-Komat', goals: 0, assists: 0, yellowCards: 0, redCards: 0 }]);
  const profile = await fetchPlayerProfile('player');
  expect(profile.career).toHaveLength(1);
  expect(profile.career[0]).toMatchObject({ season: 2026, team: 'AL-Komat', appearances: 1, goals: 0 });
});

test('failure to load recorded matches cannot present stale or zeroed totals as valid', async () => {
  responses.players = { data: { id: 'player' } };
  responses.player_season_stats = { data: [] };
  responses.team_players = { data: [] };
  fetchPlayerAppearances.mockRejectedValue(new Error('Recorded matches unavailable'));
  await expect(fetchPlayerProfile('player')).rejects.toThrow('Recorded matches unavailable');
});

test('match records retain their season and distinguish an actual 0:0 from missing completed scores', async () => {
  const row = { league_code: '1st', home_team_name: 'Gospodarze', away_team_name: 'Goście', status: 'completed' };
  responses.v_matches = { data: [
    { ...row, id: 'draw', home_goals: 0, away_goals: 0 },
    { ...row, id: 'missing-home', home_goals: null, away_goals: 2 },
    { ...row, id: 'missing-away', home_goals: 2, away_goals: null },
    { ...row, id: 'upcoming', status: 'scheduled', home_goals: 0, away_goals: 0 },
  ], error: null };
  const { fixtures, matches } = await fetchAllMatches('2026');
  expect(requests[0].filters).toContainEqual(['season_year', '2026']);
  expect(fixtures.map(match => match.season)).toEqual([2026, 2026, 2026, 2026]);
  expect(fixtures.map(match => match.resultConfirmed)).toEqual([true, false, false, false]);
  expect(matches.map(match => match.season)).toEqual([2026, 2026, 2026]);
  expect(matches.map(match => match.resultConfirmed)).toEqual([true, false, false]);
  expect(matches[0]).toMatchObject({ homeGoals: 0, awayGoals: 0 });
  // Existing league views keep their previous fallback; consumers can inspect the explicit marker.
  expect(matches[1]).toMatchObject({ homeGoals: 0, awayGoals: 2, resultConfirmed: false });
});

test.each([undefined, '', ' ', false, -1, 1.5, 'bad'])('does not confirm invalid raw score %p', async value => {
  responses.v_matches = { data: [{ id: 'invalid', status: 'completed', home_team_name: 'A', away_team_name: 'B', home_goals: value, away_goals: 0 }], error: null };
  const { matches } = await fetchAllMatches(2025);
  expect(matches[0]).toMatchObject({ season: 2025, resultConfirmed: false });
});
