import { LEAGUE_STAGES, getLeagueStage } from './leagueStages';

test.each([
  ['1st', 1, 'spring'], ['1st', 11, 'spring'], ['1st', 12, 'autumn'], ['1st', 20, 'autumn'],
  ['2nd', 1, 'spring'], ['2nd', 9, 'spring'], ['2nd', 10, 'autumn'], ['2nd', 20, 'autumn'],
  ['3rd', 1, 'spring'], ['3rd', 13, 'spring'], ['3rd', 14, 'autumn'], ['3rd', 26, 'autumn'],
])('uses the verified 2026 boundary for %s K%i', (league, matchday, stage) => {
  expect(getLeagueStage(2026, league, matchday)).toBe(stage);
  expect(getLeagueStage('2026', league, String(matchday))).toBe(stage);
});

test.each([null, undefined, '', 0, -1, 1.5, 'bad', true, {}, [], 21])('rejects invalid or out-of-range I-league matchday %p', matchday => {
  expect(getLeagueStage(2026, '1st', matchday)).toBeNull();
});

test('unknown seasons and leagues are not guessed from the current season', () => {
  expect(getLeagueStage(2025, '1st', 11)).toBeNull();
  expect(getLeagueStage(2027, '3rd', 14)).toBeNull();
  expect(getLeagueStage(2026, 'missing', 1)).toBeNull();
  expect(getLeagueStage(2026, '__proto__', 1)).toBeNull();
  expect(getLeagueStage(2026, '2nd', 21)).toBeNull();
  expect(getLeagueStage(2026, '3rd', 27)).toBeNull();
  expect(LEAGUE_STAGES.map(stage => stage.id)).toEqual(['spring', 'autumn']);
});
