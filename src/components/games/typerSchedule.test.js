import { emptyTyperSchedule, cleanTyperSchedule, getTyperRoundErrors, saveTyperRound,
  buildTyperMatchPool, buildOrganizerTyperRounds, isLocalTyperPreview } from './typerSchedule';

const fixtures = Array.from({ length: 6 }, (_, index) => ({
  id: `m${index + 1}`, league: ['1st', '2nd', '3rd'][index % 3], round: [12, 10, 14][index % 3],
  home: `Gospodarze ${index + 1}`, away: `Goście ${index + 1}`, homeTeamId: `h${index}`, awayTeamId: `a${index}`,
  homeGoals: null, awayGoals: null, date: '2026-09-01', time: '18:00', status: 'scheduled',
}));
const pool = buildTyperMatchPool([], fixtures, 2026);
const draft = { season: 2026, number: 1, stage: 'autumn', matchIds: pool.slice(0, 5).map(match => match.id), hitMatchId: 'm3' };
const published = () => saveTyperRound(emptyTyperSchedule(), draft, pool);

test.each(['localhost', '127.0.0.1', '[::1]', '::1', 'LOCALHOST'])('allows exact local preview hostname %s', host => {
  expect(isLocalTyperPreview(host)).toBe(true);
});
test.each(['mlpn.pl', 'localhost.example.com', '127.0.0.1.example.com', '', null, 'localhost:4197'])('does not enable local writes for %p', host => {
  expect(isLocalTyperPreview(host)).toBe(false);
});

test('publishes exactly five organizer-picked matches across leagues and different matchdays with one hit', () => {
  const state = published();
  const rounds = buildOrganizerTyperRounds(state, pool, 2026);
  expect(rounds).toHaveLength(1);
  expect(rounds[0]).toMatchObject({ season: 2026, number: 1, round: 1, stage: 'autumn', label: 'Kolejka 1 · 2026', hasResults: false });
  expect(rounds[0].matches.map(match => match.id)).toEqual(draft.matchIds);
  expect(rounds[0].matches.filter(match => match.isHit).map(match => match.id)).toEqual(['m3']);
  expect(rounds[0].matches.map(match => match.leagueRound)).toEqual([12, 10, 14, 12, 10]);
  expect(rounds[0].id).toBe(`typer:2026:${state.rounds[0].id}:1`);
  expect(rounds[0].leagueId).toBeUndefined();
  expect(buildOrganizerTyperRounds(state, pool, 2025)).toEqual([]);
});

test.each([4, 6])('rejects publishing %i matches instead of silently taking the first five', count => {
  expect(() => saveTyperRound(emptyTyperSchedule(), { ...draft, matchIds: pool.slice(0, count).map(match => match.id) }, pool)).toThrow('dokładnie 5');
});

test('rejects duplicate matches, an absent or foreign hit and unknown or cross-season matches', () => {
  for (const patch of [
    { matchIds: ['m1', 'm2', 'm3', 'm4', 'm4'] }, { hitMatchId: '' }, { hitMatchId: 'm6' },
    { matchIds: ['m1', 'm2', 'm3', 'm4', 'unknown'] }, { season: 2025 }, { stage: 'bad' }, { number: 0 },
  ]) expect(getTyperRoundErrors({ ...draft, ...patch }, pool).length).toBeGreaterThan(0);
  expect(getTyperRoundErrors(draft, pool)).toEqual([]);
});

test('incomplete drafts are retained but never become playable or overwrite another numbered round', () => {
  expect(saveTyperRound(emptyTyperSchedule(), { season: 2026, number: 2, stage: 'spring' }, pool, { publish: false }).rounds[0].matchIds).toEqual([]);
  const state = saveTyperRound(emptyTyperSchedule(), { ...draft, matchIds: ['m1'], hitMatchId: '' }, pool, { publish: false });
  expect(state.rounds[0]).toMatchObject({ matchIds: ['m1'], hitMatchId: '', published: false, revision: 1 });
  expect(buildOrganizerTyperRounds(state, pool, 2026)).toEqual([]);
  expect(() => saveTyperRound(state, draft, pool)).toThrow('już istnieje');
  const finished = saveTyperRound(state, { ...draft, id: state.rounds[0].id }, pool);
  expect(finished.rounds).toHaveLength(1);
  expect(finished.rounds[0].published).toBe(true);
});

test('changing an already-published match set, hit or stage creates a new prediction key', () => {
  const state = published();
  const config = state.rounds[0];
  const originalId = buildOrganizerTyperRounds(state, pool, 2026)[0].id;
  for (const patch of [{ hitMatchId: 'm1' }, { stage: 'spring' }, { matchIds: ['m1', 'm2', 'm3', 'm4', 'm6'] }]) {
    const changed = saveTyperRound(state, { ...config, ...patch }, pool);
    expect(changed.rounds[0]).toMatchObject({ id: config.id, revision: 2 });
    expect(buildOrganizerTyperRounds(changed, pool, 2026)[0].id).not.toBe(originalId);
  }
  expect(state.rounds[0].revision).toBe(1);
});

test('unchanged saves and reordering keep player predictions, including withdraw and republish', () => {
  const state = published();
  const config = state.rounds[0];
  expect(saveTyperRound(state, config, pool).rounds[0].revision).toBe(1);
  expect(saveTyperRound(state, { ...config, matchIds: [...config.matchIds].reverse() }, pool).rounds[0].revision).toBe(1);
  const withdrawn = saveTyperRound(state, config, pool, { publish: false });
  expect(buildOrganizerTyperRounds(withdrawn, pool, 2026)).toEqual([]);
  expect(saveTyperRound(withdrawn, config, pool).rounds[0].revision).toBe(1);
  const editedDraft = saveTyperRound(withdrawn, { ...config, hitMatchId: 'm2' }, pool, { publish: false });
  expect(editedDraft.rounds[0].revision).toBe(1);
  expect(saveTyperRound(cleanTyperSchedule(editedDraft), editedDraft.rounds[0], pool).rounds[0].revision).toBe(2);
});

test('malformed stored six-match or duplicate publications cannot become valid five-match packs', () => {
  for (const matchIds of [pool.map(match => match.id), ['m1', 'm2', 'm3', 'm4', 'm4'], ['m1', 'm2', 'm3', 'm4', null]]) {
    const state = cleanTyperSchedule({ version: 1, rounds: [{ ...draft, id: 'bad', matchIds, published: true }] });
    expect(state.rounds[0].published).toBe(false);
    expect(state.rounds[0].matchIds.length).toBeLessThanOrEqual(5);
    expect(buildOrganizerTyperRounds(state, pool, 2026)).toEqual([]);
  }
  expect(cleanTyperSchedule(null)).toEqual(emptyTyperSchedule());
  expect(cleanTyperSchedule({ version: 2, rounds: [] })).toEqual(emptyTyperSchedule());
});

test('missing or cancelled selected match invalidates the whole publication without substitute matches', () => {
  const state = published();
  expect(buildOrganizerTyperRounds(state, pool.filter(match => match.id !== 'm2'), 2026)).toEqual([]);
  expect(buildOrganizerTyperRounds(state, pool.map(match => match.id === 'm2' ? { ...match, status: 'cancelled' } : match), 2026)).toEqual([]);
});

test('result rows override fixture null scores; future scores stay null and only five completed results unlock scoring', () => {
  expect(pool[0].homeGoals).toBeNull();
  const completed = fixtures.slice(0, 5).map(match => ({ ...match, status: 'completed', homeGoals: 2, awayGoals: 0 }));
  const actual = buildTyperMatchPool(completed, fixtures, 2026);
  expect(actual.find(match => match.id === 'm1')).toMatchObject({ homeGoals: 2, awayGoals: 0, status: 'completed' });
  expect(actual.find(match => match.id === 'm6').homeGoals).toBeNull();
  expect(buildOrganizerTyperRounds(published(), actual, 2026)[0].hasResults).toBe(true);
  const missingScore = actual.map(match => match.id === 'm1' ? { ...match, homeGoals: null } : match);
  expect(buildOrganizerTyperRounds(published(), missingScore, 2026)[0].hasResults).toBe(false);
});

test('pool excludes walkovers, cancelled and placeholder teams, preserving real team and match links', () => {
  const invalid = [
    { ...fixtures[0], id: 'wo', status: 'walkover_home' }, { ...fixtures[0], id: 'cancel', status: 'cancelled' },
    { ...fixtures[0], id: 'placeholder', home: 'Pauza' }, { ...fixtures[0], id: 'other', league: 'unknown' },
  ];
  const matches = buildTyperMatchPool([], [...fixtures, ...invalid], '2026');
  expect(matches).toHaveLength(6);
  expect(matches[0].home.href).toBe('/druzyna/Gospodarze%201?sezon=2026');
  expect(matches[0].href).toBe('/mecz/m1?sezon=2026');
  expect(buildTyperMatchPool([], fixtures, null)).toEqual([]);
});

test('season-tagged records cannot be reassigned to the selected season while its data are loading', () => {
  const oldSeason = fixtures.map(match => ({ ...match, season: 2025 }));
  expect(buildTyperMatchPool([], oldSeason, 2026)).toEqual([]);
  expect(buildTyperMatchPool([], oldSeason, 2025)).toHaveLength(6);
  const actualSeason = { ...fixtures[0], season: 2026 };
  expect(buildTyperMatchPool([], [...oldSeason, actualSeason], 2026).map(match => match.id)).toEqual(['m1']);
});

test('unconfirmed source results stay missing even when the legacy mapper supplies zero defaults', () => {
  const complete = fixtures.slice(0, 5).map(match => ({ ...match, season: 2026, status: 'completed', homeGoals: 0, awayGoals: 0, resultConfirmed: true }));
  const unconfirmed = complete.map(match => match.id === 'm2' ? { ...match, resultConfirmed: false } : match);
  const mapped = buildTyperMatchPool(unconfirmed, fixtures, 2026);
  expect(mapped.find(match => match.id === 'm1')).toMatchObject({ homeGoals: 0, awayGoals: 0 });
  expect(mapped.find(match => match.id === 'm2')).toMatchObject({ homeGoals: null, awayGoals: null, status: 'completed' });
  expect(buildOrganizerTyperRounds(published(), mapped, 2026)[0].hasResults).toBe(false);
  expect(buildOrganizerTyperRounds(published(), buildTyperMatchPool(complete, fixtures, 2026), 2026)[0].hasResults).toBe(true);
});

test('sanitizes duplicate ids and same-season round numbers without merging unrelated seasons', () => {
  const original = published().rounds[0];
  const state = cleanTyperSchedule({ version: 1, rounds: [original, original, { ...original, id: 'duplicate-number' }, { ...original, id: 'another-season', season: 2027 }] });
  expect(state.rounds.map(round => round.id)).toEqual([original.id, 'another-season']);
  expect(cleanTyperSchedule(JSON.parse(JSON.stringify(state)))).toEqual(state);
});
