import { buildActiveSeasonDirectory, normalizeSearchText, searchActiveSeasonDirectory } from './activeSeasonSearch';

const team = (id, name, rest = {}) => ({ id: `entry-${id}`, team_id: id, seasons: { year: 2026 },
  teams: { id, name, abbreviation: 'MLPN' }, leagues: { code: '1st' }, ...rest });
const player = (id, teamId, first, last, rest = {}) => ({ id: `roster-${id}`, player_id: id, team_id: teamId,
  seasons: { year: 2026 }, players: { first_name: first, last_name: last, display_name: `${first} ${last}` }, ...rest });

test('only the selected current-season registered teams and their active rosters can enter search', () => {
  const result = buildActiveSeasonDirectory(2026,
    [team('active', 'Al Mar Wołomin'), team('withdrawn', 'Wycofani', { left_round: 9 }),
      team('old', 'Dziadki', { seasons: { year: 2009 } }), team('placeholder', 'Wolne miejsce')],
    [player('ok', 'active', 'Łukasz', 'Żółć'), player('left', 'active', 'Adam', 'Były', { left_date: '2026-02-03' }),
      player('historic', 'active', 'Jan', 'Historia', { seasons: { year: 2025 } }),
      player('withdrawn-player', 'withdrawn', 'Jan', 'Wycofany'), player('unregistered', 'other', 'Jan', 'Obcy')]);
  expect(result.teams.map(item => item.name)).toEqual(['Al Mar Wołomin']);
  expect(result.players.map(item => item.name)).toEqual(['Łukasz Żółć']);
  expect(result.players[0]).toMatchObject({ id: 'ok', teamName: 'Al Mar Wołomin', season: 2026 });
});

test('a player with two registered teams appears once and can be found through either team', () => {
  const result = buildActiveSeasonDirectory(2026, [team('a', 'Biali'), team('b', 'Zieloni')],
    [player('p', 'a', 'Łukasz', 'Żółć'), player('p', 'b', 'Łukasz', 'Żółć'), player('p', 'a', 'Łukasz', 'Żółć')]);
  expect(result.players).toHaveLength(1);
  expect(result.players[0].teams).toHaveLength(2);
  expect(searchActiveSeasonDirectory(result, 'zieloni').map(item => item.type)).toEqual(['team', 'player']);
});

test('search handles Polish diacritics, first names, surnames and reversed word order', () => {
  expect(normalizeSearchText('  ŁUKASZ  ŻÓŁĆ ')).toBe('lukasz zolc');
  const result = buildActiveSeasonDirectory(2026, [team('a', 'Sportowe Zakapiory')],
    [player('p', 'a', 'Łukasz', 'Żółć')]);
  for (const query of ['lukasz', 'zolc', 'żółć Łukasz', 'lukasz sportowe']) {
    expect(searchActiveSeasonDirectory(result, query).map(item => item.id)).toEqual(['p']);
  }
  expect(searchActiveSeasonDirectory(result, 'ł')).toEqual([]);
  expect(searchActiveSeasonDirectory(result, 'nieznany')).toEqual([]);
});
