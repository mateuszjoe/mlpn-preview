import { TYPER_STORAGE_KEY, LEGACY_TYPER_STORAGE_KEY, cleanTyperState, completePredictions, emptyTyperState, isTyperChoice, maxTyperRoundPoints, predictionsReady, resultsReady, resetTyperRound, revealTyperRound, scorePrediction, scoreTyperRound, scoreValue, summarizeTyperRound, updateTyperPrediction } from './typerEngine';

const match = { id: 'm1', homeGoals: 2, awayGoals: 1 };
const round = { id: 'r1', matches: [match, { id: 'm2', homeGoals: 0, awayGoals: 0 }] };

test.each(['', ' ', null, undefined, -1, '-1', 100, '100', 1.5, '1.5', '1e1', 'a', {}, []])('rejects invalid score %p', value => {
  expect(scoreValue(value)).toBeNull();
});

test.each([[0, 0], ['0', 0], ['00', 0], ['01', 1], [99, 99], [' 3 ', 3]])('accepts a whole score %p', (value, expected) => {
  expect(scoreValue(value)).toBe(expected);
});

test.each([
  [2, 1, '1'], [0, 5, '2'], [0, 0, 'X'], [3, 3, 'X'], [99, 0, '1'],
])('scores all three choices against %i:%i with one point for %s', (homeGoals, awayGoals, winner) => {
  for (const choice of ['1', 'X', '2']) {
    expect(scorePrediction(choice, { homeGoals, awayGoals })).toEqual(choice === winner
      ? { points: 1, kind: 'hit' } : { points: 0, kind: 'miss' });
  }
});

test.each(['', 'x', ' 1 ', '0', '12', 1, 2, null, undefined, {}, { home: '2', away: '1' }])('rejects invalid choice %p rather than coercing it to an outcome', choice => {
  expect(isTyperChoice(choice)).toBe(false);
  expect(scorePrediction(choice, match)).toBeNull();
});

test('does not equate missing predictions or unplayed fixtures with nil-nil', () => {
  expect(scorePrediction('', round.matches[1])).toBeNull();
  expect(scorePrediction('X', { homeGoals: null, awayGoals: null })).toBeNull();
  expect(scorePrediction('X', { homeGoals: '', awayGoals: '' })).toBeNull();
  expect(completePredictions({}, round.matches)).toBe(false);
  expect(completePredictions({}, [])).toBe(false);
});

test.each(['scheduled', 'upcoming', 'live', 'ongoing', 'in_progress', 'postponed', 'cancelled', null, ''])('does not score a fixture with non-final status %p even when it has scores', status => {
  const pending = { ...match, status };
  expect(scorePrediction('1', pending)).toBeNull();
  expect(resultsReady([pending])).toBe(false);
  expect(completePredictions({ m1: '1' }, [pending])).toBe(false);
});

test('saves complete upcoming choices without awarding a draw, then scores the same choices after final results arrive', () => {
  const upcoming = { id: 'organizer:1:1', matches: [
    { id: 'm1', status: 'scheduled', homeGoals: null, awayGoals: null },
    { id: 'm2', status: 'scheduled', homeGoals: null, awayGoals: null },
  ] };
  let state = updateTyperPrediction(emptyTyperState(), upcoming.id, 'm1', 'X');
  expect(predictionsReady(state.rounds[upcoming.id].predictions, upcoming.matches)).toBe(false);
  state = updateTyperPrediction(state, upcoming.id, 'm2', '2');
  const predictions = state.rounds[upcoming.id].predictions;
  expect(predictionsReady(predictions, upcoming.matches)).toBe(true);
  expect(predictionsReady(predictions, [])).toBe(false);
  expect(resultsReady(upcoming.matches)).toBe(false);
  expect(resultsReady([])).toBe(false);
  expect(completePredictions(predictions, upcoming.matches)).toBe(false);
  expect(scoreTyperRound(upcoming, predictions)).toBeNull();
  expect(revealTyperRound(state, upcoming)).toBe(state);
  expect(summarizeTyperRound(upcoming, predictions)).toEqual({ completed: 2, points: 0, hits: 0 });

  const completed = { ...upcoming, matches: [
    { ...upcoming.matches[0], status: 'completed', homeGoals: 0, awayGoals: 0 },
    { ...upcoming.matches[1], status: 'completed', homeGoals: 0, awayGoals: 3 },
  ] };
  expect(resultsReady(completed.matches)).toBe(true);
  expect(completePredictions(predictions, completed.matches)).toBe(true);
  expect(revealTyperRound(state, completed).rounds[upcoming.id].revealed).toBe(true);
  expect(summarizeTyperRound(completed, predictions)).toEqual({ completed: 2, points: 2, hits: 2 });
});

test('completed status with missing or invalid scores cannot reveal predictions', () => {
  for (const score of [null, '', 'bad', -1]) {
    const invalid = { ...match, status: 'completed', homeGoals: score };
    expect(resultsReady([invalid])).toBe(false);
    expect(completePredictions({ m1: '1' }, [invalid])).toBe(false);
  }
});

const organizerRound = { id: 'pack-1', hitMatchId: 'game-3', matches: Array.from({ length: 5 }, (_, index) => ({
  id: `game-${index + 1}`, homeGoals: 2, awayGoals: 1, status: 'completed', isHit: index === 2,
})) };

test.each([
  [['2', '2', '2', '2', '2'], 0, 0, 0, 0],
  [['2', '2', '1', '2', '2'], 2, 1, 1, 0],
  [['1', '1', '1', '1', '2'], 5, 4, 1, 0],
  [['1', '1', '2', '1', '1'], 4, 4, 0, 0],
  [['1', '1', '1', '1', '1'], 10, 5, 0, 5],
])('scores organizer predictions %p as %i points without stacking the hit and perfect bonuses', (choices, points, basePoints, hitBonus, perfectBonus) => {
  const predictions = Object.fromEntries(organizerRound.matches.map((match, index) => [match.id, choices[index]]));
  expect(scoreTyperRound(organizerRound, predictions)).toEqual({ points, basePoints, hits: basePoints, hitBonus, perfectBonus, maxPoints: 10 });
  expect(summarizeTyperRound(organizerRound, predictions)).toEqual({ completed: 5, points, hits: basePoints });
});

test('round scoring requires every choice and every final result before awarding bonuses', () => {
  const predictions = Object.fromEntries(organizerRound.matches.map(match => [match.id, '1']));
  expect(scoreTyperRound(organizerRound, { ...predictions, 'game-1': '' })).toBeNull();
  expect(scoreTyperRound({ ...organizerRound, matches: organizerRound.matches.map((match, index) => index === 0 ? { ...match, status: 'live' } : match) }, predictions)).toBeNull();
  expect(scoreTyperRound(null, predictions)).toBeNull();
  expect(scoreTyperRound({ matches: [] }, {})).toBeNull();
  expect(maxTyperRoundPoints(organizerRound)).toBe(10);
  expect(maxTyperRoundPoints(round)).toBe(2);
  expect(maxTyperRoundPoints(null)).toBe(0);
});

test('only the designated hit earns the extra point while an individual prediction stays worth one base point', () => {
  const predictions = Object.fromEntries(organizerRound.matches.map(match => [match.id, match.id === 'game-1' ? '1' : '2']));
  expect(scoreTyperRound({ ...organizerRound, matches: organizerRound.matches.map(match => ({ ...match, isHit: true })) }, predictions).points).toBe(1);
  expect(scoreTyperRound({ ...organizerRound, hitMatchId: 'game-1' }, predictions).points).toBe(2);
  expect(scorePrediction('1', organizerRound.matches[2])).toEqual({ points: 1, kind: 'hit' });
});

test('revealing requires all valid predictions and locks further changes', () => {
  let state = updateTyperPrediction(emptyTyperState(), 'r1', 'm1', '1');
  expect(revealTyperRound(state, round)).toBe(state);
  state = updateTyperPrediction(state, 'r1', 'm2', 'X');
  const revealed = revealTyperRound(state, round);
  expect(revealed.rounds.r1.revealed).toBe(true);
  expect(updateTyperPrediction(revealed, 'r1', 'm1', '2')).toBe(revealed);
  expect(updateTyperPrediction(revealed, 'r1', 'm1', '')).toBe(revealed);
  expect(revealTyperRound(revealed, round)).toBe(revealed);
  expect(summarizeTyperRound(round, revealed.rounds.r1.predictions)).toEqual({ completed: 2, points: 2, hits: 2 });
});

test('round drafts and reset remain isolated even when matches share ids', () => {
  let state = updateTyperPrediction(emptyTyperState(), 'r1', 'm1', '1');
  state = updateTyperPrediction(state, 'r2', 'm1', '2');
  expect(state.rounds.r1.predictions.m1).toBe('1');
  expect(state.rounds.r2.predictions.m1).toBe('2');
  const reset = resetTyperRound(state, 'r1');
  expect(reset.rounds.r1).toBeUndefined();
  expect(reset.rounds.r2.predictions.m1).toBe('2');
  expect(reset.version).toBe(2);
});

test('normalizes malformed local data and clears invalid locked attempts', () => {
  for (const value of [null, [], 'bad', { version: 3, rounds: {} }, { version: 1, rounds: [] }]) expect(cleanTyperState(value)).toEqual(emptyTyperState());
  const saved = cleanTyperState({ version: 2, selectedRoundId: 'r1', rounds: { bad: null, r1: { revealed: true, predictions: { m1: '0', m2: 'X' } } } });
  expect(saved.rounds.bad).toBeUndefined();
  expect(saved.rounds.r1).toEqual({ revealed: false, predictions: { m1: '', m2: 'X' } });
  expect(saved.version).toBe(2);
});

test('valid v2 saves round-trip unchanged, including revealed rounds', () => {
  const state = { version: 2, selectedRoundId: 'r1', rounds: { r1: { revealed: true, predictions: { m1: '1', m2: 'X' } } } };
  expect(cleanTyperState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  expect(TYPER_STORAGE_KEY).not.toBe(LEGACY_TYPER_STORAGE_KEY);
});

test('migrates legacy exact scores to outcomes and recalculates the old revealed score', () => {
  const saved = cleanTyperState({ version: 1, selectedRoundId: 'r1', rounds: {
    r1: { revealed: true, predictions: { m1: { home: '2', away: '1' }, m2: { home: '0', away: '0' } } },
    r2: { revealed: false, predictions: { m1: { home: '0', away: '5' } } },
  } });
  expect(saved.version).toBe(2);
  expect(saved.selectedRoundId).toBe('r1');
  expect(saved.rounds.r1).toEqual({ revealed: true, predictions: { m1: '1', m2: 'X' } });
  expect(saved.rounds.r2.predictions.m1).toBe('2');
  expect(summarizeTyperRound(round, saved.rounds.r1.predictions)).toEqual({ completed: 2, points: 2, hits: 2 });
});

test('legacy partial or invalid pairs never become draws and cannot stay locked', () => {
  const saved = cleanTyperState({ version: 1, selectedRoundId: 'r1', rounds: {
    r1: { revealed: true, predictions: { m1: { home: '', away: '' }, m2: { home: 0, away: '' }, m3: { home: -1, away: 0 }, m4: null } },
    empty: { revealed: true, predictions: {} },
  } });
  expect(saved.rounds.r1).toEqual({ revealed: false, predictions: { m1: '', m2: '', m3: '', m4: '' } });
  expect(saved.rounds.empty.revealed).toBe(false);
});

test('only one outcome can be selected and invalid writes leave the state intact', () => {
  const start = emptyTyperState();
  const first = updateTyperPrediction(start, 'r1', 'm1', '1');
  expect(updateTyperPrediction(first, 'r1', 'm1', 'x')).toBe(first);
  const changed = updateTyperPrediction(first, 'r1', 'm1', 'X');
  expect(changed.rounds.r1.predictions).toEqual({ m1: 'X' });
  expect(first.rounds.r1.predictions).toEqual({ m1: '1' });
  const cleared = updateTyperPrediction(changed, 'r1', 'm1', '');
  expect(cleared.rounds.r1.predictions.m1).toBe('');
  expect(completePredictions(cleared.rounds.r1.predictions, [match])).toBe(false);
});

test('summary counts chosen misses as completed and ignores extra stale saved matches', () => {
  expect(summarizeTyperRound(round, { m1: '2', m2: 'X', stale: '1' })).toEqual({ completed: 2, points: 1, hits: 1 });
  expect(summarizeTyperRound(round, { m1: '1', m2: '' })).toEqual({ completed: 1, points: 1, hits: 1 });
});
