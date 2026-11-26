import { addUpcomingFantasyRound, buildSimulationTyperSchedule } from './simulationGamesData';
import { normalizeFantasyState } from '../components/games/fantasyEngine';
import { buildOrganizerTyperRounds } from '../components/games/typerSchedule';
import { resultsReady } from '../components/games/typerEngine';
import { quizQuestionsAtDate } from '../components/games/quizQuestions';
import { emptyQuizState, startQuiz, expireQuiz, getQuizAttempt } from '../components/games/quizEngine';

const date = '2026-10-01';
const pool = Array.from({ length: 7 }, (_, index) => ({ id: `match-${index}`, season: 2026,
  date: `2026-10-0${index + 2}`, time: '18:00', status: 'scheduled', leagueRound: 16,
  leagueId: '1st', homeGoals: null, awayGoals: null }));

test('simulation seeds five real nearest upcoming fixtures and exactly one hit, without a result to reveal', () => {
  const old = { ...pool[0], id: 'old', date: '2026-09-20', status: 'completed', homeGoals: 4, awayGoals: 1 };
  const schedule = buildSimulationTyperSchedule([...pool].reverse().concat(old), 2026, date);
  expect(schedule.rounds[0].matchIds).toEqual(pool.slice(0, 5).map(match => match.id));
  const [round] = buildOrganizerTyperRounds(schedule, [old, ...pool], 2026);
  expect(round.matches.filter(match => match.isHit)).toHaveLength(1);
  expect(round.hasResults).toBe(false);
  expect(resultsReady(round.matches)).toBe(false);
  expect(buildSimulationTyperSchedule(pool.slice(0, 4), 2026, date).rounds).toEqual([]);
  expect(buildSimulationTyperSchedule(pool, 2025, date).rounds).toEqual([]);
});

test('fantasy opens the nearest upcoming round instead of revealing future results or selecting an old complete round', () => {
  const data = { players: [{ id: 'p1', cost: 9 }], rounds: [{ id: '2026:fantasy:15', season: 2026, round: 15, dataComplete: true }] };
  const fixtures = pool.map(match => ({ ...match, round: match.leagueRound, league: match.leagueId }));
  const result = addUpcomingFantasyRound(data, fixtures, 2026, date);
  expect(result.rounds[1]).toMatchObject({ id: '2026:fantasy:16', isUpcoming: true, dataComplete: false, stats: {} });
  expect(normalizeFantasyState(null, result.players, result.rounds).roundId).toBe('2026:fantasy:16');
  expect(addUpcomingFantasyRound(data, fixtures, 2025, date)).toBe(data);
});

test('the simulation quiz uses only previous seasons and still expires after 60 real seconds', () => {
  const questions = quizQuestionsAtDate(date);
  expect(questions.length).toBeGreaterThanOrEqual(18 * 5);
  expect(new Set(questions.map(question => question.id)).size).toBe(questions.length);
  questions.forEach(question => {
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options).size).toBe(4);
    expect(question.options).toContain(question.answer);
  });
  expect(questions.every(question => Number(question.id.split('-')[1]) < 2026)).toBe(true);
  expect(questions.every(question => !/sezon=2026/.test(question.sourceHref))).toBe(true);
  const realNow = Date.parse('2026-11-26T12:00:00Z');
  const state = startQuiz(emptyQuizState(), questions, { season: 2026, number: 1, now: realNow });
  expect(getQuizAttempt(state, 2026, 1).deadlineAt).toBe(realNow + 60_000);
  expect(getQuizAttempt(expireQuiz(state, realNow + 59_999), 2026, 1).finished).toBe(false);
  expect(getQuizAttempt(expireQuiz(state, realNow + 60_000), 2026, 1).finished).toBe(true);
});
