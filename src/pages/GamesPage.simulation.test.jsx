import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import GamesPage from './GamesPage';
import useTyperSchedule from '../hooks/useTyperSchedule';
import { fetchGamesMatchReports } from '../services/gamesRepository';
import { fetchFantasyCatalog } from '../services/fantasyCatalog';

jest.mock('../lib/reviewSimulation', () => ({ SIMULATION_DATE: '2026-10-01', IS_SIMULATION: true, getSimulationDate: () => '2026-10-01' }));
jest.mock('../hooks/useTyperSchedule');
jest.mock('../services/gamesRepository', () => ({ fetchGamesMatchReports: jest.fn() }));
jest.mock('../services/fantasyCatalog', () => ({ fetchFantasyCatalog: jest.fn() }));
jest.mock('../components/games/TyperGame', () => ({ __esModule: true, default: ({ rounds }) => <pre data-testid="typer">{JSON.stringify(rounds)}</pre> }));
jest.mock('../components/games/FantasyGame', () => ({ __esModule: true, default: ({ rounds }) => <pre data-testid="fantasy">{JSON.stringify(rounds)}</pre> }));
jest.mock('../components/games/QuizGame', () => ({ __esModule: true, default: props => <pre data-testid="quiz">{JSON.stringify(props)}</pre> }));

let host, root;
const fixtures = Array.from({ length: 5 }, (_, index) => ({ id: `future-${index}`, league: '1st', round: 16,
  home: `Dom ${index}`, away: `Wyjazd ${index}`, date: '2026-10-03', time: `1${index}:00`, status: 'scheduled', homeGoals: null, awayGoals: null }));
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  useTyperSchedule.mockReturnValue({ schedule: { version: 1, rounds: [] }, loading: false, error: '', saveRound: jest.fn() });
  fetchGamesMatchReports.mockReset().mockResolvedValue({ events: [], lineups: [] });
  fetchFantasyCatalog.mockReset().mockResolvedValue({ players: [{ id: 'player-1', cost: 9 }], coverage: {} });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

test('simulation renders a complete upcoming typer pack without saved organiser settings', async () => {
  await act(async () => root.render(<GamesPage route="typer" season={2026} fixtures={fixtures} />));
  const rounds = JSON.parse(host.querySelector('[data-testid="typer"]').textContent);
  expect(rounds).toHaveLength(1);
  expect(rounds[0]).toMatchObject({ hasResults: false, season: 2026, number: 16 });
  expect(rounds[0].matches).toHaveLength(5);
  expect(rounds[0].matches.every(match => match.homeGoals === null && match.awayGoals === null)).toBe(true);
});

test('fantasy opens even when the upcoming round has no recorded reports yet', async () => {
  await act(async () => root.render(<GamesPage route="fantasy" season={2026} fixtures={fixtures} />));
  const rounds = JSON.parse(host.querySelector('[data-testid="fantasy"]').textContent);
  expect(rounds).toHaveLength(1);
  expect(rounds[0]).toMatchObject({ round: 16, isUpcoming: true, preferred: true, dataComplete: false, stats: {} });
  expect(fetchGamesMatchReports).toHaveBeenCalledWith([]);
  expect(fetchFantasyCatalog).toHaveBeenCalledWith(2026);
});

test('quiz starts in the simulated current round and offers only that round and earlier ones', async () => {
  await act(async () => root.render(<GamesPage route="quiz" season={2026} fixtures={fixtures} />));
  const props = JSON.parse(host.querySelector('[data-testid="quiz"]').textContent);
  expect(props.currentRound).toBe(16);
  expect(props.roundNumbers).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
  expect(props.seasonComplete).toBeUndefined();
});
