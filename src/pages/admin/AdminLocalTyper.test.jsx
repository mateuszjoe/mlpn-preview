import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import AdminLocalTyper from './AdminLocalTyper';
import AdminControlCenter from './AdminControlCenter';
import { fetchAllMatches } from '../../services/supabaseQueries';
import useTyperSchedule from '../../hooks/useTyperSchedule';
import * as typerSchedule from '../../components/games/typerSchedule';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

jest.mock('../../services/supabaseQueries', () => ({ fetchAllMatches: jest.fn() }));
jest.mock('../../hooks/useTyperSchedule', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
const seasons = [{ year: 2026, is_current: true }, { year: 2025 }];
const fixture = { id: 'game-a', league: '1st', round: 3, date: '2026-05-01', time: '18:00', status: 'scheduled', home: 'Dom', away: 'Wyjazd' };
let host, root, saveRound;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  saveRound = jest.fn();
  useTyperSchedule.mockReturnValue({ schedule: { version: 1, rounds: [] }, saveRound, storageError: false });
  fetchAllMatches.mockReset().mockResolvedValue({ fixtures: [fixture], matches: [] });
  useAuth.mockReturnValue({ isAdmin: true, canAny: jest.fn(() => false) });
  supabase.from.mockReset().mockImplementation(table => ({ select: () => ({ order: () => Promise.resolve({
    data: table === 'seasons' ? seasons.map(item => ({ ...item, id: `season-${item.year}` })) : []
  }) }) }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); jest.restoreAllMocks(); });
const render = async () => act(async () => root.render(<AdminLocalTyper seasons={seasons} />));

test('loads public match data for the selected year and saves only through the local schedule hook', async () => {
  await render();
  expect(fetchAllMatches).toHaveBeenCalledWith(2026);
  expect(saveRound).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Dom — Wyjazd');
  await act(async () => Simulate.change(host.querySelector('.mto-pool input')));
  const draftButton = [...host.querySelectorAll('button')].find(button => button.textContent === 'Zapisz szkic');
  await act(async () => Simulate.click(draftButton));
  expect(saveRound).toHaveBeenCalledWith(expect.objectContaining({ season: 2026, matchIds: ['game-a'] }),
    [expect.objectContaining({ id: 'game-a', leagueId: '1st', season: 2026 })], { publish: false });
});

test('season changes ignore an outdated pending match response', async () => {
  let resolveOld;
  fetchAllMatches.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
  fetchAllMatches.mockResolvedValueOnce({ fixtures: [{ ...fixture, id: 'game-b', home: 'Nowy sezon' }], matches: [] });
  await render();
  expect(host.querySelector('[role="status"]').textContent).toContain('Ładowanie');
  await act(async () => Simulate.change(host.querySelector('#admin-typer-season'), { target: { value: '2025' } }));
  expect(fetchAllMatches).toHaveBeenLastCalledWith(2025);
  expect(host.textContent).toContain('Nowy sezon');
  await act(async () => resolveOld({ fixtures: [fixture], matches: [] }));
  expect(host.textContent).toContain('Nowy sezon'); expect(host.textContent).not.toContain('Dom — Wyjazd');
});

test('failed loading offers retry and never treats missing data as an editable empty pool', async () => {
  fetchAllMatches.mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało się');
  expect(host.querySelector('.mlpn-typer-organizer')).toBeNull();
  await act(async () => Simulate.click(host.querySelector('[role="alert"] button')));
  expect(host.querySelector('.mlpn-typer-organizer')).not.toBeNull();
  expect(fetchAllMatches).toHaveBeenCalledTimes(2);
});

test('local admin editor does not fetch or appear outside localhost', async () => {
  jest.spyOn(typerSchedule, 'isLocalTyperPreview').mockReturnValue(false);
  await render();
  expect(host.textContent).toBe(''); expect(fetchAllMatches).not.toHaveBeenCalled(); expect(saveRound).not.toHaveBeenCalled();
});

test('actual administrative Typer tab uses the local editor and never the old remote saving path', async () => {
  await act(async () => root.render(<AdminControlCenter darkMode={false} />));
  const typerTab = [...host.querySelectorAll('button')].find(button => button.textContent === 'Typer na kolejke');
  await act(async () => Simulate.click(typerTab));
  expect(host.querySelector('.mlpn-typer-organizer')).not.toBeNull();
  expect(host.textContent).not.toContain('Automatycznie: pierwsze 5 z listy');
  await act(async () => Simulate.change(host.querySelector('.mto-pool input')));
  const draftButton = [...host.querySelectorAll('button')].find(button => button.textContent === 'Zapisz szkic');
  await act(async () => Simulate.click(draftButton));
  expect(saveRound).toHaveBeenCalledTimes(1);
  expect(supabase.from.mock.calls.map(([table]) => table)).toEqual(['seasons', 'leagues']);
});

test('actual administrative Typer tab still obeys its existing permissions', async () => {
  useAuth.mockReturnValue({ isAdmin: false, canAny: jest.fn(() => false) });
  await act(async () => root.render(<AdminControlCenter darkMode={false} />));
  expect([...host.querySelectorAll('button')].find(button => button.textContent === 'Typer na kolejke')).toBeUndefined();
  expect(host.querySelector('.mlpn-typer-organizer')).toBeNull();
  expect(fetchAllMatches).not.toHaveBeenCalled();
});

test('production administrative Typer tab retains its previous interface', async () => {
  jest.spyOn(typerSchedule, 'isLocalTyperPreview').mockReturnValue(false);
  await act(async () => root.render(<AdminControlCenter darkMode={false} />));
  const typerTab = [...host.querySelectorAll('button')].find(button => button.textContent === 'Typer na kolejke');
  await act(async () => Simulate.click(typerTab));
  expect(host.querySelector('.mlpn-typer-organizer')).toBeNull();
  expect(host.textContent).toContain('Automatycznie: pierwsze 5 z listy');
  expect(fetchAllMatches).not.toHaveBeenCalled();
});
