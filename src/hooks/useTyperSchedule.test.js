import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import useTyperSchedule from './useTyperSchedule';
import { TYPER_SCHEDULE_STORAGE_KEY, TYPER_SCHEDULE_CHANGED_EVENT, REVIEW_TYPER_SCHEDULE_STORAGE_KEY, emptyTyperSchedule, saveTyperRound } from '../components/games/typerSchedule';
import * as scheduleFunctions from '../components/games/typerSchedule';
import { mockLocalTyperApi } from '../testUtils/mockLocalTyperApi';

const pool = Array.from({ length: 5 }, (_, index) => ({ id: 'm' + index, season: 2026, status: 'scheduled' }));
const config = { season: 2026, number: 1, stage: 'spring', matchIds: pool.map(match => match.id), hitMatchId: 'm0' };
let host, root, stores, api;
function Probe({ index = 0 }) { stores[index] = useTyperSchedule(); return null; }
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear(); stores = []; api = mockLocalTyperApi();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); api.restore(); jest.restoreAllMocks(); jest.useRealTimers(); });
const render = async () => act(async () => root.render(<><Probe /><Probe index={1} /></>));

test('empty shared server creates no fabricated packs or automatic writes', async () => {
  await render();
  expect(stores[0].loading).toBe(false);
  expect(stores[0].schedule).toEqual(emptyTyperSchedule());
  expect(api.fetch.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true);
  expect(localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY)).toBeNull();
});

test('shared save returns id, synchronizes instances, and survives a browser with no localStorage', async () => {
  await render(); let result;
  await act(async () => { result = await stores[0].saveRound(config, pool); });
  expect(result).toMatchObject({ number: 1, published: true, revision: 1 });
  expect(result.id).toBeTruthy();
  expect(stores[1].schedule).toEqual(stores[0].schedule);
  expect(api.read().schedule).toEqual(stores[0].schedule);
  expect(localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY)).toBeNull();
  await act(async () => root.render(null)); localStorage.clear(); await render();
  expect(stores[0].schedule.rounds[0].id).toBe(result.id);
});

test('imports the old browser schedule only into untouched empty server and preserves original storage', async () => {
  const legacy = saveTyperRound(emptyTyperSchedule(), config, pool);
  localStorage.setItem(TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify(legacy));
  await render();
  expect(stores[0].schedule).toEqual(legacy);
  expect(stores[1].schedule).toEqual(legacy);
  expect(api.read().revision).toBe(1);
  expect(JSON.parse(localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY))).toEqual(legacy);
});

test('a stale browser never overwrites an existing shared schedule', async () => {
  const legacy = saveTyperRound(emptyTyperSchedule(), config, pool);
  const shared = saveTyperRound(emptyTyperSchedule(), { ...config, number: 8 }, pool);
  localStorage.setItem(TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify(legacy));
  api.replace(shared);
  await render();
  expect(stores[0].schedule).toEqual(shared);
  expect(api.fetch.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true);
});

test('failed read does not use private browser data as if it were shared and retry recovers', async () => {
  localStorage.setItem(TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify(saveTyperRound(emptyTyperSchedule(), config, pool)));
  api.fetch.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(stores[0].schedule.rounds).toHaveLength(0);
  expect(stores[0].error).toContain('wspólnego zestawu');
  await act(async () => stores[0].retry());
  expect(stores[0].error).toBe('');
  expect(stores[0].schedule.rounds).toHaveLength(1);
});

test('failed PUT preserves publication and does not report an in-memory success', async () => {
  const initial = saveTyperRound(emptyTyperSchedule(), config, pool); api.replace(initial);
  await render();
  api.fetch.mockRejectedValueOnce(new Error('disk'));
  await act(async () => { await expect(stores[0].saveRound({ ...initial.rounds[0], hitMatchId: 'm1' }, pool)).rejects.toThrow('Nie udało się zapisać'); });
  expect(stores[0].storageError).toBe(true);
  expect(stores[0].schedule).toEqual(initial);
  expect(api.read().schedule).toEqual(initial);
});

test('concurrent editor conflicts adopt shared winner without overwriting it', async () => {
  const initial = saveTyperRound(emptyTyperSchedule(), config, pool); api.replace(initial); await render();
  const changed = saveTyperRound(initial, { ...config, number: 2 }, pool); api.replace(changed);
  await act(async () => { await expect(stores[0].saveRound({ ...initial.rounds[0], hitMatchId: 'm1' }, pool)).rejects.toThrow('innej przeglądarce'); });
  expect(stores[0].schedule).toEqual(changed);
  expect(api.read().schedule).toEqual(changed);
});

test('polling and same-window notification load changes from another browser', async () => {
  jest.useFakeTimers();
  jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  await render();
  const first = saveTyperRound(emptyTyperSchedule(), config, pool); api.replace(first);
  await act(async () => jest.advanceTimersByTime(5000));
  expect(stores[0].schedule).toEqual(first); expect(stores[1].schedule).toEqual(first);
  const second = saveTyperRound(first, { ...config, number: 2 }, pool); api.replace(second);
  await act(async () => window.dispatchEvent(new CustomEvent(TYPER_SCHEDULE_CHANGED_EVENT)));
  expect(stores[0].schedule).toEqual(second);
});

test('validation happens before a server write', async () => {
  await render(); api.fetch.mockClear();
  await act(async () => { await expect(stores[0].saveRound({ ...config, matchIds: ['m0'] }, pool)).rejects.toThrow('dokładnie 5'); });
  expect(api.fetch).not.toHaveBeenCalled();
});

test('production never reads or writes the local API', async () => {
  jest.spyOn(scheduleFunctions, 'isLocalTyperPreview').mockReturnValue(false);
  await render();
  expect(api.fetch).not.toHaveBeenCalled();
  await expect(stores[0].saveRound(config, pool)).rejects.toThrow('wyłącznie w podglądzie lokalnym');
});

test('hosted review starts with five organizer-picked matches and a hit without any API request or legacy migration', async () => {
  jest.spyOn(scheduleFunctions, 'isLocalTyperPreview').mockReturnValue(false);
  jest.spyOn(scheduleFunctions, 'isReviewTyperPreview').mockReturnValue(true);
  const unrelated = saveTyperRound(emptyTyperSchedule(), config, pool);
  localStorage.setItem(TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify(unrelated));
  await render();
  expect(stores[0].schedule.rounds).toHaveLength(1);
  expect(stores[0].schedule.rounds[0]).toMatchObject({ id: 'preview-2026-round-1', published: true, season: 2026 });
  expect(stores[0].schedule.rounds[0].matchIds).toHaveLength(5);
  expect(stores[0].schedule.rounds[0].matchIds).toContain(stores[0].schedule.rounds[0].hitMatchId);
  expect(api.fetch).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY))).toEqual(unrelated);
});

test('hosted review saves only to its own browser storage and synchronizes instances and reloads', async () => {
  jest.spyOn(scheduleFunctions, 'isLocalTyperPreview').mockReturnValue(false);
  jest.spyOn(scheduleFunctions, 'isReviewTyperPreview').mockReturnValue(true);
  await render(); let saved;
  await act(async () => { saved = await stores[0].saveRound({ ...config, number: 2 }, pool); });
  expect(saved).toMatchObject({ number: 2, published: true });
  expect(stores[0].schedule.rounds).toHaveLength(2);
  expect(stores[1].schedule).toEqual(stores[0].schedule);
  expect(JSON.parse(localStorage.getItem(REVIEW_TYPER_SCHEDULE_STORAGE_KEY)).schedule).toEqual(stores[0].schedule);
  expect(localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY)).toBeNull();
  await act(async () => root.render(null)); await render();
  expect(stores[0].schedule.rounds[1].id).toBe(saved.id);
  expect(api.fetch).not.toHaveBeenCalled();
});

test('hosted review blocked storage reports failed save without losing its published sample', async () => {
  jest.spyOn(scheduleFunctions, 'isLocalTyperPreview').mockReturnValue(false);
  jest.spyOn(scheduleFunctions, 'isReviewTyperPreview').mockReturnValue(true);
  await render();
  const initial = stores[0].schedule;
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  await act(async () => { await expect(stores[0].saveRound({ ...config, number: 2 }, pool)).rejects.toThrow('Nie udało się zapisać'); });
  expect(stores[0].schedule).toEqual(initial);
  expect(stores[0].storageError).toBe(true);
  expect(api.fetch).not.toHaveBeenCalled();
});
