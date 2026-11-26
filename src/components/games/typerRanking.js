import { cleanTyperState, completePredictions, summarizeTyperRound } from './typerEngine';
import { gameStorageKey } from './gameStorage';

export const TYPER_PLAYERS_STORAGE_KEY = gameStorageKey('mlpn-games-typer-players-v1');
const MAX_PLAYERS = 50;
const MAX_NAME_LENGTH = 32;

const normalizeName = value => typeof value === 'string'
  ? value.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
const nameKey = value => normalizeName(value).toLocaleLowerCase('pl');
const validId = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 100;
const validGame = value => [1, 2].includes(value?.version) && value.rounds && typeof value.rounds === 'object' && !Array.isArray(value.rounds);

export function emptyTyperPlayers(game) {
  return { version: 1, activePlayerId: 'local-player', players: [{ id: 'local-player', name: 'Ty', game: cleanTyperState(game) }] };
}

export function cleanTyperPlayers(value, fallbackGame) {
  if (value?.version !== 1 || !Array.isArray(value.players)) return emptyTyperPlayers(fallbackGame);
  const seen = new Set();
  const players = value.players.slice(0, MAX_PLAYERS).flatMap((player, index) => {
    if (!player || !validId(player.id) || seen.has(player.id)) return [];
    seen.add(player.id);
    const name = normalizeName(player.name).slice(0, MAX_NAME_LENGTH) || 'Gracz ' + (index + 1);
    const savedGame = player.id === 'local-player' && !validGame(player.game) ? fallbackGame : player.game;
    return [{ id: player.id, name, game: cleanTyperState(savedGame) }];
  });
  if (!players.length) return emptyTyperPlayers(fallbackGame);
  return { version: 1, players, activePlayerId: players.some(player => player.id === value.activePlayerId) ? value.activePlayerId : players[0].id };
}

export function getTyperPlayerNameError(state, name, excludePlayerId = '') {
  const normalized = normalizeName(name);
  if (!normalized) return 'Wpisz nazwę gracza.';
  if (normalized.length > MAX_NAME_LENGTH) return 'Nazwa może mieć maksymalnie 32 znaki.';
  if (state.players.some(player => player.id !== excludePlayerId && nameKey(player.name) === nameKey(normalized))) return 'Gracz o tej nazwie już istnieje.';
  if (!excludePlayerId && state.players.length >= MAX_PLAYERS) return 'Możesz dodać maksymalnie 50 graczy.';
  return '';
}

export function addTyperPlayer(state, name, id) {
  if (!validId(id) || state.players.some(player => player.id === id) || getTyperPlayerNameError(state, name)) return state;
  return { ...state, activePlayerId: id, players: [...state.players, { id, name: normalizeName(name), game: cleanTyperState(null) }] };
}

export function renameTyperPlayer(state, id, name) {
  if (!state.players.some(player => player.id === id) || getTyperPlayerNameError(state, name, id)) return state;
  return { ...state, players: state.players.map(player => player.id === id ? { ...player, name: normalizeName(name) } : player) };
}

export function changeActiveTyperPlayer(state, id) {
  return state.activePlayerId === id || !state.players.some(player => player.id === id) ? state : { ...state, activePlayerId: id };
}

export function updateActiveTyperGame(state, game) {
  if (!state.players.some(player => player.id === state.activePlayerId)) return state;
  return { ...state, players: state.players.map(player => player.id === state.activePlayerId ? { ...player, game: cleanTyperState(game) } : player) };
}

export function buildTyperRanking(players = [], rounds = [], { roundId = 'all', stage = 'all' } = {}) {
  const seenRounds = new Set();
  const selectedRounds = rounds.flatMap(round => {
    if (!round?.id || seenRounds.has(round.id)
      || (stage !== 'all' && (!['spring', 'autumn'].includes(stage) || round.stage !== stage))
      || (roundId !== 'all' && round.id !== roundId) || !Array.isArray(round.matches) || !round.matches.length
      || round.matches.some(match => !match?.id)) return [];
    seenRounds.add(round.id);
    const seenMatches = new Set();
    const matches = round.matches.filter(match => {
      if (!match?.id || seenMatches.has(match.id)) return false;
      seenMatches.add(match.id);
      return true;
    });
    return matches.length ? [{ ...round, matches }] : [];
  });
  const seenPlayers = new Set();
  const entries = players.flatMap(player => {
    if (!player || !validId(player.id) || seenPlayers.has(player.id)) return [];
    seenPlayers.add(player.id);
    const game = cleanTyperState(player.game);
    const entry = { id: player.id, name: normalizeName(player.name) || 'Gracz', points: 0, hits: 0, picks: 0, playedRounds: 0, accuracy: null, rank: null };
    for (const round of selectedRounds) {
      const saved = game.rounds[round.id];
      if (!saved?.revealed || !completePredictions(saved.predictions, round.matches)) continue;
      const summary = summarizeTyperRound(round, saved.predictions);
      entry.points += summary.points;
      entry.hits += summary.hits;
      entry.picks += summary.completed;
      entry.playedRounds += 1;
    }
    if (entry.picks) entry.accuracy = Math.round(entry.hits / entry.picks * 100);
    return [entry];
  }).sort((a, b) => Number(b.playedRounds > 0) - Number(a.playedRounds > 0) || b.points - a.points
    || a.name.localeCompare(b.name, 'pl') || a.id.localeCompare(b.id));
  let previousPoints = null;
  let previousRank = null;
  return entries.map((entry, index) => {
    if (!entry.playedRounds) return entry;
    const rank = previousPoints === entry.points ? previousRank : index + 1;
    previousPoints = entry.points;
    previousRank = rank;
    return { ...entry, rank };
  });
}
