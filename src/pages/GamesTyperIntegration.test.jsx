import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import GamesPage from './GamesPage';
import { fetchGamesMatchReports } from '../services/gamesRepository';
import { mockLocalTyperApi } from '../testUtils/mockLocalTyperApi';
import { TYPER_PLAYERS_STORAGE_KEY } from '../components/games/typerRanking';

jest.mock('../services/gamesRepository', () => ({ fetchGamesMatchReports: jest.fn() }));
jest.mock('../services/fantasyCatalog', () => ({ fetchFantasyCatalog: jest.fn() }));

const choices = ['1', 'X', '2', '1', 'X', '2'];
const fixtures = choices.map((choice, index) => ({ id: `integration-match-${index + 1}`,
  league: ['1st', '2nd', '3rd'][index % 3], round: index + 10, date: '2026-09-12', time: `1${index}:00`,
  home: `Gospodarze ${index + 1}`, away: `Goście ${index + 1}`, status: 'completed',
  homeGoals: choice === '1' ? 2 : 0, awayGoals: choice === '2' ? 2 : 0 }));
let host, root, api;

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api = mockLocalTyperApi();
  window.localStorage.clear();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  fetchGamesMatchReports.mockReset().mockResolvedValue({ events: [], lineups: [] });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); api.restore(); jest.restoreAllMocks(); });

const render = async (props = {}) => act(async () => root.render(<GamesPage route="typer" season={2026} matches={fixtures} fixtures={fixtures} {...props} />));
const button = text => [...host.querySelectorAll('button')].find(element => element.textContent === text);
const click = async text => act(async () => Simulate.click(button(text)));
const change = async (element, value) => act(async () => Simulate.change(element, { target: { value } }));
const schedule = () => api.read().schedule;
const points = () => host.querySelector('tbody tr[data-player-id="local-player"] .mlpn-typer-ranking-points').textContent;

async function publishPack() {
  await click('Panel organizatora — podgląd');
  expect(host.querySelectorAll('.mto-pool input[type="checkbox"]')).toHaveLength(6);
  expect(host.querySelectorAll('.mto-selected-row')).toHaveLength(0);
  for (let index = 0; index < 5; index += 1) await change(host.querySelectorAll('.mto-pool input[type="checkbox"]')[index]);
  await change(host.querySelectorAll('input[type="radio"]')[2]);
  await change(host.querySelector('[id$="-number"]'), '8');
  await change(host.querySelector('[id$="-stage"]'), 'autumn');
  await click('Udostępnij w podglądzie');
  const saved = schedule().rounds[0];
  expect(saved).toMatchObject({ number: 8, stage: 'autumn', published: true, hitMatchId: fixtures[2].id });
  expect(saved.matchIds).toEqual(fixtures.slice(0, 5).map(match => match.id));
  await click('Wróć do typera');
  return saved;
}

async function scorePerfectPack() {
  for (let index = 0; index < 5; index += 1) {
    const choice = host.querySelectorAll('.mlpn-typer-choices')[index].querySelectorAll('button')[['1', 'X', '2'].indexOf(choices[index])];
    await act(async () => Simulate.click(choice));
  }
  await act(async () => Simulate.submit(host.querySelector('.mlpn-typer form')));
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('10 / 10 pkt');
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('5 pkt za trafienia + 5 pkt za komplet');
}

test('organizer publication drives the actual five-match game and every ranking scope, surviving reload', async () => {
  await render();
  expect(host.textContent).toContain('Organizator nie wyznaczył jeszcze spotkań');
  await publishPack();
  expect(host.querySelectorAll('.mlpn-typer-match')).toHaveLength(5);
  expect(host.querySelectorAll('.mlpn-typer-featured-badge')).toHaveLength(1);
  expect(host.querySelector('.mlpn-typer-match.is-featured').textContent).toContain('Gospodarze 3');
  expect(host.querySelector('.mlpn-typer select[id$="-round"]').textContent).toContain('Kolejka 8 · 2026');
  expect(host.querySelectorAll('.mlpn-typer select')).toHaveLength(1);
  expect(host.textContent).toContain('I Liga'); expect(host.textContent).toContain('II Liga'); expect(host.textContent).toContain('III Liga');
  expect(host.textContent).not.toContain('Gospodarze 6');
  await scorePerfectPack();
  await click('Ranking');
  for (const scope of ['round', 'stage', 'season']) {
    await change(host.querySelector('[id$="-scope"]'), scope);
    expect(points()).toBe('10');
    expect(host.querySelector('tbody .mlpn-typer-ranking-record').textContent).toBe('5/5 trafionych');
    if (scope === 'stage') expect(host.querySelector('[id$="-stage"]').value).toBe('autumn');
  }
  await act(async () => root.render(null)); await render();
  expect(host.querySelectorAll('.mlpn-typer-match')).toHaveLength(5);
  expect(host.querySelectorAll('.mlpn-typer-choice[aria-pressed="true"]')).toHaveLength(5);
  expect(host.querySelector('.mlpn-typer-summary').textContent).toContain('10 / 10 pkt');
  await click('Ranking'); expect(points()).toBe('10');
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
});

test('a confirmed hit change creates a new revision and excludes old picks and points from the actual game and rankings', async () => {
  await render(); const original = await publishPack(); await scorePerfectPack();
  await click('Panel organizatora — podgląd');
  await change(host.querySelector('[id$="-configuration"]'), original.id);
  await change(host.querySelectorAll('input[type="radio"]')[1]);
  await click('Udostępnij w podglądzie');
  expect(schedule().rounds[0].revision).toBe(original.revision);
  expect(host.querySelector('[aria-label="Potwierdzenie zmiany zestawu"]')).not.toBeNull();
  await click('Zmień i udostępnij');
  expect(schedule().rounds[0]).toMatchObject({ id: original.id, revision: original.revision + 1, hitMatchId: fixtures[1].id });
  await click('Wróć do typera');
  expect(host.querySelectorAll('.mlpn-typer-match')).toHaveLength(5);
  expect(host.querySelector('.mlpn-typer-match.is-featured').textContent).toContain('Gospodarze 2');
  expect(host.querySelectorAll('.mlpn-typer-choice[aria-pressed="true"]')).toHaveLength(0);
  expect(host.querySelector('.mlpn-typer-summary')).toBeNull();
  expect(host.querySelector('.mlpn-typer-progress').textContent).toContain('0/5');
  await click('Ranking');
  for (const scope of ['round', 'stage', 'season']) {
    await change(host.querySelector('[id$="-scope"]'), scope);
    expect(points()).toBe('0');
    expect(host.querySelector('tbody .mlpn-typer-ranking-record').textContent).toBe('Nie rozegrano kolejki');
  }
  await act(async () => root.render(null)); await render();
  expect(host.querySelectorAll('.mlpn-typer-choice[aria-pressed="true"]')).toHaveLength(0);
  expect(host.querySelector('.mlpn-typer-summary')).toBeNull();
  await click('Ranking'); expect(points()).toBe('0');
});

test('dataReady hides both the game and organizer until the season data is ready, also during a reload', async () => {
  await render({ dataReady: false });
  expect(host.querySelector('[role="status"]').textContent).toContain('Ładowanie spotkań sezonu');
  expect(host.querySelector('.mlpn-typer')).toBeNull();
  expect(host.querySelector('.mlpn-typer-organizer')).toBeNull();
  expect(button('Panel organizatora — podgląd')).toBeUndefined();
  expect(localStorage.getItem(TYPER_PLAYERS_STORAGE_KEY)).toBeNull();
  await render({ dataReady: true });
  expect(host.querySelector('.mlpn-typer')).not.toBeNull();
  await click('Panel organizatora — podgląd');
  expect(host.querySelector('.mlpn-typer-organizer')).not.toBeNull();
  await render({ dataReady: false });
  expect(host.querySelector('.mlpn-typer')).toBeNull();
  expect(host.querySelector('.mlpn-typer-organizer')).toBeNull();
  expect(host.querySelector('[role="status"]').textContent).toContain('Ładowanie spotkań sezonu');
  await render({ dataReady: true });
  expect(host.querySelectorAll('.mto-pool input[type="checkbox"]')).toHaveLength(6);
  expect(fetchGamesMatchReports).not.toHaveBeenCalled();
});

test('unavailable shared preview shows retry instead of a misleading empty typer', async () => {
  api.fetch.mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.querySelector('[role="alert"]').textContent).toContain('wspólnego zestawu');
  expect(host.querySelector('.mlpn-typer')).toBeNull();
  expect(button('Panel organizatora — podgląd')).toBeUndefined();
  await click('Spróbuj ponownie');
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('.mlpn-typer')).not.toBeNull();
});
