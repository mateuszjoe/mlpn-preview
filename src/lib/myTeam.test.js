import { nextTeamMatch, normalizeTeamSearch, teamMatchOpponent, teamMatchWhen, warsawClock } from './myTeam';

const now = new Date('2026-11-26T18:00:00Z');
const team = { id: 'home', name: 'Al Mar Wołomin' };
const match = (id, extra = {}) => ({ id, season: 2026, status: 'scheduled', homeTeamId: 'home', awayTeamId: 'away', home: team.name, away: 'Rebelianci', date: '2026-11-28', time: '18:30', ...extra });

test('selects the earliest future fixture and ignores stale, finished, cancelled, unplayed and postponed games', () => {
  const candidates = [
    match('late', { date: '2026-12-01' }), match('next'),
    ...['completed', 'walkover_home', 'walkover_away', 'cancelled', 'postponed', 'unplayed'].map(status => match(status, { status, date: '2026-11-27' })),
    match('stale', { date: '2026-11-26', time: '18:59' }), match('yesterday', { date: '2026-11-25' }),
    match('other-season', { season: 2025, date: '2026-11-27' }),
    match('same-name-wrong-id', { homeTeamId: 'another', date: '2026-11-27' }),
  ];
  expect(nextTeamMatch(candidates, team, 2026, now).id).toBe('next');
  expect(nextTeamMatch(candidates.reverse(), team, 2026, now).id).toBe('next');
});

test('live games take priority and away-side membership is matched by team ID', () => {
  const live = match('live', { status: 'live', date: '2026-11-26', time: '18:30', homeTeamId: 'away', awayTeamId: 'home', home: 'Rebelianci', away: team.name });
  expect(nextTeamMatch([match('next'), live], team, 2026, now).id).toBe('live');
  expect(teamMatchOpponent(live, team)).toBe('Rebelianci');
});

test('uses the Warsaw day and time regardless of the browser timezone', () => {
  const beforeMidnightUTC = new Date('2026-11-26T23:20:00Z');
  expect(warsawClock(beforeMidnightUTC)).toEqual({ date: '2026-11-27', time: '00:20' });
  expect(nextTeamMatch([match('expired', { date: '2026-11-26', time: '23:59' }), match('next')], team, 2026, beforeMidnightUTC).id).toBe('next');
});

test('hidden schedule dates can order upcoming fixtures but are never displayed', () => {
  const hidden = match('hidden', { date: null, time: '', scheduleDate: '2026-11-27', scheduleTime: '20:15', scheduleHidden: true });
  expect(nextTeamMatch([match('next'), hidden], team, 2026, now).id).toBe('hidden');
  expect(teamMatchWhen(hidden, now)).toBe('Termin wkrótce');
  expect(teamMatchWhen(match('next'), now)).toBe('SOB, 28.11 · 18:30');
  expect(teamMatchWhen(match('sunday', { date: '2026-10-04', time: '13:40' }), now)).toBe('NIE, 04.10 · 13:40');
  expect(teamMatchWhen(match('wednesday', { date: '2026-10-07' }), now)).toBe('ŚRO, 07.10 · 18:30');
  expect(teamMatchWhen(match('next-year', { date: '2027-01-05', time: '' }), now)).toBe('WT, 05.01.2027 · godzina wkrótce');
});

test('unknown dates follow known dates, and no team or no eligible games gives no match', () => {
  const undated = match('undated', { date: null, time: '' });
  expect(nextTeamMatch([undated, match('known')], team, 2026, now).id).toBe('known');
  expect(nextTeamMatch([undated], team, 2026, now).id).toBe('undated');
  expect(nextTeamMatch([match('known')], null, 2026, now)).toBeNull();
  expect(nextTeamMatch([], team, 2026, now)).toBeNull();
  expect(teamMatchWhen(undated, now)).toBe('Termin wkrótce');
});

test('team lookup ignores accents, including Polish ł', () => {
  expect(normalizeTeamSearch('  ŁÓDŹ Żółwie  ')).toBe('lodz zolwie');
});
