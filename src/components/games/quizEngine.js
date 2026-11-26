import { gameStorageKey } from './gameStorage';
export const QUIZ_STORAGE_KEY = gameStorageKey('mlpn-games-quiz-v2');
export const QUIZ_LENGTH = 5;
export const QUIZ_DURATION_MS = 60_000;

export function emptyQuizState() {
  return { version: 2, players: [{ id: 'local-1', name: 'Ty' }], activePlayerId: 'local-1', attempts: {} };
}

export function shuffleQuizItems(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function seededRandom(seed) {
  let value = Number(seed) >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}

// A season has fixed, disjoint packs. Running out of questions never silently repeats a pack.
export function quizRoundItems(questions, season, number) {
  if (!Number.isInteger(number) || number < 1) return [];
  const random = seededRandom(Number(season));
  const bank = shuffleQuizItems(questions, random);
  const selected = bank.slice((number - 1) * QUIZ_LENGTH, number * QUIZ_LENGTH);
  return selected.length === QUIZ_LENGTH
    ? selected.map(question => ({ id: question.id, options: shuffleQuizItems(question.options, random) })) : [];
}

export const quizAttemptKey = (season, number, playerId) => `${season}:${number}:${playerId}`;
export const getQuizAttempt = (state, season, number, playerId = state.activePlayerId) => state.attempts[quizAttemptKey(season, number, playerId)] || null;

// Preserve the earliest deadline and the furthest completed progress across open tabs.
export function mergeQuizStates(current, incoming) {
  if (!incoming) return current;
  const players = [...current.players];
  incoming.players.forEach(player => { if (!players.some(entry => entry.id === player.id)) players.push(player); });
  const attempts = { ...current.attempts };
  Object.entries(incoming.attempts).forEach(([key, next]) => {
    const previous = attempts[key];
    if (!previous || next.startedAt < previous.startedAt || (next.startedAt === previous.startedAt && (
      (!previous.finished && next.finished) || (previous.finished === next.finished && Object.keys(next.answers).length > Object.keys(previous.answers).length)
    ))) attempts[key] = next;
  });
  const merged = { ...current, players, attempts };
  return JSON.stringify(merged) === JSON.stringify(current) ? current : merged;
}

export function addQuizPlayer(state, name) {
  const trimmed = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 36);
  if (!trimmed || state.players.some(player => player.name.toLocaleLowerCase('pl') === trimmed.toLocaleLowerCase('pl'))) return state;
  const id = `local-${Math.max(...state.players.map(player => Number(player.id.replace('local-', '')) || 0)) + 1}`;
  return { ...state, activePlayerId: id, players: [...state.players, { id, name: trimmed }] };
}

function closeAttempt(attempt, now, reason) {
  return { ...attempt, finished: true, finishedAt: Math.min(now, attempt.deadlineAt), finishReason: reason };
}

export function expireQuiz(state, now = Date.now()) {
  let changed = false;
  const attempts = Object.fromEntries(Object.entries(state.attempts).map(([key, attempt]) => {
    if (!attempt.finished && (now >= attempt.deadlineAt || now < attempt.startedAt)) {
      changed = true;
      return [key, closeAttempt(attempt, now < attempt.startedAt ? attempt.deadlineAt : now, 'time')];
    }
    return [key, attempt];
  }));
  return changed ? { ...state, attempts } : state;
}

export function startQuiz(state, questions, { season = 2026, number = 1, now = Date.now() } = {}) {
  const current = expireQuiz(state, now);
  const key = quizAttemptKey(season, number, current.activePlayerId);
  if (current.attempts[key] || Object.values(current.attempts).some(attempt => attempt.playerId === current.activePlayerId && !attempt.finished)) return current;
  const items = quizRoundItems(questions, season, number);
  if (items.length !== QUIZ_LENGTH) return current;
  return { ...current, attempts: { ...current.attempts, [key]: {
    season, number, playerId: current.activePlayerId, items, answers: {}, index: 0,
    startedAt: now, deadlineAt: now + QUIZ_DURATION_MS, finished: false, finishedAt: null, finishReason: null,
  } } };
}

export function answerQuiz(state, option, { season = 2026, number = 1, questionId, now = Date.now() } = {}) {
  const current = expireQuiz(state, now);
  const key = quizAttemptKey(season, number, current.activePlayerId);
  const attempt = current.attempts[key];
  const item = attempt?.items[attempt.index];
  if (!attempt || attempt.finished || !item || (questionId && item.id !== questionId) || !item.options.includes(option) || Object.hasOwn(attempt.answers, item.id)) return current;
  const answered = { ...attempt, answers: { ...attempt.answers, [item.id]: option } };
  const next = attempt.index === QUIZ_LENGTH - 1 ? closeAttempt(answered, now, 'complete') : { ...answered, index: attempt.index + 1 };
  return { ...current, attempts: { ...current.attempts, [key]: next } };
}

export function quizScore(attempt, questions) {
  if (!attempt) return 0;
  const bank = new Map(questions.map(question => [question.id, question]));
  return attempt.items.reduce((score, item) => score + (bank.has(item.id) && Object.hasOwn(attempt.answers, item.id) && attempt.answers[item.id] === bank.get(item.id).answer ? 1 : 0), 0);
}

export function quizRanking(state, questions, season, number = null) {
  const rows = state.players.map(player => {
    const attempts = Object.values(state.attempts).filter(attempt => attempt.playerId === player.id && attempt.season === season && attempt.finished && (number === null || attempt.number === number));
    return { ...player, points: attempts.reduce((sum, attempt) => sum + quizScore(attempt, questions), 0), played: attempts.length };
  }).filter(player => player.played > 0).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'pl'));
  return rows.map((row, index) => ({ ...row, position: index === 0 || rows[index - 1].points !== row.points ? index + 1 : rows.findIndex(item => item.points === row.points) + 1 }));
}

/** Local practice storage is validated for consistency; competition authority belongs on the server. */
export function parseQuizState(raw, questions, now = Date.now()) {
  if (!raw) return emptyQuizState();
  try {
    const state = JSON.parse(raw);
    if (!state || state.version !== 2 || !Array.isArray(state.players) || state.players.length === 0 ||
      !state.attempts || typeof state.attempts !== 'object' || Array.isArray(state.attempts)) return null;
    if (state.players.some(player => !/^local-\d+$/.test(player?.id) || typeof player.name !== 'string' || !player.name.trim() || player.name.length > 36) ||
      new Set(state.players.map(player => player.id)).size !== state.players.length || !state.players.some(player => player.id === state.activePlayerId)) return null;
    for (const [key, attempt] of Object.entries(state.attempts)) {
      if (!attempt || !Number.isInteger(attempt.season) || !Number.isInteger(attempt.number) || attempt.number < 1 ||
        !state.players.some(player => player.id === attempt.playerId) || key !== quizAttemptKey(attempt.season, attempt.number, attempt.playerId) ||
        !Number.isFinite(attempt.startedAt) || attempt.startedAt < 0 || attempt.deadlineAt !== attempt.startedAt + QUIZ_DURATION_MS ||
        !Number.isInteger(attempt.index) || attempt.index < 0 || attempt.index >= QUIZ_LENGTH || typeof attempt.finished !== 'boolean' ||
        !attempt.answers || typeof attempt.answers !== 'object' || Array.isArray(attempt.answers)) return null;
      const expected = quizRoundItems(questions, attempt.season, attempt.number);
      if (expected.length !== QUIZ_LENGTH || JSON.stringify(expected) !== JSON.stringify(attempt.items)) return null;
      const answerKeys = Object.keys(attempt.answers);
      if (answerKeys.length > QUIZ_LENGTH || answerKeys.some((id, index) => id !== attempt.items[index].id || !attempt.items[index].options.includes(attempt.answers[id]))) return null;
      if (attempt.index !== Math.min(answerKeys.length, QUIZ_LENGTH - 1)) return null;
      if (attempt.finished) {
        if (!['time', 'complete'].includes(attempt.finishReason) || !Number.isFinite(attempt.finishedAt) || attempt.finishedAt < attempt.startedAt || attempt.finishedAt > attempt.deadlineAt ||
          (attempt.finishReason === 'complete' && answerKeys.length !== QUIZ_LENGTH)) return null;
      } else if (answerKeys.length === QUIZ_LENGTH || attempt.finishedAt !== null || attempt.finishReason !== null) return null;
    }
    return expireQuiz(state, now);
  } catch { return null; }
}
