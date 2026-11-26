import { compareFixturesChronologically } from './fixtureChronology';
import { simulationNow } from './reviewSimulation';

export function normalizeTeamSearch(value) {
  return String(value || '').toLocaleLowerCase('pl').replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function warsawClock(now = simulationNow()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function belongsToTeam(fixture, team) {
  if (fixture.homeTeamId || fixture.awayTeamId) {
    return String(fixture.homeTeamId) === String(team.id) || String(fixture.awayTeamId) === String(team.id);
  }
  return fixture.home === team.name || fixture.away === team.name;
}

export function nextTeamMatch(fixtures, team, season, now = simulationNow()) {
  if (!team?.id) return null;
  const clock = warsawClock(now);
  return (fixtures || []).filter(fixture => {
    if (!fixture?.id || !belongsToTeam(fixture, team)) return false;
    if (season && fixture.season && Number(fixture.season) !== Number(season)) return false;
    const status = String(fixture.status || 'scheduled').toLowerCase();
    if (fixture.played || !['live', 'scheduled'].includes(status)) return false;
    if (status === 'live') return true;
    const date = fixture.date || fixture.scheduleDate;
    if (!date) return true;
    if (date < clock.date) return false;
    const time = fixture.time || fixture.scheduleTime;
    return date > clock.date || !time || time.slice(0, 5) >= clock.time;
  }).sort((left, right) => {
    const liveDifference = Number(right.status === 'live') - Number(left.status === 'live');
    return liveDifference || compareFixturesChronologically(left, right);
  })[0] || null;
}

export function teamMatchOpponent(fixture, team) {
  if (!fixture || !team) return '';
  const isHome = fixture.homeTeamId
    ? String(fixture.homeTeamId) === String(team.id)
    : fixture.home === team.name;
  return isHome ? fixture.away : fixture.home;
}

export function teamMatchWhen(fixture, now = simulationNow()) {
  if (!fixture || fixture.scheduleHidden || !fixture.date) return 'Termin wkrótce';
  const [year, month, day] = String(fixture.date).split('-');
  const currentYear = warsawClock(now).date.slice(0, 4);
  const date = `${day}.${month}${year !== currentYear ? `.${year}` : ''}`;
  const weekday = ['NIE', 'PON', 'WT', 'ŚRO', 'CZW', 'PIĄ', 'SOB'][new Date(`${year}-${month}-${day}T12:00:00Z`).getUTCDay()];
  return `${weekday ? `${weekday}, ` : ''}${date} · ${fixture.time ? fixture.time.slice(0, 5) : 'godzina wkrótce'}`;
}
