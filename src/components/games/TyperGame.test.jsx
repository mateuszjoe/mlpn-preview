import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import TyperGame from './TyperGame';
import { TYPER_STORAGE_KEY, LEGACY_TYPER_STORAGE_KEY } from './typerEngine';
import { TYPER_PLAYERS_STORAGE_KEY } from './typerRanking';

const rounds = [
  { id: 'r1', label: 'I Liga · 2026 · Kolejka 1', matches: [
    { id: 'm1', home: { name: 'Al Mar', href: '/druzyna/al-mar' }, away: { name: 'Starszaki', href: '/druzyna/starszaki' }, homeGoals: 2, awayGoals: 1, href: '/mecz/m1' },
    { id: 'm2', home: { name: 'Lider' }, away: { name: 'Fanatycy' }, homeGoals: 0, awayGoals: 0, href: '/mecz/m2' },
  ] },
  { id: 'r2', label: 'I Liga · 2026 · Kolejka 2', matches: [
    { id: 'm3', home: { name: 'FC Zieloni' }, away: { name: 'Lider' }, homeGoals: 5, awayGoals: 1, href: '/mecz/m3' },
  ] },
];
let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); jest.restoreAllMocks(); });
const render = async (value = rounds) => act(async () => root.render(<TyperGame rounds={value} />));
const button = text => [...host.querySelectorAll('button')].find(item => item.textContent.includes(text));
const click = async text => act(async () => Simulate.click(button(text)));
const choiceButton = (index, value) => host.querySelectorAll('.mlpn-typer-choices')[index].querySelectorAll('button')[['1', 'X', '2'].indexOf(value)];
const pick = async (index, value) => act(async () => Simulate.click(choiceButton(index, value)));
const submit = async () => act(async () => Simulate.submit(host.querySelector('form')));
const select = async id => act(async () => Simulate.change(host.querySelector('select[id$="-round"]'), { target: { value: id } }));

test('FC Faworyt uses the bundled crest when the source is missing or points to storage', async () => {
  const withLogo = logo => [{ ...rounds[0], matches: [{ ...rounds[0].matches[0],
    away: { name: 'Fc Faworyt', logo } }] }];
  await render(withLogo(''));
  expect(choiceButton(0, '2').querySelector('img').getAttribute('src')).toBe('/fc faworyt.png');
  await render(withLogo('https://example.supabase.co/storage/v1/object/public/team-logos/missing.png'));
  expect(choiceButton(0, '2').querySelector('img').getAttribute('src')).toBe('/fc faworyt.png');
  expect(choiceButton(0, '2').textContent).toContain('Fc Faworyt');
});

test('failed external crest falls back locally and failed local asset becomes a shield without retry loops', async () => {
  const withLogo = logo => [{ ...rounds[0], matches: [{ ...rounds[0].matches[0],
    away: { name: 'FC Faworyt', logo } }] }];
  await render(withLogo('https://club.example/new-logo.png'));
  let crest = choiceButton(0, '2').querySelector('.mlpn-typer-crest');
  expect(crest.querySelector('img').getAttribute('src')).toBe('https://club.example/new-logo.png');
  await act(async () => Simulate.error(crest.querySelector('img')));
  expect(crest.querySelector('img').getAttribute('src')).toBe('/fc faworyt.png');
  await act(async () => Simulate.error(crest.querySelector('img')));
  expect(crest.querySelector('img')).toBeNull();
  expect(crest.querySelector('svg')).not.toBeNull();
  await render(withLogo('https://club.example/repaired-logo.png'));
  crest = choiceButton(0, '2').querySelector('.mlpn-typer-crest');
  expect(crest.querySelector('img').getAttribute('src')).toBe('https://club.example/repaired-logo.png');
});

test('unknown team with a broken logo keeps its name and a visible placeholder', async () => {
  await render([{ ...rounds[0], matches: [{ ...rounds[0].matches[0],
    away: { name: 'Nowa drużyna', logo: '/missing-new-team.png' } }] }]);
  const button = choiceButton(0, '2');
  await act(async () => Simulate.error(button.querySelector('img')));
  expect(button.querySelector('img')).toBeNull();
  expect(button.querySelector('.mlpn-typer-crest svg')).not.toBeNull();
  expect(button.textContent).toContain('Nowa drużyna');
});

test('offers one-click 1X2 team or draw choices and no score fields', async () => {
  await render();
  expect(host.querySelectorAll('input')).toHaveLength(0);
  expect(host.querySelectorAll('.mlpn-typer-choice')).toHaveLength(6);
  expect(choiceButton(0, '1').getAttribute('aria-label')).toBe('1 — Al Mar, mecz 1');
  expect(choiceButton(0, 'X').textContent).toContain('Remis');
  await pick(0, '1'); await pick(0, '2');
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('false');
  expect(choiceButton(0, '2').getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
});

test('hides scores until all choices are made, then scores one point and locks choices', async () => {
  await render();
  expect(host.querySelector('.mlpn-typer-result')).toBeNull();
  expect(host.querySelectorAll('a')).toHaveLength(0);
  await pick(0, '1'); await submit();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Wybierz drużynę lub remis');
  expect(document.activeElement).toBe(choiceButton(1, '1'));
  await pick(1, 'X'); await submit();
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
  expect(host.querySelectorAll('.mlpn-typer-result')).toHaveLength(2);
  expect(host.querySelector('a[href="/mecz/m1"]')).not.toBeNull();
  expect(host.querySelector('a[href="/druzyna/al-mar"]')).not.toBeNull();
  expect([...host.querySelectorAll('.mlpn-typer-choice')].every(item => item.disabled)).toBe(true);
  await pick(0, '2');
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
});

test('restores choices and active round after remount without mixing rounds', async () => {
  await render(); await pick(0, '1');
  await select('r2'); await pick(0, 'X'); await click('Zapisz typy');
  expect(host.querySelector('[role="status"]').textContent).toContain('Typy zapisane');
  await act(async () => root.unmount()); root = createRoot(host); await render();
  expect(host.querySelector('select').value).toBe('r2');
  expect(choiceButton(0, 'X').getAttribute('aria-pressed')).toBe('true');
  await select('r1');
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
});

test('reset requires confirmation and leaves another round untouched', async () => {
  await render(); await pick(0, '1'); await select('r2'); await pick(0, '2');
  await click('Wyczyść typy'); await click('Anuluj');
  expect(choiceButton(0, '2').getAttribute('aria-pressed')).toBe('true');
  await click('Wyczyść typy'); await click('Tak, zacznij od nowa');
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
  await select('r1'); expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
});

test('works with malformed data or blocked localStorage and reports save failure', async () => {
  window.localStorage.setItem(TYPER_STORAGE_KEY, '{invalid');
  await render(); expect(host.querySelectorAll('.mlpn-typer-choice')).toHaveLength(6);
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded'); });
  await pick(0, '1'); await pick(1, 'X'); await click('Zapisz typy');
  expect(host.querySelector('[role="alert"]').textContent).toContain('nie pozwala zapisać gry');
  expect(host.querySelector('.mlpn-typer-notice')).toBeNull();
  await submit(); expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
});

test('migrates old score predictions to 1X2, preserves reveal and keeps original backup', async () => {
  const legacy = JSON.stringify({ version: 1, selectedRoundId: 'r1', rounds: { r1: { revealed: true,
    predictions: { m1: { home: '8', away: '4' }, m2: { home: '1', away: '1' } } } } });
  window.localStorage.setItem(LEGACY_TYPER_STORAGE_KEY, legacy);
  await render();
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
  expect(choiceButton(1, 'X').getAttribute('aria-pressed')).toBe('true');
  expect(choiceButton(0, '1').disabled).toBe(true);
  expect(JSON.parse(localStorage.getItem(TYPER_STORAGE_KEY)).version).toBe(2);
  expect(localStorage.getItem(LEGACY_TYPER_STORAGE_KEY)).toBe(legacy);
  await click('Spróbuj ponownie'); await click('Tak, zacznij od nowa');
  expect(host.querySelector('.mlpn-typer-summary')).toBeNull();
  expect(choiceButton(0, '1').disabled).toBe(false);
});

test('does not revive old scores after the user resets a v2 round', async () => {
  localStorage.setItem(LEGACY_TYPER_STORAGE_KEY, JSON.stringify({ version: 1, rounds: { r1: { predictions: { m1: { home: '1', away: '0' } } } } }));
  localStorage.setItem(TYPER_STORAGE_KEY, JSON.stringify({ version: 2, selectedRoundId: 'r1', rounds: {} }));
  await render();
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
});

test('unlocks an incomplete saved round when the archive gains a match', async () => {
  localStorage.setItem(TYPER_STORAGE_KEY, JSON.stringify({ version: 2, selectedRoundId: 'r1', rounds: { r1: { revealed: true, predictions: { m1: '1' } } } }));
  await render(); await pick(1, 'X'); await submit();
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
});

test('handles unavailable organizer packs and then displays a loaded round', async () => {
  await render([]); expect(host.textContent).toContain('Organizator nie wyznaczył jeszcze spotkań do typera.');
  expect(host.querySelector('form')).toBeNull();
  await render(); expect(host.querySelectorAll('.mlpn-typer-choice')).toHaveLength(6);
});

const organizerPack = {
  id: 'typer:2026:round-1:1', label: 'Kolejka 1 · 2026', season: '2026', number: 1, stage: 'Jesień', hitMatchId: 'pick-3', hasResults: false,
  matches: Array.from({ length: 5 }, (_, index) => ({
    id: `pick-${index + 1}`, home: { name: `Gospodarze ${index + 1}` }, away: { name: `Goście ${index + 1}` },
    homeGoals: null, awayGoals: null, status: 'scheduled', isHit: index === 2,
    leagueName: ['I Liga', 'II Liga', 'III Liga'][index % 3], date: '2026-12-05', time: '18:00',
  })),
};

test('shows five organizer fixtures with a single selected hit and no league filter', async () => {
  await render([organizerPack]);
  expect(host.querySelector('h2').textContent).toBe('Kolejka typera');
  expect(host.querySelector('.mlpn-typer-eyebrow').textContent).toBe('5 spotkań · 1 hit kolejki');
  expect(host.querySelectorAll('.mlpn-typer-match')).toHaveLength(5);
  expect(host.querySelectorAll('.mlpn-typer-featured-badge')).toHaveLength(1);
  expect(host.querySelectorAll('.mlpn-typer-match')[2].querySelector('.mlpn-typer-featured-badge').textContent).toBe('Hit kolejki');
  expect(host.querySelectorAll('select')).toHaveLength(1);
  expect(host.querySelector('select').id).toMatch(/-round$/);
  expect(host.querySelectorAll('.mlpn-typer-choice')).toHaveLength(15);
  expect(host.textContent).toContain('III Liga');
});

test('upcoming choices survive saving and refresh without a zero-score result and can be revealed when all final results arrive', async () => {
  await render([organizerPack]);
  const choices = ['1', 'X', '2', '1', 'X'];
  for (let index = 0; index < choices.length; index += 1) await pick(index, choices[index]);
  expect(host.querySelector('.mlpn-typer-progress').textContent).toContain('5/5');
  expect(button('Sprawdź wyniki').disabled).toBe(true);
  await submit();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('.mlpn-typer-summary')).toBeNull();
  expect(host.querySelector('.mlpn-typer-result')).toBeNull();
  expect(host.querySelector('.mlpn-typer-points')).toBeNull();
  await click('Zapisz typy');
  expect(host.querySelector('[role="status"]').textContent).toContain('Typy zapisane');
  expect(JSON.parse(localStorage.getItem(TYPER_STORAGE_KEY)).rounds[organizerPack.id].revealed).toBe(false);
  await act(async () => root.unmount()); root = createRoot(host); await render([organizerPack]);
  for (let index = 0; index < choices.length; index += 1) expect(choiceButton(index, choices[index]).getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('.mlpn-typer-progress').textContent).toContain('5/5');

  const finalScores = [[2, 1], [0, 0], [1, 3], [1, 0], [2, 2]];
  await render([{ ...organizerPack, hasResults: true, matches: organizerPack.matches.map((match, index) => ({
    ...match, status: 'completed', homeGoals: finalScores[index][0], awayGoals: finalScores[index][1],
  })) }]);
  expect(button('Sprawdź wyniki').disabled).toBe(false);
  expect(host.querySelector('.mlpn-typer-waiting')).toBeNull();
  await submit();
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('10 / 10 pkt');
  expect(host.querySelector('.mlpn-typer-bonus').textContent).toBe('5 pkt za trafienia + 5 pkt za komplet');
  expect(host.querySelector('.is-featured .mlpn-typer-points').textContent).toBe('1 pkt');
  expect(host.querySelectorAll('.mlpn-typer-result')).toHaveLength(5);
});

test('a correct designated hit adds one point and displays the bonus in the result', async () => {
  await render([{ ...organizerPack, matches: organizerPack.matches.map(match => ({
    ...match, status: 'completed', homeGoals: 2, awayGoals: 1,
  })) }]);
  for (let index = 0; index < 5; index += 1) await pick(index, index === 2 ? '1' : '2');
  await submit();
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 10 pkt');
  expect(host.querySelector('.mlpn-typer-bonus').textContent).toBe('1 pkt za trafienia + 1 pkt za hit kolejki');
  expect(host.querySelector('.is-featured .mlpn-typer-points').textContent).toBe('2 pkt');
  expect(host.querySelector('.mlpn-typer-rules').textContent).toContain('10 pkt łącznie za komplet 5/5');
});

test('a live result remains pending even when every fixture has numeric scores', async () => {
  await render([{ ...organizerPack, matches: organizerPack.matches.map((match, index) => ({
    ...match, status: index === 0 ? 'live' : 'completed', homeGoals: 0, awayGoals: 0,
  })) }]);
  for (let index = 0; index < 5; index += 1) await pick(index, 'X');
  expect(host.querySelector('.mlpn-typer-match-meta').textContent).toContain('W trakcie');
  expect(host.querySelector('.mlpn-typer-progress').textContent).toContain('5/5');
  expect(button('Sprawdź wyniki').disabled).toBe(true);
  await submit();
  expect(host.querySelector('.mlpn-typer-summary')).toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(JSON.parse(localStorage.getItem(TYPER_STORAGE_KEY)).rounds[organizerPack.id].revealed).toBe(false);
});

const enterName = async name => act(async () => Simulate.change(host.querySelector('input'), { target: { value: name } }));
const openRanking = async () => act(async () => Simulate.click([...host.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'Ranking')));
const openPicks = async () => act(async () => Simulate.click([...host.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'Typowanie')));

test('ranking counts only checked rounds and updates without accumulating repeated attempts', async () => {
  await render(); await pick(0, '1'); await pick(1, 'X');
  await openRanking();
  expect(host.querySelector('[role="tabpanel"]').textContent).toContain('Ranking typera');
  expect(host.querySelector('tbody').textContent).toContain('0');
  await openPicks(); await submit(); await click('Zobacz ranking');
  expect(host.querySelector('tbody tr').textContent).toContain('100%');
  await openPicks(); await click('Spróbuj ponownie'); await click('Tak, zacznij od nowa');
  await pick(0, '2'); await pick(1, 'X'); await submit(); await openRanking();
  expect(host.querySelector('tbody tr').textContent).toContain('50%');
});

test('players have isolated predictions and ranking survives remount with active nickname', async () => {
  await render(); await click('Zmień nazwę'); await enterName('Mateusz'); await click('Zapisz nazwę');
  await pick(0, '1'); await pick(1, 'X'); await submit();
  await click('Dodaj gracza'); await enterName('Piotrek'); await click('Dodaj i przełącz');
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
  await pick(0, '2'); await pick(1, 'X'); await submit();
  await openRanking();
  expect([...host.querySelectorAll('tbody tr')].map(row => row.textContent)).toEqual([
    expect.stringContaining('Mateusz'), expect.stringContaining('Piotrek'),
  ]);
  const saved = JSON.parse(localStorage.getItem(TYPER_PLAYERS_STORAGE_KEY));
  expect(saved.players).toHaveLength(2);
  expect(saved.players[0].game.rounds.r1.predictions.m1).toBe('1');
  expect(saved.players[1].game.rounds.r1.predictions.m1).toBe('2');
  await act(async () => root.unmount()); root = createRoot(host); await render();
  expect(host.querySelector('select[id$="-player"]').selectedOptions[0].textContent).toBe('Piotrek');
  expect(choiceButton(0, '2').getAttribute('aria-pressed')).toBe('true');
  await act(async () => Simulate.change(host.querySelector('select[id$="-player"]'), { target: { value: 'local-player' } }));
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('2 / 2 pkt');
});

test('player names reject blank and duplicate names without losing progress', async () => {
  await render(); await pick(0, '1');
  await click('Dodaj gracza'); await enterName('   '); await click('Dodaj i przełącz');
  expect(host.querySelector('input').getAttribute('aria-invalid')).toBe('true');
  await enterName(' ty '); await click('Dodaj i przełącz');
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await click('Anuluj');
  expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
  expect(JSON.parse(localStorage.getItem(TYPER_PLAYERS_STORAGE_KEY)).players).toHaveLength(1);
});

test('imports original score into first ranked player and keeps it through rename', async () => {
  localStorage.setItem(TYPER_STORAGE_KEY, JSON.stringify({ version: 2, selectedRoundId: 'r1', rounds: { r1: { revealed: true, predictions: { m1: '1', m2: 'X' } } } }));
  await render(); await click('Zmień nazwę'); await enterName('Kibic'); await click('Zapisz nazwę'); await openRanking();
  expect(host.querySelector('tbody tr').textContent).toContain('Kibic');
  expect(host.querySelector('tbody tr').textContent).toContain('100%');
  expect(JSON.parse(localStorage.getItem(TYPER_STORAGE_KEY)).rounds.r1.revealed).toBe(true);
});

test('corrupt profile storage falls back to old predictions and keyboard tabs work', async () => {
  localStorage.setItem(TYPER_PLAYERS_STORAGE_KEY, '{broken');
  localStorage.setItem(TYPER_STORAGE_KEY, JSON.stringify({ version: 2, selectedRoundId: 'r1', rounds: { r1: { revealed: false, predictions: { m1: '1' } } } }));
  await render(); expect(choiceButton(0, '1').getAttribute('aria-pressed')).toBe('true');
  await act(async () => Simulate.keyDown(host.querySelector('[role="tab"]'), { key: 'ArrowRight' }));
  expect(host.querySelector('[role="tab"][aria-selected="true"]').textContent).toBe('Ranking');
  expect(document.activeElement).toBe(host.querySelector('[role="tab"][aria-selected="true"]'));
});

test('a selected leaderboard matchday opens the same matchday for predictions', async () => {
  await render(); await openRanking();
  await act(async () => Simulate.change(host.querySelector('select[id$="-scope"]'), { target: { value: 'round' } }));
  await act(async () => Simulate.change(host.querySelector('select[id$="-matchday"]'), { target: { value: 'r2' } }));
  await click('Typuj kolejkę');
  expect(host.querySelector('select[id$="-round"]').value).toBe('r2');
  expect(choiceButton(0, '1').getAttribute('aria-label')).toBe('1 — FC Zieloni, mecz 1');
});
