import { gameStorageKey } from './gameStorage';
export const FANTASY_STORAGE_KEY = gameStorageKey('mlpn-games-fantasy-v2');
export const FANTASY_BUDGET = 100;
export const FANTASY_SQUAD_SIZE = 8;
export const FANTASY_CLUB_LIMIT = 3;
export const FANTASY_TRANSFER_LIMIT = 2;
export const fantasyStorageKey = season => season ? `${FANTASY_STORAGE_KEY}:${season}` : FANTASY_STORAGE_KEY;
export const FANTASY_FORMATIONS = [
  { id: '1-3-3-1', rows: [['ŚN'], ['LP', 'ŚP', 'PP'], ['LO', 'ŚO', 'PO'], ['BR']] },
  { id: '1-2-3-2', rows: [['LN', 'PN'], ['LP', 'ŚP', 'PP'], ['LO', 'PO'], ['BR']] },
  { id: '1-3-2-2', rows: [['LN', 'PN'], ['LP', 'PP'], ['LO', 'ŚO', 'PO'], ['BR']] },
  { id: '1-2-4-1', rows: [['ŚN'], ['LP', 'ŚP', 'ŚP', 'PP'], ['LO', 'PO'], ['BR']] },
];
const safeCount = value => Number.isInteger(value) && value >= 0 ? value : 0;
const idOf = player => String(player.id);
const blankRound = () => ({ formationId: '', slots: Array(8).fill(''), captainId: '', confirmed: false, transfersUsed: 0, finalized: false });
const formationExists = id => FANTASY_FORMATIONS.some(item => item.id === id);
export const fantasyFormation = id => FANTASY_FORMATIONS.find(item => item.id === id);
export const fantasySelectedIds = entry => (entry?.slots || []).filter(Boolean);

export function fantasyPlayerPoints(stats = {}, captain = false) {
  stats = stats || {};
  const breakdown = { appearance: stats.appearance === true ? 2 : safeCount(stats.appearance) * 2,
    goals: safeCount(stats.goals) * 4, assists: safeCount(stats.assists) * 3,
    yellows: -safeCount(stats.yellows), reds: -safeCount(stats.reds) * 3 };
  const base = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
  return { ...breakdown, base, multiplier: captain ? 2 : 1, total: base * (captain ? 2 : 1) };
}
export function fantasySquadCost(selectedIds, players) {
  const byId = new Map(players.map(player => [idOf(player), player]));
  return Math.round(selectedIds.reduce((sum, id) => sum + (byId.get(String(id))?.cost || 0), 0) * 10) / 10;
}
export function canAddFantasyPlayer(player, selectedIds, players) {
  if (!player || !Number.isFinite(player.cost) || player.cost < 5 || player.cost > 18) return 'Nie można wybrać tego zawodnika.';
  if (selectedIds.includes(idOf(player))) return 'Ten zawodnik jest już w składzie.';
  if (selectedIds.length >= FANTASY_SQUAD_SIZE) return 'Masz już ośmiu zawodników.';
  const byId = new Map(players.map(item => [idOf(item), item]));
  if (selectedIds.filter(id => String(byId.get(String(id))?.teamId) === String(player.teamId)).length >= FANTASY_CLUB_LIMIT) return 'Maksymalnie trzech zawodników z jednej drużyny.';
  if (fantasySquadCost(selectedIds, players) + player.cost > FANTASY_BUDGET) return 'Ten zawodnik przekracza dostępny budżet.';
  return '';
}
export function validateFantasySquad(entry, players) {
  const selectedIds = entry.slots ? fantasySelectedIds(entry) : entry.selectedIds || [];
  if (selectedIds.length !== 8) return 'Wybierz ośmiu zawodników.';
  const checked = [];
  for (const id of selectedIds) {
    const error = canAddFantasyPlayer(players.find(player => idOf(player) === id), checked, players);
    if (error) return error;
    checked.push(id);
  }
  if (!selectedIds.includes(entry.captainId)) return 'Wybierz kapitana swojej ósemki.';
  return '';
}
export function fantasyRoundPlayers(players, round) { return Array.isArray(round?.players) ? round.players : players; }
export function fantasyPlayerSurname(player) {
  return player.lastName || player.last_name || String(player.name || '').trim().split(/\s+/).slice(1).join(' ') || player.name || '';
}
export function compareFantasyPlayers(a, b) {
  return fantasyPlayerSurname(a).localeCompare(fantasyPlayerSurname(b), 'pl') || a.name.localeCompare(b.name, 'pl');
}
export function createFantasyState(roundId = '', season = '') {
  return { version: 2, season: String(season), roundId: String(roundId), entries: roundId ? { [roundId]: blankRound() } : {} };
}
export const fantasyCurrentEntry = state => state.entries[state.roundId] || blankRound();
const roundOrder = (round, rounds) => Number.isFinite(Number(round?.round)) && Number(round?.round) > 0 ? Number(round.round) : rounds.findIndex(item => String(item.id) === String(round?.id));
export function normalizeFantasyState(raw, players, rounds) {
  const season = String(rounds[0]?.season || '');
  const ordered = [...rounds].sort((a, b) => roundOrder(a, rounds) - roundOrder(b, rounds));
  const first = ordered.find(round => round.preferred) || ordered.find(round => round.dataComplete !== false) || ordered[0];
  if (!raw || raw.version !== 2 || String(raw.season) !== season) return createFantasyState(first?.id, season);
  const state = createFantasyState('', season);
  for (const round of rounds) {
    const source = raw.entries?.[round.id];
    if (!source || typeof source !== 'object') continue;
    const slots = Array(8).fill(''); const seen = new Set();
    for (let index = 0; index < 8; index += 1) {
      const id = source.slots?.[index];
      if (typeof id === 'string' && id && !seen.has(id)) { slots[index] = id; seen.add(id); }
    }
    state.entries[round.id] = { formationId: formationExists(source.formationId) ? source.formationId : '', slots,
      captainId: seen.has(source.captainId) ? source.captainId : '', confirmed: source.confirmed === true,
      transfersUsed: Math.min(2, safeCount(source.transfersUsed)), finalized: source.finalized === true };
  }
  state.roundId = rounds.some(round => String(round.id) === String(raw.roundId)) ? String(raw.roundId) : String(first?.id || '');
  if (state.roundId && !state.entries[state.roundId]) state.entries[state.roundId] = blankRound();
  return state;
}
export function chooseFantasyRound(state, id, rounds) {
  const target = rounds.find(round => String(round.id) === String(id));
  if (!target) return state;
  const targetOrder = roundOrder(target, rounds);
  const confirmed = rounds.filter(round => state.entries[round.id]?.confirmed)
    .sort((a, b) => roundOrder(b, rounds) - roundOrder(a, rounds));
  const latest = confirmed[0]; const entries = { ...state.entries };
  const previous = confirmed.find(round => roundOrder(round, rounds) < targetOrder);
  if (!entries[id] || (!entries[id].confirmed && previous)) {
    entries[id] = previous ? { ...entries[previous.id], slots: [...entries[previous.id].slots], transfersUsed: 0, finalized: false } : blankRound();
  }
  if (latest && targetOrder < roundOrder(latest, rounds)) entries[id] = { ...entries[id], finalized: true };
  if (entries[id].confirmed) {
    for (const round of rounds) {
      if (entries[round.id] && roundOrder(round, rounds) < targetOrder) entries[round.id] = { ...entries[round.id], finalized: true };
    }
  }
  return { ...state, roundId: String(id), entries };
}
export function updateFantasyEntry(state, patch) {
  const entry = fantasyCurrentEntry(state);
  if (entry.finalized) return state;
  return { ...state, entries: { ...state.entries, [state.roundId]: { ...entry, ...patch } } };
}
export function assignFantasyPlayer(state, slot, player, players) {
  const entry = fantasyCurrentEntry(state);
  if (entry.finalized) return { state, error: 'Ta kolejka jest już zamknięta.' };
  if (!formationExists(entry.formationId)) return { state, error: 'Najpierw wybierz formację.' };
  if (!Number.isInteger(slot) || slot < 0 || slot >= 8) return { state, error: 'Wybierz pozycję na boisku.' };
  if (player && entry.slots[slot] === idOf(player)) return { state, error: '' };
  if (entry.confirmed && entry.transfersUsed >= 2) return { state, error: 'Wykorzystano 2 z 2 zmian w tej kolejce.' };
  const remaining = entry.slots.filter((id, index) => index !== slot && id);
  const error = canAddFantasyPlayer(player, remaining, players);
  if (error) return { state, error };
  const slots = [...entry.slots]; const previous = slots[slot]; slots[slot] = idOf(player);
  return { error: '', state: updateFantasyEntry(state, { slots,
    captainId: entry.captainId === previous ? idOf(player) : entry.captainId,
    transfersUsed: entry.transfersUsed + (entry.confirmed ? 1 : 0) }) };
}
export function confirmFantasySquad(state, players) {
  const entry = fantasyCurrentEntry(state);
  if (entry.finalized) return { state, error: 'Ta kolejka jest już zamknięta.' };
  const error = validateFantasySquad(entry, players);
  if (error) return { state, error };
  return { state: updateFantasyEntry(state, { confirmed: true }), error: '' };
}
export function readFantasyState(players, rounds, storage) {
  try {
    const raw = (storage || window.localStorage).getItem(fantasyStorageKey(rounds[0]?.season));
    return { state: normalizeFantasyState(raw ? JSON.parse(raw) : null, players, rounds), warning: '' };
  } catch { return { state: normalizeFantasyState(null, players, rounds), warning: 'Nie udało się odczytać zapisu fantasy na tym urządzeniu.' }; }
}
export function writeFantasyState(state, storage) {
  try { (storage || window.localStorage).setItem(fantasyStorageKey(state.season), JSON.stringify(state)); return ''; }
  catch { return 'Nie można zapisać gry na tym urządzeniu. Nie zamykaj karty, jeśli chcesz zachować skład.'; }
}
