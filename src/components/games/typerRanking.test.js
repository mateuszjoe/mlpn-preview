import { emptyTyperState, resetTyperRound } from './typerEngine';
import { TYPER_PLAYERS_STORAGE_KEY, emptyTyperPlayers, cleanTyperPlayers, getTyperPlayerNameError, addTyperPlayer,
  renameTyperPlayer, changeActiveTyperPlayer, updateActiveTyperGame, buildTyperRanking } from './typerRanking';

const rounds = [
  { id: 'r1', leagueId: '1st', matches: [{ id: 'm1', homeGoals: 2, awayGoals: 0 }, { id: 'm2', homeGoals: 1, awayGoals: 1 }] },
  { id: 'r2', leagueId: '1st', matches: [{ id: 'm3', homeGoals: 0, awayGoals: 3 }] },
  { id: 'r3', leagueId: '2nd', matches: [{ id: 'm4', homeGoals: 1, awayGoals: 0 }] },
];
const game = (values = {}) => ({ ...emptyTyperState(), selectedRoundId: 'r1', rounds: values });
const played = predictions => ({ predictions, revealed: true });
const player = (id, name, values) => ({ id, name, game: game(values) });

test('shared ranking applies hit and perfect bonuses in matchday, stage and season without exceeding ten', () => {
  const packs = ['spring', 'autumn'].map((stage, index) => ({
    id: 'pack-' + index, season: 2026, stage, hitMatchId: 'hit-' + index,
    matches: Array.from({ length: 5 }, (_, i) => ({ id: i === 0 ? 'hit-' + index : 'm-' + index + '-' + i,
      leagueId: i % 2 ? '1st' : '3rd', status: 'completed', homeGoals: 2, awayGoals: 0 })),
  }));
  const picks = (pack, correct) => Object.fromEntries(pack.matches.map((match, index) => [match.id, correct.includes(index) ? '1' : '2']));
  const profiles = [
    player('complete', 'Komplet', { 'pack-0': played(picks(packs[0], [0, 1, 2, 3, 4])), 'pack-1': played(picks(packs[1], [0])) }),
    player('four', 'Cztery z hitem', { 'pack-0': played(picks(packs[0], [0, 1, 2, 3])) }),
    player('misshit', 'Cztery bez hitu', { 'pack-0': played(picks(packs[0], [1, 2, 3, 4])) }),
  ];
  expect(buildTyperRanking(profiles, packs).map(entry => entry.points)).toEqual([12, 5, 4]);
  expect(buildTyperRanking(profiles, packs)[0]).toMatchObject({ hits: 6, picks: 10, accuracy: 60, playedRounds: 2 });
  expect(buildTyperRanking(profiles, packs, { stage: 'spring' }).map(entry => entry.points)).toEqual([10, 5, 4]);
  expect(buildTyperRanking(profiles, packs, { stage: 'autumn' })[0].points).toBe(2);
  expect(buildTyperRanking(profiles, packs, { roundId: 'pack-0' })[0].points).toBe(10);
  const revised = [{ ...packs[0], id: 'pack-0-revision-2' }, packs[1]];
  expect(buildTyperRanking(profiles, revised)[0].points).toBe(2);
});

test('migrates existing single-player choices and keeps the source untouched', () => {
  const oldGame = { version: 1, selectedRoundId: 'r1', rounds: { r1: played({ m1: { home: 4, away: 0 }, m2: { home: 0, away: 0 } }) } };
  const original = JSON.stringify(oldGame);
  const state = emptyTyperPlayers(oldGame);
  expect(state.activePlayerId).toBe('local-player');
  expect(state.players[0]).toEqual({ id: 'local-player', name: 'Ty', game: game({ r1: played({ m1: '1', m2: 'X' }) }) });
  expect(JSON.stringify(oldGame)).toBe(original);
  expect(TYPER_PLAYERS_STORAGE_KEY).toBe('mlpn-games-typer-players-v1');
});

test('adding and switching players isolates their choices and selected rounds', () => {
  let state = emptyTyperPlayers(game({ r1: played({ m1: '1', m2: 'X' }) }));
  state = addTyperPlayer(state, '  Ala   Nowak ', 'ala');
  expect(state.activePlayerId).toBe('ala');
  expect(state.players[1].name).toBe('Ala Nowak');
  expect(state.players[1].game.rounds).toEqual({});
  state = updateActiveTyperGame(state, { ...game({ r2: played({ m3: '2' }) }), selectedRoundId: 'r2' });
  state = changeActiveTyperPlayer(state, 'local-player');
  expect(state.players[0].game.rounds.r1.predictions).toEqual({ m1: '1', m2: 'X' });
  expect(state.players[0].game.selectedRoundId).toBe('r1');
  expect(state.players[1].game.selectedRoundId).toBe('r2');
  expect(state.players[0].game.rounds.r2).toBeUndefined();
  expect(changeActiveTyperPlayer(state, 'missing')).toBe(state);
  expect(changeActiveTyperPlayer(state, 'local-player')).toBe(state);
});

test('validates nicknames and unique player IDs without silently truncating new input', () => {
  const state = addTyperPlayer(emptyTyperPlayers(), 'Łukasz', 'lukasz');
  expect(getTyperPlayerNameError(state, ' łUKASZ ')).toContain('już istnieje');
  expect(getTyperPlayerNameError(state, ' \n ')).toContain('Wpisz');
  expect(getTyperPlayerNameError(state, 'a'.repeat(33))).toContain('32');
  expect(getTyperPlayerNameError(state, 'Lukasz')).toBe('');
  expect(addTyperPlayer(state, 'łukasz', 'new')).toBe(state);
  expect(addTyperPlayer(state, 'Piotr', 'lukasz')).toBe(state);
  expect(addTyperPlayer(state, 'Piotr', '')).toBe(state);
  expect(addTyperPlayer(state, 'Piotr', {})).toBe(state);
});

test('renames the chosen player without changing any saved game or selected profile', () => {
  const state = addTyperPlayer(emptyTyperPlayers(game({ r1: played({ m1: '1', m2: 'X' }) })), 'Ala', 'ala');
  expect(getTyperPlayerNameError(state, 'ty', 'local-player')).toBe('');
  const renamed = renameTyperPlayer(state, 'local-player', '  Mateusz  ');
  expect(renamed.players[0].name).toBe('Mateusz');
  expect(renamed.players[0].game).toBe(state.players[0].game);
  expect(renamed.activePlayerId).toBe('ala');
  expect(renameTyperPlayer(state, 'local-player', 'ala')).toBe(state);
  expect(renameTyperPlayer(state, 'missing', 'Ola')).toBe(state);
});

test('normalizes malformed profiles and chooses an existing active player', () => {
  const fallback = game({ r1: played({ m1: '1', m2: 'X' }) });
  for (const invalid of [null, {}, [], { version: 2, players: [] }, { version: 1, players: {} }, { version: 1, players: [null] }]) {
    expect(cleanTyperPlayers(invalid, fallback)).toEqual(emptyTyperPlayers(fallback));
  }
  const state = cleanTyperPlayers({ version: 1, activePlayerId: 'missing', players: [
    null, { id: 'a', name: '  Ala  ', game: fallback }, { id: 'a', name: 'Duplicate' }, { id: 'b', name: '' },
    { id: '', name: 'Bad' }, { id: 'c', name: 'a'.repeat(40), game: { version: 900 } },
  ] }, fallback);
  expect(state.activePlayerId).toBe('a');
  expect(state.players.map(item => item.id)).toEqual(['a', 'b', 'c']);
  expect(state.players[0].game).toEqual(fallback);
  expect(state.players[1].name).toBe('Gracz 4');
  expect(state.players[2].name).toHaveLength(32);
  expect(state.players[2].game).toEqual(emptyTyperState());
  expect(cleanTyperPlayers(JSON.parse(JSON.stringify(state)))).toEqual(state);
});

test('protects the profile count while allowing existing players to rename', () => {
  const players = Array.from({ length: 50 }, (_, index) => player('p' + index, 'Gracz ' + index, {}));
  const state = { version: 1, activePlayerId: 'p0', players };
  expect(getTyperPlayerNameError(state, 'Kolejny')).toContain('50');
  expect(getTyperPlayerNameError(state, 'Nowa nazwa', 'p0')).toBe('');
  expect(addTyperPlayer(state, 'Kolejny', 'p50')).toBe(state);
  expect(cleanTyperPlayers({ ...state, players: [...players, player('p50', 'Extra')] }).players).toHaveLength(50);
});

test('recovers a malformed migrated profile from its original game without reviving a valid reset', () => {
  const fallback = game({ r1: played({ m1: '1', m2: 'X' }) });
  const state = { version: 1, activePlayerId: 'local-player', players: [
    { id: 'local-player', name: 'Mateusz' }, { id: 'other', name: 'Ala' },
  ] };
  const recovered = cleanTyperPlayers(state, fallback);
  expect(recovered.players[0].game).toEqual(fallback);
  expect(recovered.players[1].game).toEqual(emptyTyperState());
  const reset = { ...state, players: [{ ...state.players[0], game: emptyTyperState() }] };
  expect(cleanTyperPlayers(reset, fallback).players[0].game).toEqual(emptyTyperState());
});

test('ranks by points, assigns shared competition places and leaves unplayed players unranked', () => {
  const ranking = buildTyperRanking([
    player('new', 'Adam', {}),
    player('zero', 'Zbyszek', { r1: played({ m1: '2', m2: '1' }) }),
    player('ala', 'Ala', { r1: played({ m1: '1', m2: 'X' }) }),
    player('ola', 'Ola', { r1: played({ m1: '1', m2: '2' }), r2: played({ m3: '2' }) }),
  ], rounds);
  expect(ranking.map(item => [item.id, item.rank, item.points])).toEqual([['ala', 1, 2], ['ola', 1, 2], ['zero', 3, 0], ['new', null, 0]]);
  expect(ranking[0]).toEqual({ id: 'ala', name: 'Ala', points: 2, hits: 2, picks: 2, playedRounds: 1, accuracy: 100, rank: 1 });
  expect(ranking[1]).toMatchObject({ picks: 3, playedRounds: 2, accuracy: 67, rank: 1 });
  expect(ranking[2].accuracy).toBe(0);
  expect(ranking[3].accuracy).toBeNull();
});

test('only complete revealed rounds in the supplied season count and no scores are cached', () => {
  const source = player('a', 'Ala', {
    r1: played({ m1: '1', m2: 'X', stale: '1' }),
    r2: { predictions: { m3: '2' }, revealed: false },
    r3: played({}),
    previousSeason: played({ m1: '1' }),
  });
  expect(buildTyperRanking([source], rounds)[0]).toMatchObject({ points: 2, picks: 2, playedRounds: 1 });
  const changed = [{ ...rounds[0], matches: [{ ...rounds[0].matches[0], homeGoals: 0, awayGoals: 2 }, rounds[0].matches[1]] }];
  expect(buildTyperRanking([source], changed)[0].points).toBe(1);
  expect(buildTyperRanking([source], [{ ...rounds[0], matches: [...rounds[0].matches, { id: 'new', homeGoals: 0, awayGoals: 0 }] }])[0].rank).toBeNull();
});

test('uses one competition across leagues, filters matchday and never mixes unavailable seasons', () => {
  const profiles = [player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }), r2: played({ m3: '2' }), r3: played({ m4: '1' }) })];
  expect(buildTyperRanking(profiles, rounds)[0].points).toBe(4);
  expect(buildTyperRanking(profiles, rounds, { roundId: 'r1' })[0].points).toBe(2);
  expect(buildTyperRanking(profiles, [])[0].rank).toBeNull();
});

test('matchday, spring, autumn and whole season use distinct totals across leagues', () => {
  const stagedRounds = [{ ...rounds[0], stage: 'spring' }, { ...rounds[1], stage: 'autumn' }, { ...rounds[2], stage: 'autumn' }];
  const profiles = [player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }), r2: played({ m3: '2' }), r3: played({ m4: '1' }) })];
  expect(buildTyperRanking(profiles, stagedRounds, { roundId: 'r2' })[0]).toMatchObject({ points: 1, playedRounds: 1 });
  expect(buildTyperRanking(profiles, stagedRounds, { stage: 'spring' })[0]).toMatchObject({ points: 2, playedRounds: 1 });
  expect(buildTyperRanking(profiles, stagedRounds, { stage: 'autumn' })[0]).toMatchObject({ points: 2, playedRounds: 2 });
  expect(buildTyperRanking(profiles, stagedRounds)[0]).toMatchObject({ points: 4, playedRounds: 3 });
  expect(buildTyperRanking(profiles, stagedRounds, { stage: 'spring', roundId: 'r2' })[0].rank).toBeNull();
});

test('unknown or missing stage never silently falls back to the entire season', () => {
  const profiles = [player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }) })];
  expect(buildTyperRanking(profiles, rounds, { stage: 'spring' })[0]).toMatchObject({ points: 0, playedRounds: 0, rank: null });
  expect(buildTyperRanking(profiles, [{ ...rounds[0], stage: 'spring' }], { stage: 'bad' })[0].rank).toBeNull();
  expect(buildTyperRanking(profiles, rounds)[0].points).toBe(2);
});

test('duplicate source rounds, matches or players cannot multiply points', () => {
  const source = player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }) });
  const duplicated = { ...rounds[0], matches: [...rounds[0].matches, rounds[0].matches[0]] };
  const ranking = buildTyperRanking([source, source], [duplicated, rounds[0], ...rounds]);
  expect(ranking).toHaveLength(1);
  expect(ranking[0]).toMatchObject({ points: 2, picks: 2, playedRounds: 1 });
  expect(buildTyperRanking([source], rounds)).toEqual(buildTyperRanking([source], rounds));
});

test('reset removes only the reset round contribution instead of accumulating replays', () => {
  const source = player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }), r2: played({ m3: '2' }) });
  const reset = { ...source, game: resetTyperRound(source.game, 'r1') };
  expect(buildTyperRanking([reset], rounds)[0]).toMatchObject({ points: 1, picks: 1, playedRounds: 1 });
  const replay = { ...reset, game: game({ ...reset.game.rounds, r1: played({ m1: '2', m2: 'X' }) }) };
  expect(buildTyperRanking([replay], rounds)[0]).toMatchObject({ points: 2, picks: 3, playedRounds: 2 });
  expect(buildTyperRanking([source], rounds)[0].points).toBe(3);
});

test('invalid results and predictions do not award points or rank a player', () => {
  const source = player('a', 'Ala', { r1: played({ m1: '1', m2: 'X' }) });
  const invalidRound = { ...rounds[0], matches: [{ ...rounds[0].matches[0], homeGoals: null }, rounds[0].matches[1]] };
  expect(buildTyperRanking([source], [invalidRound])[0]).toMatchObject({ rank: null, points: 0, picks: 0 });
  expect(buildTyperRanking([source], [{ ...rounds[0], matches: [...rounds[0].matches, null] }])[0].rank).toBeNull();
  expect(buildTyperRanking([player('b', 'B', { r1: played({ m1: 'incorrect', m2: 'X' }) })], rounds)[0].rank).toBeNull();
  expect(buildTyperRanking([null, { id: '' }, source], [null, { id: 'empty', matches: [] }])[0].rank).toBeNull();
});
