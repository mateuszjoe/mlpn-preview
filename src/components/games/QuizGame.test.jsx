import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import QuizGame from './QuizGame';
import { quizQuestions } from './quizQuestions';
import { answerQuiz, emptyQuizState, getQuizAttempt, QUIZ_STORAGE_KEY, startQuiz } from './quizEngine';

let host, root;
const TIME = 100_000;
const saved = () => JSON.parse(localStorage.getItem(QUIZ_STORAGE_KEY));
const attempt = (number = 1) => getQuizAttempt(saved(), 2026, number);
const click = async element => act(async () => Simulate.click(element));
const button = text => [...host.querySelectorAll('button')].find(element => element.textContent === text);
const render = async props => act(async () => root.render(<QuizGame {...props} />));
const start = async () => click(button('Rozpocznij · 60 sekund'));
function correctButton() {
  const current = attempt(Number(host.querySelector('[aria-label="Kolejka quizu"]').value));
  const item = current.items[current.index];
  const question = quizQuestions.find(entry => entry.id === item.id);
  return [...host.querySelectorAll('.mlpn-quiz-option')].find(element => element.textContent.endsWith(question.answer));
}
async function completeCurrent() { for (let index = 0; index < 5; index += 1) await click(correctButton()); }
function completedState(numbers) {
  let state = emptyQuizState();
  for (const number of numbers) {
    state = startQuiz(state, quizQuestions, { season: 2026, number, now: TIME });
    for (let index = 0; index < 5; index += 1) {
      const item = getQuizAttempt(state, 2026, number).items[index];
      const question = quizQuestions.find(entry => entry.id === item.id);
      state = answerQuiz(state, question.answer, { season: 2026, number, now: TIME });
    }
  }
  return state;
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers('modern'); jest.setSystemTime(TIME);
  localStorage.clear();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); jest.restoreAllMocks(); jest.useRealTimers(); });

test('five questions share an obvious60-second timer and no answers are revealed during play', async () => {
  await render();
  expect(host.textContent).toContain('60 sekund łącznie');
  await start();
  expect(host.querySelector('[role="timer"]').textContent).toBe('1:00');
  expect(host.querySelectorAll('.mlpn-quiz-progress > span')).toHaveLength(5);
  expect(host.querySelectorAll('.mlpn-quiz-option')).toHaveLength(4);
  expect(host.querySelector('[aria-label="Kolejka quizu"]').disabled).toBe(true);
  expect(host.querySelector('[aria-label="Gracz quizu"]').disabled).toBe(true);
  expect(button('Dodaj gracza').disabled).toBe(true);
  await click(correctButton());
  expect(attempt().index).toBe(1);
  expect(host.querySelector('.mlpn-quiz-feedback')).toBeNull();
  expect(host.querySelector('.mlpn-quiz-option.is-correct')).toBeNull();
  expect(host.querySelector('.mlpn-quiz-play').textContent).not.toContain('+1 pkt');
});

test('quiz scopes the scrolling-container fix to its lifetime and restores the page on leaving', async () => {
  document.body.classList.add('unrelated-page-class');
  await render();
  expect(document.body.classList.contains('mlpn-quiz-page')).toBe(true);
  await act(async () => root.render(null));
  expect(document.body.classList.contains('mlpn-quiz-page')).toBe(false);
  expect(document.body.classList.contains('unrelated-page-class')).toBe(true);
  document.body.classList.remove('unrelated-page-class');
});

test('a remount resumes remaining time and timeout automatically closes all unanswered questions', async () => {
  await render(); await start();
  const deadline = attempt().deadlineAt;
  await act(async () => jest.advanceTimersByTime(25_000));
  expect(host.querySelector('[role="timer"]').textContent).toBe('0:35');
  await act(async () => root.unmount()); root = createRoot(host);
  await render();
  expect(attempt().deadlineAt).toBe(deadline);
  expect(host.querySelector('[role="timer"]').textContent).toBe('0:35');
  await act(async () => jest.advanceTimersByTime(35_000));
  expect(host.querySelector('.mlpn-quiz-result-hero').textContent).toContain('Czas minął');
  expect(host.querySelectorAll('.mlpn-quiz-review li')).toHaveLength(5);
  expect(host.querySelectorAll('.mlpn-quiz-option')).toHaveLength(0);
  expect(attempt().finished).toBe(true);
  expect(button('Rozpocznij · 60 sekund')).toBeUndefined();
});

test('returning after a background deadline shows the result, not another60 seconds', async () => {
  await render(); await start(); await click(correctButton());
  await act(async () => root.unmount()); root = createRoot(host);
  jest.setSystemTime(TIME + 70_000);
  await render();
  expect(attempt()).toMatchObject({ finished: true, finishReason: 'time' });
  expect(host.querySelector('.mlpn-quiz-result-score').textContent).toBe('1 / 5');
});

test('a completed round counts once, provides sources, and the next preview has a distinct pack', async () => {
  await render(); await start(); const firstIds = attempt().items.map(item => item.id);
  await completeCurrent();
  expect(host.querySelector('.mlpn-quiz-result-score').textContent).toBe('5 / 5');
  expect(host.querySelectorAll('.mlpn-quiz-review a').length).toBeGreaterThanOrEqual(5);
  await click(button('Zobacz ranking'));
  expect(host.querySelector('.mlpn-quiz-ranking tbody').textContent).toContain('Ty');
  expect(host.querySelector('.mlpn-quiz-ranking tbody td:last-child').textContent).toBe('5');
  await click(button('Pytania')); await click(button('Podgląd kolejki 2')); await start();
  expect(attempt(2).items.every(item => !firstIds.includes(item.id))).toBe(true);
  await completeCurrent();
  await click(button('Zobacz ranking'));
  expect(host.querySelector('.mlpn-quiz-ranking tbody td:last-child').textContent).toBe('10');
  await act(async () => Simulate.change(host.querySelector('[aria-label="Zakres rankingu quizu"]'), { target: { value: 'round' } }));
  expect(host.querySelector('.mlpn-quiz-ranking tbody td:last-child').textContent).toBe('5');
  await act(async () => Simulate.change(host.querySelector('[aria-label="Kolejka quizu"]'), { target: { value: '1' } }));
  expect(host.querySelector('.mlpn-quiz-result-score').textContent).toBe('5 / 5');
  expect(button('Rozpocznij · 60 sekund')).toBeUndefined();
});

test('ranking remains available during play and does not pause the countdown', async () => {
  await render(); await start(); await click(button('Ranking'));
  await act(async () => jest.advanceTimersByTime(51_000));
  expect(host.querySelector('.mlpn-quiz-timer').className).toContain('is-urgent');
  expect(host.querySelector('[role="timer"]').textContent).toBe('0:09');
  await act(async () => jest.advanceTimersByTime(9_000));
  expect(host.querySelector('.mlpn-quiz-ranking tbody td:last-child').textContent).toBe('0');
});

test('winner preview closes the season, gives zero for missed rounds and is labelled as a preview', async () => {
  localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(completedState([1])));
  await render(); await click(button('Ranking'));
  await act(async () => Simulate.change(host.querySelector('.mlpn-quiz-end-preview input'), { target: { checked: true } }));
  expect(host.querySelector('.mlpn-quiz-winner').textContent).toContain('Podgląd · Zwycięzca sezonu 2026');
  expect(host.querySelector('.mlpn-quiz-winner').textContent).toContain('5 pkt');
  expect(host.textContent).toContain('za pominięte kolejki jest 0 punktów');
  await act(async () => root.unmount()); root = createRoot(host);
  localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(completedState([1, 2, 3])));
  await render(); await click(button('Ranking'));
  await act(async () => Simulate.change(host.querySelector('.mlpn-quiz-end-preview input'), { target: { checked: true } }));
  expect(host.querySelector('.mlpn-quiz-winner').textContent).toContain('Podgląd · Zwycięzca sezonu 2026');
  expect(host.querySelector('.mlpn-quiz-winner').textContent).toContain('15 pkt');
});

test('a participant who misses a round does not prevent declaring the closed-season winner', async () => {
  const state = completedState([1]);
  state.players.push({ id: 'local-2', name: 'Uczestnik bez punktów' });
  localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(state));
  await render({ seasonComplete: true }); await click(button('Ranking'));
  expect(host.querySelector('.mlpn-quiz-winner').textContent).toContain('Zwycięzca sezonu 2026');
  expect(host.querySelector('.mlpn-quiz-winner strong').textContent).toBe('Ty');
  expect(host.querySelector('.mlpn-quiz-end-preview')).toBeNull();
});

test('a stale tab reads a saved attempt before starting and cannot reset its deadline', async () => {
  await render();
  const elsewhere = startQuiz(emptyQuizState(), quizQuestions, { season: 2026, number: 1, now: TIME - 30_000 });
  localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(elsewhere));
  await start();
  expect(attempt().deadlineAt).toBe(TIME + 30_000);
  expect(host.querySelector('[role="timer"]').textContent).toBe('0:30');
});

test('storage events retain a completed result and remove the active answer controls', async () => {
  await render(); await start();
  const result = completedState([1]);
  localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(result));
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: QUIZ_STORAGE_KEY, newValue: JSON.stringify(result) })));
  expect(host.querySelector('.mlpn-quiz-result-score').textContent).toBe('5 / 5');
  expect(host.querySelectorAll('.mlpn-quiz-option')).toHaveLength(0);
});

test('corrupt and blocked storage display warnings without crashing the quiz', async () => {
  localStorage.setItem(QUIZ_STORAGE_KEY, '{broken');
  await render();
  expect(host.querySelector('.mlpn-quiz-warning').textContent).toContain('poprzedniego zapisu');
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('blocked'); });
  await start();
  expect(host.querySelector('.mlpn-quiz-warning').textContent).toContain('Nie udało się zapisać');
  expect(host.querySelectorAll('.mlpn-quiz-option')).toHaveLength(4);
});
