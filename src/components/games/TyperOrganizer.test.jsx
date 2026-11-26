import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import TyperOrganizer from './TyperOrganizer';
import useTyperSchedule from '../../hooks/useTyperSchedule';
import { saveTyperRound } from './typerSchedule';
import { mockLocalTyperApi } from '../../testUtils/mockLocalTyperApi';

const pool = Array.from({ length: 7 }, (_, index) => ({ id: `match-${index + 1}`, season: 2026,
  leagueId: index % 2 ? '2nd' : '1st', leagueName: index % 2 ? 'II Liga' : 'I Liga', leagueRound: index + 3,
  date: index < 4 ? '2026-05-09' : '2026-05-16', time: '18:00', status: 'completed',
  home: { name: `Dom ${index + 1}` }, away: { name: `Wyjazd ${index + 1}` }, homeGoals: 1, awayGoals: 0 }));
const config = { id: 'round-1', season: 2026, number: 1, stage: 'spring', matchIds: pool.slice(0, 5).map(match => match.id), hitMatchId: pool[0].id };
let host, root, api;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api = mockLocalTyperApi();
  window.localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); api.restore(); jest.restoreAllMocks(); });
const render = async props => act(async () => root.render(<TyperOrganizer season={2026} pool={pool} {...props} />));
const button = text => [...host.querySelectorAll('button')].find(element => element.textContent === text);
const click = async element => act(async () => Simulate.click(element));
const change = async (element, value) => act(async () => Simulate.change(element, { target: { value } }));
const selectMatches = async (indexes = [0, 1, 2, 3, 4]) => {
  for (const index of indexes) await change(host.querySelectorAll('.mto-pool input[type="checkbox"]')[index]);
};
function SavedEditor() {
  const { schedule, saveRound, storageError } = useTyperSchedule();
  return <TyperOrganizer season={2026} pool={pool} schedule={schedule} onSave={saveRound} storageError={storageError} />;
}

test('requires exactly five selections and one hit, with no automatic selection', async () => {
  const onSave = jest.fn(); await render({ onSave });
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(0);
  await click(button('Udostępnij w podglądzie'));
  expect(host.querySelector('[role="alert"]').textContent).toContain('dokładnie 5');
  expect(onSave).not.toHaveBeenCalled();
  await selectMatches(); await click(button('Udostępnij w podglądzie'));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Wskaż jeden hit');
  expect(host.querySelectorAll('.mto-pool input')[5].disabled).toBe(true);
  await change(host.querySelectorAll('input[type="radio"]')[1]);
  await click(button('Udostępnij w podglądzie'));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ matchIds: config.matchIds, hitMatchId: 'match-2' }), pool, { publish: true });
});

test('league, date and team filters never hide selected matches or erase the selected hit', async () => {
  await render({ onSave: jest.fn() }); await selectMatches([0, 1]);
  await change(host.querySelector('input[type="radio"]'));
  await change(host.querySelector('[id$="-league"]'), '2nd');
  expect(host.querySelectorAll('.mto-pool input')).toHaveLength(3);
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(2);
  await change(host.querySelector('input[type="date"]'), '2026-05-16');
  await change(host.querySelector('input[type="search"]'), 'nieistniejąca drużyna');
  expect(host.querySelectorAll('.mto-pool input')).toHaveLength(0);
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(2);
  expect(host.querySelector('input[type="radio"]').checked).toBe(true);
});

test('removing the hit clears it and enables another selection', async () => {
  const onSave = jest.fn(); await render({ onSave }); await selectMatches();
  await change(host.querySelector('input[type="radio"]'));
  await click(host.querySelector('.mto-remove'));
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(4);
  expect([...host.querySelectorAll('input[type="radio"]')].some(input => input.checked)).toBe(false);
  expect(host.querySelectorAll('.mto-pool input')[5].disabled).toBe(false);
  await selectMatches([5]); await click(button('Udostępnij w podglądzie'));
  expect(onSave).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Wskaż jeden hit');
});

test('saves incomplete drafts, restores after remount and publishes mixed-league matches with an explicit stage', async () => {
  await act(async () => root.render(<SavedEditor />));
  await selectMatches([0, 1]); await click(button('Zapisz szkic'));
  const saved = api.read().schedule.rounds[0];
  expect(saved.published).toBe(false); expect(saved.matchIds).toHaveLength(2);
  await act(async () => root.render(null)); await act(async () => root.render(<SavedEditor />));
  await change(host.querySelector('[id$="-configuration"]'), saved.id);
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(2);
  await selectMatches([2, 3, 4]);
  await change(host.querySelector('[id$="-stage"]'), 'autumn');
  await change(host.querySelector('[id$="-number"]'), '7');
  await change(host.querySelectorAll('input[type="radio"]')[2]);
  await click(button('Udostępnij w podglądzie'));
  const published = api.read().schedule.rounds[0];
  expect(published).toMatchObject({ published: true, stage: 'autumn', number: 7, hitMatchId: 'match-3' });
  expect(published.matchIds).toEqual(config.matchIds);
  await click(button('Wycofaj z podglądu'));
  expect(api.read().schedule.rounds[0]).toMatchObject({ published: false, matchIds: config.matchIds });
});

test('changing a published hit requires confirmation and keeps the original until confirmed', async () => {
  const schedule = saveTyperRound({ version: 1, rounds: [] }, config, pool);
  const onSave = jest.fn(); await render({ schedule, onSave });
  await change(host.querySelector('[id$="-configuration"]'), config.id);
  await change(host.querySelectorAll('input[type="radio"]')[2]);
  await click(button('Udostępnij w podglądzie'));
  expect(onSave).not.toHaveBeenCalled();
  expect(host.querySelector('[aria-label="Potwierdzenie zmiany zestawu"]').textContent).toContain('nową próbę');
  await click(button('Zmień i udostępnij'));
  expect(onSave).toHaveBeenCalledTimes(1);
});

test('also confirms changes to a previously published and then withdrawn configuration', async () => {
  const published = saveTyperRound({ version: 1, rounds: [] }, config, pool);
  const schedule = saveTyperRound(published, config, pool, { publish: false });
  const onSave = jest.fn(); await render({ schedule, onSave });
  await change(host.querySelector('[id$="-configuration"]'), config.id);
  await change(host.querySelector('[id$="-stage"]'), 'autumn');
  await click(button('Udostępnij w podglądzie'));
  expect(onSave).not.toHaveBeenCalled(); expect(button('Zmień i udostępnij')).toBeDefined();
});

test('save failures retain the selections and show an error without success', async () => {
  const onSave = jest.fn(() => { throw new Error('Brak miejsca na zapis.'); });
  await render({ onSave }); await selectMatches(); await change(host.querySelector('input[type="radio"]'));
  await click(button('Udostępnij w podglądzie'));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Brak miejsca');
  expect(host.querySelector('[role="status"]')).toBeNull();
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(5);
});

test('a pending server save disables editing and never claims success before completion', async () => {
  let reject;
  const onSave = jest.fn(() => new Promise((_resolve, fail) => { reject = fail; }));
  await render({ onSave }); await selectMatches(); await change(host.querySelector('input[type="radio"]'));
  await click(button('Udostępnij w podglądzie'));
  expect(host.querySelector('fieldset').disabled).toBe(true);
  expect(host.querySelector('[role="status"]').textContent).toContain('Zapisywanie');
  expect(host.textContent).not.toContain('Kolejka jest dostępna');
  await act(async () => reject(new Error('Nie udało się zapisać.')));
  expect(host.querySelector('fieldset').disabled).toBe(false);
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało');
  expect(host.querySelector('[role="status"]')).toBeNull();
});

test('a refreshed shared config cannot be overwritten by an earlier draft', async () => {
  const schedule = saveTyperRound({ version: 1, rounds: [] }, config, pool);
  const onSave = jest.fn(); await render({ schedule, onSave });
  await change(host.querySelector('[id$="-configuration"]'), config.id);
  await change(host.querySelector('[id$="-number"]'), '9');
  const shared = saveTyperRound(schedule, { ...config, number: 2 }, pool);
  await render({ schedule: shared, onSave });
  await click(button('Udostępnij w podglądzie'));
  expect(onSave).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]').textContent).toContain('innej przeglądarce');
  await change(host.querySelector('[id$="-configuration"]'), config.id);
  expect(host.querySelector('[id$="-number"]').value).toBe('2');
});
