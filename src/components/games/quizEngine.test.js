import { season2026Honours } from '../../data/season2026Honours';
import { quizQuestions } from './quizQuestions';
import {
  addQuizPlayer, answerQuiz, emptyQuizState, expireQuiz, getQuizAttempt, mergeQuizStates, parseQuizState,
  QUIZ_DURATION_MS, QUIZ_LENGTH, quizAttemptKey, quizRanking, quizRoundItems, quizScore, startQuiz,
} from './quizEngine';

const TIME = 100_000;
const context = (number = 1, now = TIME) => ({ season: 2026, number, now });
function complete(state, number = 1, correct = 5, now = TIME) {
  let result = startQuiz(state, quizQuestions, context(number, now));
  for (let index = 0; index < QUIZ_LENGTH; index += 1) {
    const item = getQuizAttempt(result, 2026, number).items[index];
    const question = quizQuestions.find(entry => entry.id === item.id);
    result = answerQuiz(result, index < correct ? question.answer : item.options.find(option => option !== question.answer), { ...context(number, now + index * 100), questionId: item.id });
  }
  return result;
}

test('the question bank retains verified honours and historic source links', () => {
  expect(quizQuestions.length).toBeGreaterThanOrEqual(130);
  expect(new Set(quizQuestions.map(question => question.id)).size).toBe(quizQuestions.length);
  quizQuestions.forEach(question => {
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options).size).toBe(4);
    expect(question.options.filter(option => option === question.answer)).toHaveLength(1);
    expect(question.sourceHref).toMatch(/^\/[123]-liga(?:\/tabela)?\?sezon=\d{4}$/);
  });
  Object.entries(season2026Honours).forEach(([leagueId, honours]) => {
    expect(quizQuestions.find(question => question.id === `2026-${leagueId}-champion`).answer).toBe(honours.champion);
  });
  expect(quizQuestions.find(question => question.id === 'history-2005-gold').answer).toBe('Dziadki');
});

test('each round has a fixed five-question pack shared by players, without reusing previous packs', () => {
  const first = quizRoundItems(quizQuestions, 2026, 1);
  expect(first).toHaveLength(5);
  expect(quizRoundItems(quizQuestions, 2026, 1)).toEqual(first);
  const all = Array.from({ length: 26 }, (_, index) => quizRoundItems(quizQuestions, 2026, index + 1).map(item => item.id)).flat();
  expect(new Set(all).size).toBe(130);
  const exhausted = Math.floor(quizQuestions.length / 5) + 1;
  expect(quizRoundItems(quizQuestions, 2026, exhausted)).toEqual([]);
});

test('the deadline is exactly60 seconds and another start cannot extend it', () => {
  const state = startQuiz(emptyQuizState(), quizQuestions, context());
  expect(getQuizAttempt(state, 2026, 1).deadlineAt).toBe(TIME + QUIZ_DURATION_MS);
  expect(startQuiz(state, quizQuestions, context(1, TIME + 30_000))).toBe(state);
  expect(startQuiz(state, quizQuestions, context(2, TIME + 30_000))).toBe(state);
});

test('answers advance immediately and a double-click on the previous question cannot answer the next', () => {
  const state = startQuiz(emptyQuizState(), quizQuestions, context());
  const item = getQuizAttempt(state, 2026, 1).items[0];
  const question = quizQuestions.find(entry => entry.id === item.id);
  const answered = answerQuiz(state, question.answer, { ...context(), questionId: item.id });
  expect(getQuizAttempt(answered, 2026, 1).index).toBe(1);
  expect(quizScore(getQuizAttempt(answered, 2026, 1), quizQuestions)).toBe(1);
  expect(answerQuiz(answered, question.answer, { ...context(), questionId: item.id })).toBe(answered);
});

test('a late click expires the attempt, rejects the answer and records timeout once', () => {
  const state = startQuiz(emptyQuizState(), quizQuestions, context());
  const item = getQuizAttempt(state, 2026, 1).items[0];
  const expired = answerQuiz(state, item.options[0], context(1, TIME + 60_000));
  expect(getQuizAttempt(expired, 2026, 1)).toMatchObject({ answers: {}, finished: true, finishReason: 'time', finishedAt: TIME + 60_000 });
  expect(expireQuiz(expired, TIME + 100_000)).toBe(expired);
  expect(startQuiz(expired, quizQuestions, context(1, TIME + 100_000))).toBe(expired);
});

test('reloading preserves the deadline and automatically closes a background-expired quiz', () => {
  const state = startQuiz(emptyQuizState(), quizQuestions, context());
  expect(parseQuizState(JSON.stringify(state), quizQuestions, TIME + 25_000)).toEqual(state);
  const resumed = parseQuizState(JSON.stringify(state), quizQuestions, TIME + 90_000);
  expect(getQuizAttempt(resumed, 2026, 1)).toMatchObject({ finished: true, finishReason: 'time', deadlineAt: TIME + 60_000 });
});

test('completed round cannot be replayed and the next round starts with different questions', () => {
  const state = complete(emptyQuizState());
  const attempt = getQuizAttempt(state, 2026, 1);
  expect(attempt.finished).toBe(true);
  expect(quizScore(attempt, quizQuestions)).toBe(5);
  expect(startQuiz(state, quizQuestions, context(1, TIME + 1000))).toBe(state);
  const next = startQuiz(state, quizQuestions, context(2, TIME + 1000));
  expect(getQuizAttempt(next, 2026, 2).items).not.toEqual(attempt.items);
  expect(quizRanking(next, quizQuestions, 2026)[0]).toMatchObject({ points: 5, played: 1 });
});

test('season rankings aggregate completed rounds only and award shared positions for ties', () => {
  let state = complete(emptyQuizState(), 1, 4);
  state = complete(state, 2, 3);
  state = addQuizPlayer(state, 'Ala');
  state = complete(state, 1, 5);
  state = complete(state, 2, 2);
  expect(quizRanking(state, quizQuestions, 2026).map(row => [row.name, row.points, row.position])).toEqual([['Ala', 7, 1], ['Ty', 7, 1]]);
  expect(quizRanking(state, quizQuestions, 2026, 1).map(row => row.points)).toEqual([5, 4]);
  expect(quizRanking(state, quizQuestions, 2025)).toEqual([]);
});

test('cross-tab merge keeps completed results and the earliest deadline, not a new60-second attempt', () => {
  const active = startQuiz(emptyQuizState(), quizQuestions, context());
  const completed = complete(emptyQuizState());
  expect(getQuizAttempt(mergeQuizStates(active, completed), 2026, 1).finished).toBe(true);
  expect(getQuizAttempt(mergeQuizStates(completed, active), 2026, 1).finished).toBe(true);
  const restarted = startQuiz(emptyQuizState(), quizQuestions, context(1, TIME + 10_000));
  expect(getQuizAttempt(mergeQuizStates(restarted, active), 2026, 1).deadlineAt).toBe(TIME + 60_000);
});

test.each(['{broken', 'null', '{}', '[]', '{"version":1}'])('rejects malformed storage %s', raw => {
  expect(parseQuizState(raw, quizQuestions)).toBeNull();
});

test('validates packs, deadlines and sequential answers without trusting stored scores', () => {
  const state = startQuiz(emptyQuizState(), quizQuestions, context());
  const key = quizAttemptKey(2026, 1, 'local-1');
  const corrupt = edit => { const copy = JSON.parse(JSON.stringify(state)); edit(copy.attempts[key]); expect(parseQuizState(JSON.stringify(copy), quizQuestions, TIME)).toBeNull(); };
  corrupt(attempt => { attempt.deadlineAt += 60_000; });
  corrupt(attempt => { attempt.items[0] = attempt.items[1]; });
  corrupt(attempt => { attempt.answers[attempt.items[3].id] = attempt.items[3].options[0]; });
  corrupt(attempt => { attempt.index = 4; });
  corrupt(attempt => { attempt.finished = true; attempt.finishReason = 'complete'; attempt.finishedAt = TIME; });
  expect(parseQuizState(JSON.stringify(complete(emptyQuizState())), quizQuestions, TIME + 1000)).not.toBeNull();
});
