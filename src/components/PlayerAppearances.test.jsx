import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import PlayerAppearances from './PlayerAppearances';
import { fetchPlayerAppearances } from '../services/playerAppearancesService';
jest.mock('../services/playerAppearancesService', () => ({ fetchPlayerAppearances: jest.fn() }));

let host, root;
const career = [{ season: 2026, appearances: 2 }, { season: 2025, appearances: 1 }];
const row = { id: 'match', date: '2026-10-19', time: '19:30', league: 'III Liga', round: 22,
  home: 'Sami Swoi FC', away: 'AL-Komat', homeTeamId: 'home', teamId: 'away',
  homeGoals: 0, awayGoals: 5, goals: 2, assists: 0, yellowCards: 0, redCards: 0,
  ownGoals: 0, status: 'completed', inLineup: true };
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  fetchPlayerAppearances.mockReset(); fetchPlayerAppearances.mockResolvedValue([row]);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const render = props => act(async () => root.render(<PlayerAppearances playerId="player" career={career} currentSeason={2026} {...props} />));

test('shows date, opponent, result, stats and a usable match link', async () => {
  const onOpenMatch = jest.fn(); await render({ onOpenMatch });
  expect(host.textContent).toContain('19.10.2026');
  expect(host.textContent).toContain('Sami Swoi FC');
  expect(host.textContent).toContain('0:5');
  expect(host.textContent).toContain('Bramki 2');
  expect(host.textContent).not.toContain('Podsumowanie sezonu podaje');
  const link = host.querySelector('a');
  expect(link.getAttribute('href')).toBe('/mecz/match?sezon=2026');
  await act(async () => Simulate.click(link));
  expect(onOpenMatch).toHaveBeenCalledWith('match', 2026);
});

test('changing seasons clears old matches and ignores late responses', async () => {
  let resolveOld;
  fetchPlayerAppearances.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
  fetchPlayerAppearances.mockResolvedValueOnce([]);
  await render();
  await act(async () => host.querySelector('button[aria-label="Poprzedni sezon"]').click());
  expect(host.textContent).toContain('Brak szczegółowych zapisów występów w sezonie 2025');
  await act(async () => resolveOld([row]));
  expect(host.textContent).not.toContain('Sami Swoi FC');
});

test('a failed request shows a retry instead of claiming no appearances', async () => {
  fetchPlayerAppearances.mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  expect(host.textContent).not.toContain('Brak szczegółowych');
  await act(async () => host.querySelector('[role="alert"] button').click());
  expect(host.textContent).toContain('Sami Swoi FC');
});

test('an empty recorded season with no summary does not fabricate appearances', async () => {
  fetchPlayerAppearances.mockResolvedValue([]);
  await render({ career: [] });
  expect(host.textContent).toContain('Mecze: 0');
  expect(host.textContent).not.toContain('wymagają sprawdzenia');
});

test('uses the exact season records used for the profile totals without fetching twice', async () => {
  const appearances = [row, { ...row, id: 'second' }, { ...row, id: 'goalless', goals: 0 }];
  await render({ appearancesBySeason: { 2026: appearances } });
  expect(fetchPlayerAppearances).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Mecze: 3');
  expect(host.querySelectorAll('.player-appearances__match')).toHaveLength(3);
  expect(host.textContent).not.toContain('wymagają sprawdzenia');
  expect(host.querySelector('select')).toBeNull();
  expect(host.querySelector('button[aria-label="Następny sezon"]').disabled).toBe(true);
  await act(async () => host.querySelector('button[aria-label="Poprzedni sezon"]').click());
  expect(fetchPlayerAppearances).toHaveBeenCalledWith('player', 2025);
  expect(host.querySelector('button[aria-label="Poprzedni sezon"]').disabled).toBe(true);
  await act(async () => host.querySelector('button[aria-label="Następny sezon"]').click());
  expect(host.textContent).toContain('Mecze: 3');
  expect(fetchPlayerAppearances).toHaveBeenCalledTimes(1);
});
