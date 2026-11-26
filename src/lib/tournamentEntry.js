import { simulationNow } from './reviewSimulation';

const CLOSED_STATUSES = new Set(['archived', 'completed', 'finished', 'cancelled']);

const calendarDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};

function warsawDate(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The main entry leads to live play, then the nearest announced tournament,
 * falling back to the latest real archive when neither is available.
 */
export function chooseFeaturedTournament(catalog, now = simulationNow()) {
  const today = warsawDate(now);
  if (!today || !Array.isArray(catalog)) return null;
  const real = catalog.filter(tournament => tournament &&
    !tournament.isDemo && !tournament.isTest && !tournament.isLocalCopy);
  const candidates = real.filter(tournament =>
    !tournament.isImported && !tournament.isPartialArchive &&
    !CLOSED_STATUSES.has(tournament.status));
  const live = candidates.filter(tournament => tournament.status === 'live' ||
    tournament.matches?.some(match => match.status === 'live'));
  if (live.length) {
    return live.slice().sort((a, b) => (calendarDate(b.date) || '').localeCompare(calendarDate(a.date) || ''))[0];
  }
  const upcoming = candidates.filter(tournament => tournament.status === 'upcoming');
  const dated = upcoming.filter(tournament => calendarDate(tournament.date) && tournament.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (dated.length) return dated[0];
  const undated = upcoming.find(tournament => tournament.date == null || tournament.date === '');
  if (undated) return undated;
  const historical = real.filter(tournament => ['archived', 'completed', 'finished'].includes(tournament.status));
  const historicalDate = tournament => calendarDate(tournament.date) ||
    (Number.isInteger(tournament.year) && tournament.year >= 1900 && tournament.year <= 2100 ? `${tournament.year}-00-00` : '');
  return historical.sort((a, b) => historicalDate(b).localeCompare(historicalDate(a)))[0] || null;
}
