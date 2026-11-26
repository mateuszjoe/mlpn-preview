import { chooseFeaturedTournament } from './tournamentEntry';

const now = new Date('2026-11-25T12:00:00Z');
const tournament = (slug, date, patch = {}) => ({ slug, date, status: 'upcoming', teams: [], matches: [], ...patch });

test('opens the nearest announced tournament rather than catalog order or the latest date', () => {
  const later = tournament('later', '2027-01-10');
  const next = tournament('halinow-2026', '2026-12-20');
  const stale = tournament('stale', '2026-10-20');
  const archive = tournament('archive', '2026-11-25', { status: 'completed' });
  const catalog = [later, archive, stale, next];
  const original = [...catalog];
  expect(chooseFeaturedTournament(catalog, now)).toBe(next);
  expect(catalog).toEqual(original);
});

test('a live tournament takes precedence over upcoming dates', () => {
  const announced = tournament('next', '2026-11-25');
  const live = tournament('live', '2026-11-24', { status: 'live' });
  expect(chooseFeaturedTournament([announced, live], now)).toBe(live);
});

test('live match activity also selects a real tournament before its overall status is changed', () => {
  const active = tournament('active', '2026-11-25', { matches: [{ status: 'live' }] });
  expect(chooseFeaturedTournament([tournament('next', '2026-11-26'), active], now)).toBe(active);
});

test.each([
  { isDemo: true }, { isTest: true }, { isImported: true }, { isPartialArchive: true }, { isLocalCopy: true },
  { status: 'archived' }, { status: 'completed' }, { status: 'finished' }, { status: 'cancelled' },
])('test/archive data cannot override a real upcoming tournament: %j', patch => {
  const hidden = tournament('hidden', '2026-11-25', { status: 'live', matches: [{ status: 'live' }], ...patch });
  const next = tournament('next', '2026-12-20');
  expect(chooseFeaturedTournament([hidden, next], now)).toBe(next);
});

test('today is determined in Warsaw, including the evening UTC date boundary', () => {
  const yesterday = tournament('yesterday', '2026-11-25');
  const today = tournament('today', '2026-11-26');
  expect(chooseFeaturedTournament([yesterday, today], new Date('2026-11-25T23:30:00Z'))).toBe(today);
  expect(chooseFeaturedTournament([yesterday], new Date('2026-11-25T23:30:00Z'))).toBeNull();
});

test('Warsaw summer time is respected rather than a fixed UTC offset', () => {
  const yesterday = tournament('yesterday', '2026-06-15');
  const today = tournament('today', '2026-06-16');
  expect(chooseFeaturedTournament([yesterday, today], new Date('2026-06-15T22:30:00Z'))).toBe(today);
});

test('an undated announcement is a fallback after dated future tournaments', () => {
  const undated = tournament('undated', null);
  const next = tournament('next', '2026-12-20');
  expect(chooseFeaturedTournament([undated, next], now)).toBe(next);
  expect(chooseFeaturedTournament([tournament('stale', '2026-11-24'), undated], now)).toBe(undated);
});

test('invalid dates, closed tournaments and empty catalogs do not invent an active tournament', () => {
  expect(chooseFeaturedTournament([], now)).toBeNull();
  expect(chooseFeaturedTournament(null, now)).toBeNull();
  expect(chooseFeaturedTournament([null, tournament('old', '2026-02-30'), tournament('invalid', 'no-date')], now)).toBeNull();
  expect(chooseFeaturedTournament([tournament('future', '2026-12-20')], new Date('invalid'))).toBeNull();
});

test('selects the most recent dated live edition when multiple statuses remain live', () => {
  const current = tournament('current', '2026-11-25', { status: 'live' });
  expect(chooseFeaturedTournament([
    tournament('undated', null, { status: 'live' }), tournament('old', '2026-11-20', { status: 'live' }), current,
  ], now)).toBe(current);
});

test('without live play or announcements opens the most recent real completed edition', () => {
  const recent = tournament('last', '2026-10-10', { status: 'completed' });
  expect(chooseFeaturedTournament([
    tournament('old', '2025-12-20', { status: 'archived', isImported: true }),
    tournament('cancelled', '2026-11-25', { status: 'cancelled' }),
    tournament('test', '2026-11-24', { status: 'completed', isDemo: true }),
    tournament('copy', '2026-11-23', { status: 'completed', isLocalCopy: true }),
    tournament('stale', '2026-11-20'), recent,
  ], now)).toBe(recent);
});

test('an imported or partial archive can be the latest edition and unknown dates use the verified year', () => {
  const partial = tournament('cup-2026', null, { year: 2026, status: 'archived', isPartialArchive: true });
  const imported = tournament('cup-2025', '2025-12-20', { status: 'archived', isImported: true });
  expect(chooseFeaturedTournament([imported, partial], now)).toBe(partial);
  expect(chooseFeaturedTournament([imported], now)).toBe(imported);
});

test('a real forthcoming event takes precedence over an archive with a newer year', () => {
  const next = tournament('next', '2026-12-20');
  expect(chooseFeaturedTournament([tournament('archive', null, { year: 2027, status: 'archived' }), next], now)).toBe(next);
});
