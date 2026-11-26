import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import TyperLeaderboard from './TyperLeaderboard';

const rounds = [
  { id: 'r1', season: 2026, stage: 'spring', label: 'Kolejka 1 · 2026', matches: [{ id: 'm1', homeGoals: 2, awayGoals: 0 }, { id: 'm2', homeGoals: 0, awayGoals: 0 }] },
  { id: 'r2', season: 2026, stage: 'autumn', label: 'Kolejka 2 · 2026', matches: [{ id: 'm3', homeGoals: 0, awayGoals: 2 }] },
];
const game = value => ({ version: 2, selectedRoundId: 'r1', rounds: value });
const players = [
  { id: 'a', name: 'Piotr', game: game({ r1: { revealed: true, predictions: { m1: '1', m2: 'X' } } }) },
  { id: 'b', name: 'Mateusz', game: game({ r1: { revealed: true, predictions: { m1: '1', m2: '1' } }, r2: { revealed: true, predictions: { m3: '2' } } }) },
  { id: 'c', name: 'Nowy gracz z bardzo długim nazwiskiem', game: game({}) },
];
let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const render = async props => act(async () => root.render(<TyperLeaderboard players={players} rounds={rounds} activePlayerId="a" selectedRoundId="r1" {...props} />));
const row = id => host.querySelector('[data-player-id="' + id + '"]');
const field = name => host.querySelector('select[id$="-' + name + '"]');
const choose = async (name, value) => act(async () => Simulate.change(field(name), { target: { value } }));
const points = id => row(id).querySelector('.mlpn-typer-ranking-points').textContent;

test('shows actual local participants, shared ranks, current player and complete long names', async () => {
  await render();
  expect([...field('scope').options].map(option => option.textContent)).toEqual(['Kolejka', 'Runda', 'Sezon']);
  expect(field('scope').value).toBe('season');
  expect(host.querySelector('.mlpn-typer-ranking-round').textContent).toBe('Sezon 2026');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(3);
  expect(row('a').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('1');
  expect(row('b').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('1');
  expect(row('a').classList.contains('is-current')).toBe(true);
  expect(row('a').querySelector('small').textContent).toBe('Ty');
  expect(points('a')).toBe('2');
  expect(row('c').textContent).toContain(players[2].name);
  expect(row('c').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('—');
  expect(host.textContent).toContain('Ranking treningowy · gracze z tej przeglądarki.');
  expect(host.querySelector('.mlpn-typer-ranking-rules').textContent).toContain('Komplet 5 trafień: 10 pkt');
});

test('one shared competition has independent matchday selection and no league filter', async () => {
  await render();
  expect(field('league')).toBeNull();
  expect(host.querySelectorAll('select')).toHaveLength(1);
  await choose('scope', 'round');
  expect(host.querySelectorAll('select')).toHaveLength(2);
  expect(field('matchday').value).toBe('r1');
  expect(points('a')).toBe('2');
  expect(row('b').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('2');
  await choose('matchday', 'r2');
  expect(host.querySelector('.mlpn-typer-ranking-round').textContent).toBe(rounds[1].label);
  expect(points('a')).toBe('0');
  expect(points('b')).toBe('1');
  await choose('scope', 'season');
  expect(points('b')).toBe('2');
});

test('draft-only participants are unranked and empty action returns to game', async () => {
  const onPlay = jest.fn();
  await render({ players: [{ id: 'a', name: 'Piotr', game: game({ r1: { revealed: false, predictions: { m1: '1', m2: 'X' } } }) }], onPlay });
  expect(row('a').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('—');
  await act(async () => Simulate.click(host.querySelector('.mlpn-typer-ranking-empty button')));
  expect(onPlay).toHaveBeenCalledTimes(1);
});

test('handles no players or rounds without fictitious participants', async () => {
  await render({ players: [], rounds: [], selectedRoundId: null });
  expect(host.querySelector('table')).toBeNull();
  expect(host.querySelector('.mlpn-typer-ranking-empty')).not.toBeNull();
  expect(host.textContent).not.toContain('NaN');
});

test('withdrawn selected matchday falls back to another matchday instead of season totals', async () => {
  await render(); await choose('scope', 'round'); await choose('matchday', 'r2');
  await render({ rounds: [rounds[0]], selectedRoundId: 'missing' });
  expect(field('scope').value).toBe('round');
  expect(field('matchday').value).toBe('r1');
  expect(points('a')).toBe('2');
});

test('organizer stages isolate spring and autumn points from season totals', async () => {
  const extra = { id: 'r3', season: 2026, stage: 'autumn', label: 'Kolejka 3 · 2026', matches: [{ id: 'm4', homeGoals: 1, awayGoals: 1 }] };
  const withAutumn = players.map(player => player.id === 'a' ? { ...player, game: game({ ...player.game.rounds, r3: { revealed: true, predictions: { m4: 'X' } } }) } : player);
  await render({ rounds: [...rounds, extra], players: withAutumn });
  expect(points('a')).toBe('3');
  await choose('scope', 'stage');
  expect(field('stage').value).toBe('spring');
  expect(host.querySelector('.mlpn-typer-ranking-round').textContent).toBe('Runda wiosenna · Sezon 2026');
  expect(points('a')).toBe('2');
  expect(points('b')).toBe('1');
  await choose('stage', 'autumn');
  expect(points('a')).toBe('1');
  expect(points('b')).toBe('1');
  await choose('scope', 'season');
  expect(points('a')).toBe('3');
  expect(points('b')).toBe('2');
});

test('stage starts from current matchday and zero-point completed attempts remain ranked', async () => {
  const zeroPlayer = { id: 'a', name: 'Piotr', game: game({ r2: { revealed: true, predictions: { m3: '1' } } }) };
  await render({ players: [zeroPlayer], selectedRoundId: 'r2' }); await choose('scope', 'stage');
  expect(field('stage').value).toBe('autumn');
  expect(points('a')).toBe('0');
  expect(row('a').querySelector('.mlpn-typer-ranking-medal').textContent).toBe('1');
  expect(host.querySelector('.mlpn-typer-ranking-empty')).toBeNull();
});

test('missing or partial stage metadata never silently falls back to season totals', async () => {
  await render({ rounds: rounds.map(round => ({ ...round, stage: null })) });
  expect(points('a')).toBe('2');
  await choose('scope', 'stage');
  expect(host.textContent).toContain('Brak podziału na rundy dla tego sezonu.');
  expect(host.querySelector('table')).toBeNull();
  expect(host.querySelector('.mlpn-typer-ranking-personal')).toBeNull();
  await choose('stage', 'autumn');
  await render({ rounds: [rounds[0], { ...rounds[1], stage: null }] });
  expect(host.querySelector('table')).toBeNull();
});

test('empty stage and missing matchday show explicit empty states', async () => {
  await render({ rounds: [rounds[0]] }); await choose('scope', 'stage'); await choose('stage', 'autumn');
  expect(host.textContent).toContain('Brak kolejek w tej rundzie.');
  expect(host.querySelector('table')).toBeNull();
  await render({ rounds: [], selectedRoundId: null }); await choose('scope', 'round');
  expect(field('scope').value).toBe('round');
  expect(host.textContent).toContain('Brak kolejek do wyświetlenia.');
  expect(host.querySelector('table')).toBeNull();
});

test('empty ranking action opens independently selected matchday or stage', async () => {
  const onPlay = jest.fn();
  await render({ players: [{ id: 'a', name: 'Piotr', game: game({}) }], onPlay });
  await choose('scope', 'round'); await choose('matchday', 'r2');
  await act(async () => Simulate.click(host.querySelector('.mlpn-typer-ranking-empty button')));
  expect(onPlay).toHaveBeenLastCalledWith('r2');
  await choose('scope', 'stage');
  await act(async () => Simulate.click(host.querySelector('.mlpn-typer-ranking-empty button')));
  expect(onPlay).toHaveBeenLastCalledWith('r1');
});
