import { scoreValue } from './typerEngine';
import { gameStorageKey } from './gameStorage';

export const TYPER_SCHEDULE_STORAGE_KEY = 'mlpn-games-typer-schedule-v1';
export const TYPER_SCHEDULE_CHANGED_EVENT = 'mlpn:local-typer-schedule-changed';
export const REVIEW_TYPER_SCHEDULE_STORAGE_KEY = process.env.REACT_APP_REVIEW_PREVIEW === 'true'
  ? gameStorageKey('typer-schedule-v1') : 'mlpn-preview:typer-schedule-v1';
const LEAGUES = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };
const STATUSES = new Set(['scheduled', 'postponed', 'live', 'completed']);
const STAGES = new Set(['spring', 'autumn']);
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 160 && value.trim() === value;
const integer = (value, min, max) => ['number', 'string'].includes(typeof value)
  && String(value).trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
const sameSeason = (first, second) => integer(first, 2000, 2200) && Number(first) === Number(second);
const signature = config => JSON.stringify([Number(config.season), config.stage, [...config.matchIds].sort(), config.hitMatchId]);

export function isLocalTyperPreview(hostname = typeof window === 'undefined' ? '' : window.location.hostname) {
  return typeof hostname === 'string' && ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname.toLowerCase());
}

export function isReviewTyperPreview() {
  return process.env.REACT_APP_REVIEW_PREVIEW === 'true';
}

export function isTyperPreview() {
  return isReviewTyperPreview() || isLocalTyperPreview();
}

export function emptyTyperSchedule() {
  return { version: 1, rounds: [] };
}

export function cleanTyperSchedule(value) {
  if (value?.version !== 1 || !Array.isArray(value.rounds)) return emptyTyperSchedule();
  const ids = new Set();
  const numbers = new Set();
  const rounds = value.rounds.slice(0, 1000).flatMap(config => {
    if (!config || !validId(config.id) || !integer(config.season, 2000, 2200) || !integer(config.number, 1, 999)
      || ids.has(config.id) || numbers.has(`${Number(config.season)}:${Number(config.number)}`)) return [];
    ids.add(config.id); numbers.add(`${Number(config.season)}:${Number(config.number)}`);
    const originalIds = Array.isArray(config.matchIds) ? config.matchIds : [];
    const uniqueIds = [...new Set(originalIds.filter(validId))];
    const matchIds = uniqueIds.slice(0, 5);
    const stage = STAGES.has(config.stage) ? config.stage : '';
    const hitMatchId = validId(config.hitMatchId) && matchIds.includes(config.hitMatchId) ? config.hitMatchId : '';
    // A malformed six-match or duplicate list must never turn into a published five.
    const validPublished = originalIds.length === 5 && uniqueIds.length === 5 && originalIds.every(validId)
      && !!stage && !!hitMatchId;
    const clean = { id: config.id, season: Number(config.season), number: Number(config.number), stage,
      matchIds, hitMatchId, published: config.published === true && validPublished,
      revision: integer(config.revision, 1, 1000000) ? Number(config.revision) : 1 };
    if (typeof config.lastPublishedSignature === 'string' && config.lastPublishedSignature.length <= 2000) {
      clean.lastPublishedSignature = config.lastPublishedSignature;
    } else if (clean.published) clean.lastPublishedSignature = signature(clean);
    return [clean];
  });
  return { version: 1, rounds };
}

export function getTyperRoundErrors(config, pool = [], { publish = true } = {}) {
  const errors = [];
  if (!integer(config?.season, 2000, 2200)) errors.push('Wybierz sezon.');
  if (!integer(config?.number, 1, 999)) errors.push('Podaj numer kolejki od 1 do 999.');
  if (!STAGES.has(config?.stage)) errors.push('Wybierz rundę wiosenną albo jesienną.');
  const ids = Array.isArray(config?.matchIds) ? config.matchIds : [];
  if (publish && ids.length !== 5) errors.push(`Wybierz dokładnie 5 spotkań (teraz: ${ids.length}/5).`);
  if (!publish && ids.length > 5) errors.push('Możesz wybrać maksymalnie 5 spotkań.');
  if (ids.some(id => !validId(id)) || new Set(ids).size !== ids.length) errors.push('Każde spotkanie może wystąpić w kolejce tylko raz.');
  const validPool = new Map((Array.isArray(pool) ? pool : []).filter(match => match && validId(match.id)).map(match => [match.id, match]));
  if (ids.some(id => !validPool.has(id) || !sameSeason(validPool.get(id).season, config?.season)
    || !STATUSES.has(validPool.get(id).status))) errors.push('Wybrane spotkanie jest niedostępne lub pochodzi z innego sezonu.');
  if (publish && (!validId(config?.hitMatchId) || !ids.includes(config.hitMatchId))) errors.push('Wskaż jeden hit kolejki spośród wybranych 5 spotkań.');
  if (!publish && config?.hitMatchId && !ids.includes(config.hitMatchId)) errors.push('Hit kolejki musi być jednym z wybranych spotkań.');
  return errors;
}

export function saveTyperRound(state, config, pool, { publish = true } = {}) {
  const errors = getTyperRoundErrors(config, pool, { publish });
  if (errors.length) throw new Error(errors.join(' '));
  const clean = cleanTyperSchedule(state);
  const previous = config.id ? clean.rounds.find(round => round.id === config.id) : undefined;
  if (config.id && !validId(config.id)) throw new Error('Nieprawidłowy identyfikator kolejki.');
  if (clean.rounds.some(round => round.id !== previous?.id && sameSeason(round.season, config.season) && round.number === Number(config.number))) {
    throw new Error('Kolejka o tym numerze już istnieje w wybranym sezonie.');
  }
  if (!previous && clean.rounds.length >= 1000) throw new Error('Osiągnięto limit zapisanych kolejek.');
  const next = { id: previous?.id || config.id || `round-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    season: Number(config.season), number: Number(config.number), stage: config.stage,
    matchIds: Array.isArray(config.matchIds) ? [...config.matchIds] : [], hitMatchId: config.hitMatchId || '', published: !!publish,
    revision: previous?.revision || 1 };
  const oldSignature = previous?.lastPublishedSignature || (previous?.published ? signature(previous) : '');
  if (publish) {
    const nextSignature = signature(next);
    if (oldSignature && oldSignature !== nextSignature) next.revision += 1;
    next.lastPublishedSignature = nextSignature;
  } else if (oldSignature) next.lastPublishedSignature = oldSignature;
  return { version: 1, rounds: previous ? clean.rounds.map(round => round.id === previous.id ? next : round) : [...clean.rounds, next] };
}

function isPlaceholder(name) {
  const text = typeof name === 'string' ? name.trim() : '';
  return !text || /^(?:pauza|bye|tbd|tba|wolny los|drużyna \d+|team \d+)(?:\s|$)/i.test(text);
}

export function buildTyperMatchPool(matches = [], fixtures = [], season) {
  if (!integer(season, 2000, 2200)) return [];
  const merged = new Map();
  for (const match of [...fixtures, ...matches]) {
    if (match && validId(match.id)) merged.set(match.id, match);
  }
  return [...merged.values()].flatMap(match => {
    if (!Object.prototype.hasOwnProperty.call(LEAGUES, match.league) || !STATUSES.has(match.status)
      || isPlaceholder(match.home) || isPlaceholder(match.away)) return [];
    if (match.season !== undefined && !sameSeason(match.season, season)) return [];
    const team = side => ({ id: match[`${side}TeamId`] || match[side], name: match[side], logo: match[`${side}LogoUrl`] || '',
      href: `/druzyna/${encodeURIComponent(match[side])}?sezon=${Number(season)}` });
    return [{ id: match.id, season: Number(season), leagueId: match.league, leagueName: LEAGUES[match.league],
      leagueRound: integer(match.round, 1, 999) ? Number(match.round) : null,
      date: match.date || null, time: match.time || '', status: match.status,
      home: team('home'), away: team('away'),
      homeGoals: match.resultConfirmed === false ? null : scoreValue(match.homeGoals),
      awayGoals: match.resultConfirmed === false ? null : scoreValue(match.awayGoals),
      href: `/mecz/${encodeURIComponent(match.id)}?sezon=${Number(season)}` }];
  }).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999'))
    || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}

export function buildOrganizerTyperRounds(state, pool = [], season) {
  const matchesById = new Map(pool.map(match => [match.id, match]));
  return cleanTyperSchedule(state).rounds.filter(config => config.published && sameSeason(config.season, season)
    && getTyperRoundErrors(config, pool).length === 0).map(config => {
    const matches = config.matchIds.map(id => ({ ...matchesById.get(id), isHit: id === config.hitMatchId }));
    return { id: `typer:${config.season}:${config.id}:${config.revision}`, sourceId: config.id,
      revision: config.revision, season: config.season, number: config.number, round: config.number, stage: config.stage,
      label: `Kolejka ${config.number} · ${config.season}`, hitMatchId: config.hitMatchId, matches,
      hasResults: matches.every(match => match.status === 'completed' && scoreValue(match.homeGoals) !== null && scoreValue(match.awayGoals) !== null) };
  }).sort((a, b) => b.number - a.number);
}
