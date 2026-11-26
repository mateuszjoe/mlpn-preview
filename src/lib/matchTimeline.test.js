import {
  compareTimelineMatches, formatTimelineDate, getMatchTimeline, getTimelineWindow,
  publicMatchDate, publicMatchTime, shiftTimelineDate,
} from './matchTimeline';

const now = new Date('2026-10-01T12:00:00+02:00');
const match = (id, overrides = {}) => ({
  id, season: 2026, league: '1st', round: 20, home: 'A', away: 'B',
  date: '2026-10-03', time: '12:00', status: 'scheduled', ...overrides,
});
const ids = fixtures => fixtures.map(fixture => fixture.id);

test('the next match and following list use kickoffs across leagues, never round numbers', () => {
  const fixtures = [
    match('late-old-round', { round: 2, date: '2026-10-04', time: '09:00' }),
    match('later-same-day', { league: '2nd', round: 5, time: '18:00' }),
    match('first', { league: '3rd', round: 24, time: '10:00' }),
  ];
  const original = [...fixtures];
  const result = getMatchTimeline(fixtures, { now });
  expect(result.featured.id).toBe('first');
  expect(ids(result.next)).toEqual(['later-same-day', 'late-old-round']);
  expect(result.startDate).toBe('2026-10-03');
  expect(fixtures).toEqual(original);
});

test('live games take priority including 0:0 and hidden live dates stay private', () => {
  const hidden = match('live-hidden', { status: 'live', scheduleHidden: true, scheduleDate: '2020-01-01', scheduleTime: '01:00' });
  const result = getMatchTimeline([
    hidden,
    match('upcoming'),
    match('live-visible', { status: 'live', date: '2026-10-01', time: '11:00', homeGoals: 0, awayGoals: 0 }),
  ], { now });
  expect(ids(result.live)).toEqual(['live-visible', 'live-hidden']);
  expect(result.featured.id).toBe('live-visible');
  expect(ids(result.next)).toEqual(['live-hidden', 'upcoming']);
  expect(publicMatchDate(hidden)).toBeNull();
  expect(publicMatchTime(hidden)).toBe('');
  const onlyHiddenLive = getMatchTimeline([hidden, match('next')], { now });
  expect(onlyHiddenLive.featured.id).toBe('live-hidden');
  expect(onlyHiddenLive.startDate).toBe('2026-10-03');
});

test('excludes finished, walkover, cancelled, postponed and stale scheduled fixtures', () => {
  const fixtures = [
    ...['completed', 'finished', 'walkover_home', 'walkover_away', 'cancelled', 'canceled', 'postponed', 'unplayed'].map(status => match(status, { status })),
    match('played', { played: true }),
    match('confirmed', { resultConfirmed: true }),
    match('yesterday', { date: '2026-09-30' }),
    match('past-hour', { date: '2026-10-01', time: '11:59' }),
    match('now', { date: '2026-10-01', time: '12:00', homeGoals: 0, awayGoals: 0 }),
    match('unknown-hour', { date: '2026-10-01', time: '' }),
  ];
  expect(ids(getMatchTimeline(fixtures, { now }).upcoming)).toEqual(['now', 'unknown-hour']);
});

test('uses Warsaw midnight and summer/winter time instead of the browser timezone', () => {
  const summer = getMatchTimeline([
    match('previous-day', { date: '2026-06-30', time: '23:59' }),
    match('summer-past', { date: '2026-07-01', time: '00:29' }),
    match('summer-next', { date: '2026-07-01', time: '00:31' }),
  ], { now: new Date('2026-06-30T22:30:00Z') });
  expect(ids(summer.upcoming)).toEqual(['summer-next']);
  const winter = getMatchTimeline([
    match('winter-past', { date: '2026-11-01', time: '00:29' }),
    match('winter-next', { date: '2026-11-01', time: '00:31' }),
  ], { now: new Date('2026-10-31T23:30:00Z') });
  expect(ids(winter.upcoming)).toEqual(['winter-next']);
});

test('hidden, missing and invalid dates do not displace confirmed future kickoffs', () => {
  const fixtures = [
    match('hidden', { scheduleHidden: true, date: '2026-10-02', scheduleDate: '2026-10-02', scheduleTime: '06:00' }),
    match('missing', { date: null, scheduleDate: '2026-10-02', scheduleTime: '06:00' }),
    match('invalid', { date: '2026-02-30' }),
    match('confirmed', { date: '2026-10-05' }),
  ];
  const result = getMatchTimeline(fixtures, { now });
  expect(result.featured.id).toBe('confirmed');
  expect(ids(result.undated)).toEqual(['hidden', 'invalid', 'missing']);
  expect(result.startDate).toBe('2026-10-05');
  const unknownOnly = getMatchTimeline(fixtures.slice(0, 3), { now });
  expect(unknownOnly.featured).toBeNull();
  expect(unknownOnly.startDate).toBe('2026-10-01');
});

test('unknown time sorts after 23:59 and stored hidden times never affect ordering', () => {
  const fixtures = [
    match('unknown', { time: '', scheduleTime: '01:00' }),
    match('late', { time: '23:59' }),
    match('invalid-hour', { time: '24:00' }),
    match('early', { time: '9:00:00' }),
  ];
  expect(ids(getMatchTimeline(fixtures, { now }).upcoming)).toEqual(['early', 'late', 'invalid-hour', 'unknown']);
  expect(publicMatchTime(fixtures[3])).toBe('09:00');
  expect(publicMatchTime(match('invalid', { time: '12:60' }))).toBe('');
});

test('tie order is deterministic, ignores rounds, and excludes other seasons', () => {
  const fixtures = [match('b', { round: 1 }), match('a', { round: 22 }), match('old-season', { season: 2025 })];
  expect(ids(getMatchTimeline(fixtures, { now, season: '2026' }).upcoming)).toEqual(['a', 'b']);
  expect(ids([...fixtures].reverse().filter(fixture => fixture.season === 2026).sort(compareTimelineMatches))).toEqual(['a', 'b']);
  expect(getMatchTimeline([null, {}, undefined], { now }).featured).toBeNull();
});

test('the five-day window includes empty calendar days and results but not a sixth day', () => {
  const result = getTimelineWindow([
    match('last-day', { date: '2026-10-07' }),
    match('outside', { date: '2026-10-08' }),
    match('before', { date: '2026-10-02' }),
    match('finished', { status: 'completed' }),
    match('walkover', { status: 'walkover_home', date: '2026-10-05' }),
    match('cancelled', { status: 'cancelled' }),
    match('postponed', { status: 'postponed' }),
  ], { startDate: '2026-10-03', now });
  expect(result.days.map(day => day.date)).toEqual(['2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07']);
  expect(result.days.map(day => ids(day.matches))).toEqual([['finished'], [], ['walkover'], [], ['last-day']]);
});

test('window season/league filters also apply to undated matches and never expose hidden dates', () => {
  const result = getTimelineWindow([
    match('correct'),
    match('other-league', { league: '2nd' }),
    match('other-season', { season: 2025 }),
    match('hidden', { scheduleHidden: true, scheduleDate: '2026-10-03' }),
    match('hidden-other-league', { scheduleHidden: true, league: '3rd' }),
    match('hidden-other-season', { scheduleHidden: true, season: 2025 }),
    match('live-undated', { status: 'live', date: null }),
  ], { startDate: '2026-10-03', league: '1st', season: 2026, now });
  expect(ids(result.days.flatMap(day => day.matches))).toEqual(['correct']);
  expect(ids(result.undated)).toEqual(['hidden', 'live-undated']);
});

test('calendar navigation crosses DST, month and year boundaries without skipping days', () => {
  expect(shiftTimelineDate('2026-10-24', 2)).toBe('2026-10-26');
  expect(shiftTimelineDate('2026-12-30', 5)).toBe('2027-01-04');
  expect(shiftTimelineDate('2026-03-01', -1)).toBe('2026-02-28');
  expect(shiftTimelineDate('2024-02-28', 1)).toBe('2024-02-29');
  expect(shiftTimelineDate('2026-02-30', 1)).toBeNull();
  expect(formatTimelineDate('2026-10-03', { short: true })).toBe('SOB, 03.10');
  expect(formatTimelineDate('2026-10-04', { short: true })).toBe('NIE, 04.10');
  expect(formatTimelineDate(null)).toBe('Termin wkrótce');
});
