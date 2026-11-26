import { simulationNow } from './reviewSimulation';

const FINISHED = new Set(['completed', 'finished', 'walkover_home', 'walkover_away']);
const WITHOUT_KICKOFF = new Set(['cancelled', 'canceled', 'postponed', 'unplayed']);
const WEEKDAYS = ['NIE', 'PON', 'WT', 'ŚRO', 'CZW', 'PIĄ', 'SOB'];

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function fixtureStatus(fixture) {
  return String(fixture?.status || 'scheduled').trim().toLowerCase();
}

// Public chronology deliberately never uses the stored, potentially hidden schedule.
export function publicMatchDate(fixture) {
  return fixture?.scheduleHidden ? null : validDate(fixture?.date);
}

export function publicMatchTime(fixture) {
  if (fixture?.scheduleHidden || !publicMatchDate(fixture)) return '';
  const value = typeof fixture?.time === 'string' ? fixture.time.trim() : '';
  const parts = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!parts || Number(parts[1]) > 23 || Number(parts[2]) > 59 || Number(parts[3] || 0) > 59) return '';
  return `${parts[1].padStart(2, '0')}:${parts[2]}`;
}

function warsawClock(now) {
  const instant = now instanceof Date ? now : new Date(now);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function inScope(fixture, season, league = 'all') {
  if (!fixture?.id) return false;
  if (season != null && fixture.season != null && String(fixture.season) !== String(season)) return false;
  return !league || league === 'all' || fixture.league === league;
}

export function compareTimelineMatches(left, right) {
  return (publicMatchDate(left) || '9999-12-31').localeCompare(publicMatchDate(right) || '9999-12-31')
    || (publicMatchTime(left) || '24:00').localeCompare(publicMatchTime(right) || '24:00')
    || String(left.league || '').localeCompare(String(right.league || ''), 'pl')
    || String(left.home || '').localeCompare(String(right.home || ''), 'pl')
    || String(left.away || '').localeCompare(String(right.away || ''), 'pl')
    || String(left.id).localeCompare(String(right.id));
}

function isScheduled(fixture) {
  return fixtureStatus(fixture) === 'scheduled' && !fixture.played && !fixture.resultConfirmed;
}

/** Live first, then confirmed future kickoffs across all leagues and rounds. */
export function getMatchTimeline(fixtures, { now = simulationNow(), season } = {}) {
  const clock = warsawClock(now);
  const live = [];
  const upcoming = [];
  const undated = [];

  for (const fixture of fixtures || []) {
    if (!inScope(fixture, season)) continue;
    if (fixtureStatus(fixture) === 'live') {
      live.push(fixture);
      continue;
    }
    if (!isScheduled(fixture)) continue;
    const date = publicMatchDate(fixture);
    if (!date) {
      undated.push(fixture);
      continue;
    }
    const time = publicMatchTime(fixture);
    if (date > clock.date || (date === clock.date && (!time || time >= clock.time))) upcoming.push(fixture);
  }

  live.sort(compareTimelineMatches);
  upcoming.sort(compareTimelineMatches);
  undated.sort(compareTimelineMatches);
  const ordered = [...live, ...upcoming];
  return {
    live, upcoming, undated,
    featured: ordered[0] || null,
    next: ordered.slice(1),
    startDate: ordered.map(publicMatchDate).find(Boolean) || clock.date,
  };
}

export function shiftTimelineDate(date, days) {
  if (!validDate(date) || !Number.isFinite(Number(days))) return null;
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + Math.trunc(Number(days)));
  return shifted.toISOString().slice(0, 10);
}

/** A calendar window includes empty days and results, without exposing hidden dates. */
export function getTimelineWindow(fixtures, { startDate, days = 5, league = 'all', season, now = simulationNow() } = {}) {
  const firstDate = validDate(startDate) || getMatchTimeline(fixtures, { now, season }).startDate;
  const dayCount = Number.isFinite(Number(days)) && Number(days) > 0 ? Math.max(1, Math.min(31, Math.trunc(Number(days)))) : 5;
  const windowDays = Array.from({ length: dayCount }, (_, index) => ({ date: shiftTimelineDate(firstDate, index), matches: [] }));
  const byDate = new Map(windowDays.map(day => [day.date, day]));
  const undated = [];

  for (const fixture of fixtures || []) {
    if (!inScope(fixture, season, league)) continue;
    const status = fixtureStatus(fixture);
    if (WITHOUT_KICKOFF.has(status)) continue;
    if (!['scheduled', 'live'].includes(status) && !FINISHED.has(status) && !fixture.played) continue;
    const date = publicMatchDate(fixture);
    if (date) {
      byDate.get(date)?.matches.push(fixture);
    } else if (status === 'live' || isScheduled(fixture)) {
      undated.push(fixture);
    }
  }

  windowDays.forEach(day => day.matches.sort(compareTimelineMatches));
  undated.sort(compareTimelineMatches);
  return { days: windowDays, undated };
}

export function formatTimelineDate(date, { short = false } = {}) {
  if (!validDate(date)) return 'Termin wkrótce';
  const value = new Date(`${date}T12:00:00Z`);
  if (short) return `${WEEKDAYS[value.getUTCDay()]}, ${date.slice(8, 10)}.${date.slice(5, 7)}`;
  return new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(value);
}
