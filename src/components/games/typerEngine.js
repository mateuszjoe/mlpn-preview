import { gameStorageKey } from './gameStorage';
export const TYPER_STORAGE_KEY = gameStorageKey('mlpn-games-typer-v2');
export const LEGACY_TYPER_STORAGE_KEY = gameStorageKey('mlpn-games-typer-v1');

export function isTyperChoice(value) {
  return value === '1' || value === 'X' || value === '2';
}

export function scoreValue(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const number = Number(text);
  return Number.isInteger(number) && number >= 0 && number <= 99 ? number : null;
}

export function scorePrediction(prediction, match) {
  if (match?.status !== undefined && match.status !== 'completed') return null;
  const actualHome = scoreValue(match?.homeGoals);
  const actualAway = scoreValue(match?.awayGoals);
  if (!isTyperChoice(prediction) || actualHome === null || actualAway === null) return null;
  const actual = actualHome > actualAway ? '1' : actualHome < actualAway ? '2' : 'X';
  if (prediction === actual) return { points: 1, kind: 'hit' };
  return { points: 0, kind: 'miss' };
}

export function emptyTyperState() {
  return { version: 2, selectedRoundId: '', rounds: {} };
}

export function cleanTyperState(value) {
  const empty = emptyTyperState();
  if (!value || ![1, 2].includes(value.version) || !value.rounds || typeof value.rounds !== 'object' || Array.isArray(value.rounds)) return empty;
  const entries = Object.entries(value.rounds).slice(0, 512).flatMap(([id, round]) => {
    if (!round || typeof round !== 'object' || !round.predictions || typeof round.predictions !== 'object' || Array.isArray(round.predictions)) return [];
    const predictions = Object.fromEntries(Object.entries(round.predictions).slice(0, 100).map(([matchId, prediction]) => {
      if (value.version === 2) return [matchId, isTyperChoice(prediction) ? prediction : ''];
      const home = scoreValue(prediction?.home), away = scoreValue(prediction?.away);
      // Preserve valid score drafts as outcomes; missing scores are never a draw.
      return [matchId, home === null || away === null ? '' : home > away ? '1' : home < away ? '2' : 'X'];
    }));
    const validPredictions = Object.values(predictions);
    const revealed = round.revealed === true && validPredictions.length > 0 && validPredictions.every(isTyperChoice);
    return [[id, { predictions, revealed }]];
  });
  return { ...empty, selectedRoundId: typeof value.selectedRoundId === 'string' ? value.selectedRoundId : '', rounds: Object.fromEntries(entries) };
}

export function predictionsReady(predictions, matches) {
  return matches.length > 0 && matches.every(match => isTyperChoice(predictions?.[match.id]));
}

export function resultsReady(matches) {
  return matches.length > 0 && matches.every(match => scorePrediction('1', match) !== null);
}

export function completePredictions(predictions, matches) {
  return predictionsReady(predictions, matches) && resultsReady(matches);
}

function designatedHit(round) {
  if (round.hitMatchId) return round.matches.find(match => match.id === round.hitMatchId);
  const marked = round.matches.filter(match => match.isHit);
  return marked.length === 1 ? marked[0] : undefined;
}

export function maxTyperRoundPoints(round) {
  const count = round?.matches?.length || 0;
  if (count === 5) return 10;
  return count + Number(count > 0 && !!designatedHit(round));
}

export function scoreTyperRound(round, predictions) {
  if (!round || !completePredictions(predictions, round.matches || [])) return null;
  const basePoints = round.matches.reduce((points, match) => points + scorePrediction(predictions[match.id], match).points, 0);
  const perfectBonus = round.matches.length === 5 && basePoints === 5 ? 5 : 0;
  const hit = designatedHit(round);
  const hitBonus = !perfectBonus && hit && scorePrediction(predictions[hit.id], hit).kind === 'hit' ? 1 : 0;
  return { points: basePoints + hitBonus + perfectBonus, basePoints, hits: basePoints, hitBonus, perfectBonus, maxPoints: maxTyperRoundPoints(round) };
}

export function updateTyperPrediction(state, roundId, matchId, choice) {
  const round = state.rounds[roundId];
  if (round?.revealed || (choice !== '' && !isTyperChoice(choice))) return state;
  return { ...state, selectedRoundId: roundId, rounds: { ...state.rounds, [roundId]: {
    revealed: false,
    predictions: { ...round?.predictions, [matchId]: choice },
  } } };
}

export function revealTyperRound(state, round) {
  const saved = state.rounds[round.id];
  if (saved?.revealed || !completePredictions(saved?.predictions, round.matches)) return state;
  return { ...state, selectedRoundId: round.id, rounds: { ...state.rounds, [round.id]: { ...saved, revealed: true } } };
}

export function resetTyperRound(state, roundId) {
  const rounds = { ...state.rounds };
  delete rounds[roundId];
  return { ...state, selectedRoundId: roundId, rounds };
}

export function summarizeTyperRound(round, predictions) {
  const summary = round.matches.reduce((total, match) => {
    if (!isTyperChoice(predictions?.[match.id])) return total;
    const score = scorePrediction(predictions?.[match.id], match);
    return { ...total, completed: total.completed + 1, points: total.points + (score?.points || 0),
      hits: total.hits + Number(score?.kind === 'hit') };
  }, { completed: 0, points: 0, hits: 0 });
  const score = scoreTyperRound(round, predictions);
  return score ? { ...summary, points: score.points, hits: score.hits } : summary;
}
