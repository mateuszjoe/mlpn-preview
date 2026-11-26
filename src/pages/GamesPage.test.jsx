import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import GamesPage from './GamesPage';
import { fetchGamesMatchReports } from '../services/gamesRepository';
import { fetchFantasyCatalog } from '../services/fantasyCatalog';
import { TYPER_SCHEDULE_STORAGE_KEY } from '../components/games/typerSchedule';
import { mockLocalTyperApi } from '../testUtils/mockLocalTyperApi';

jest.mock('../components/games/TyperGame', () => ({ __esModule: true, default: ({ rounds }) => <div data-testid="typer">{rounds.length} kolejek</div> }));
jest.mock('../components/games/FantasyGame', () => ({ __esModule: true, default: () => <div data-testid="fantasy">Fantasy gotowe</div> }));
jest.mock('../components/games/QuizGame', () => ({ __esModule: true, default: () => <div data-testid="quiz">Quiz gotowy</div> }));
jest.mock('../services/gamesRepository', () => ({ fetchGamesMatchReports: jest.fn() }));
jest.mock('../services/fantasyCatalog', () => ({ fetchFantasyCatalog: jest.fn() }));

let host, root, api;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api = mockLocalTyperApi();
  window.localStorage.clear();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  fetchGamesMatchReports.mockReset().mockResolvedValue({ events: [], lineups: [] });
  fetchFantasyCatalog.mockReset().mockResolvedValue({ players: [], coverage: {} });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); api.restore(); jest.restoreAllMocks(); });

test('lobby has actual links to three playable games and preserves modified clicks', async () => {
  const onNavigate = jest.fn();
  await act(async () => root.render(<GamesPage season={2026} onNavigate={onNavigate} />));
  expect(host.querySelectorAll('.mlpn-games-play')).toHaveLength(3);
  const link = host.querySelector('a[href="/gry/typer?sezon=2026"]');
  await act(async () => Simulate.click(link, { button: 0, ctrlKey: true, preventDefault: jest.fn() }));
  expect(onNavigate).not.toHaveBeenCalled();
  await act(async () => Simulate.click(link, { button: 0, preventDefault: jest.fn() }));
  expect(onNavigate).toHaveBeenCalledWith('typer');
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
  expect(fetchFantasyCatalog).not.toHaveBeenCalled();
});

test('quiz route works without loading fantasy reports', async () => {
  await act(async () => root.render(<GamesPage route="quiz" />));
  expect(host.querySelector('[data-testid="quiz"]')).not.toBeNull();
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
  expect(host.querySelector('.mlpn-games-back').getAttribute('href')).toBe('/gry?sezon=2026');
});

test('typer only receives valid published organizer selections and never automatic league rounds', async () => {
  const matches = Array.from({ length: 6 }, (_, index) => ({ id: 'match-' + index, league: index % 2 ? '1st' : '3rd',
    season: 2026, round: 1, home: 'Dom ' + index, away: 'Wyjazd ' + index, status: 'completed', homeGoals: 1, awayGoals: 0 }));
  await act(async () => root.render(<GamesPage route="typer" season={2026} matches={matches} />));
  expect(host.querySelector('[data-testid="typer"]').textContent).toBe('0 kolejek');
  await act(async () => root.render(null));
  localStorage.setItem(TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify({ version: 1, rounds: [
    { id: 'chosen', season: 2026, number: 7, stage: 'autumn', matchIds: matches.slice(0, 5).map(match => match.id), hitMatchId: 'match-2', published: true },
    { id: 'draft', season: 2026, number: 8, stage: 'autumn', matchIds: ['match-0'], published: false },
  ] }));
  await act(async () => root.render(<GamesPage route="typer" season={2026} matches={matches} />));
  expect(host.querySelector('[data-testid="typer"]').textContent).toBe('1 kolejek');
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
});

test('fantasy report errors show retry instead of an empty game and recover', async () => {
  fetchGamesMatchReports.mockRejectedValueOnce(new Error('offline'));
  await act(async () => root.render(<GamesPage route="fantasy" />));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało się');
  expect(host.querySelector('[data-testid="fantasy"]')).toBeNull();
  await act(async () => Simulate.click(host.querySelector('[role="alert"] button')));
  expect(host.querySelector('[data-testid="fantasy"]')).not.toBeNull();
  expect(fetchGamesMatchReports).toHaveBeenCalledTimes(2);
});

test('stale fantasy result does not render over a different game', async () => {
  let resolve;
  fetchGamesMatchReports.mockReturnValue(new Promise(done => { resolve = done; }));
  await act(async () => root.render(<GamesPage route="fantasy" />));
  expect(host.querySelector('[role="status"]').textContent).toContain('Ładowanie');
  await act(async () => root.render(<GamesPage route="quiz" />));
  await act(async () => resolve({ events: [], lineups: [] }));
  expect(host.querySelector('[data-testid="quiz"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="fantasy"]')).toBeNull();
});

test('fantasy waits for season data and loads the full roster for the selected year', async () => {
  await act(async () => root.render(<GamesPage route="fantasy" season={2025} dataReady={false} />));
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
  expect(fetchFantasyCatalog).not.toHaveBeenCalled();
  await act(async () => root.render(<GamesPage route="fantasy" season={2025} dataReady />));
  expect(fetchFantasyCatalog).toHaveBeenCalledWith(2025);
  expect(host.querySelector('[data-testid="fantasy"]')).not.toBeNull();
  await act(async () => root.render(<GamesPage route="fantasy" season={2026} dataReady />));
  expect(fetchFantasyCatalog).toHaveBeenLastCalledWith(2026);
  expect(fetchFantasyCatalog).toHaveBeenCalledTimes(2);
});

test('roster errors have a retry instead of falling back to fabricated player values', async () => {
  fetchFantasyCatalog.mockRejectedValueOnce(new Error('roster unavailable'));
  await act(async () => root.render(<GamesPage route="fantasy" />));
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało się');
  expect(host.querySelector('[data-testid="fantasy"]')).toBeNull();
  await act(async () => Simulate.click(host.querySelector('[role="alert"] button')));
  expect(host.querySelector('[data-testid="fantasy"]')).not.toBeNull();
});
