import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import ActiveSeasonSearch from './ActiveSeasonSearch';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';

jest.mock('../services/activeSeasonDirectory', () => ({ fetchActiveSeasonDirectory: jest.fn() }));
const directory = { season: 2026,
  teams: [{ id: 't', name: 'Biali Wołomin', type: 'team', season: 2026, leagueCode: '1st' }],
  players: [{ id: 'p', name: 'Łukasz Żółć', firstName: 'Łukasz', lastName: 'Żółć', type: 'player', season: 2026,
    teams: [{ teamId: 't', teamName: 'Biali Wołomin', leagueCode: '1st' }] }] };
const originalPublicUrl = process.env.PUBLIC_URL;
let host, root, onSelect;
beforeEach(() => {
  jest.useFakeTimers();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  process.env.PUBLIC_URL = '/mlpn-preview';
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  onSelect = jest.fn(); fetchActiveSeasonDirectory.mockResolvedValue(directory);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); jest.useRealTimers(); jest.clearAllMocks();
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL; else process.env.PUBLIC_URL = originalPublicUrl;
});
const render = async props => act(async () => root.render(<ActiveSeasonSearch activeSeason={2026} onSelect={onSelect} {...props} />));
const input = () => host.querySelector('input');
const type = async value => {
  await act(async () => Simulate.change(input(), { target: { value } }));
  await act(async () => jest.advanceTimersByTime(200));
};

test('search starts after two characters, finds accentless names and links inside the review site', async () => {
  await render(); await type('l');
  expect(fetchActiveSeasonDirectory).not.toHaveBeenCalled();
  await type('lukasz');
  expect(fetchActiveSeasonDirectory).toHaveBeenCalledWith(2026);
  expect(host.textContent).toContain('Łukasz Żółć');
  expect(host.querySelector('a').getAttribute('href')).toBe('/mlpn-preview/zawodnik/p?sezon=2026');
});

test('keyboard selection closes results and passes a current-season profile to navigation', async () => {
  await render(); await type('zolc');
  await act(async () => Simulate.keyDown(input(), { key: 'ArrowDown' }));
  expect(input().getAttribute('aria-activedescendant')).toBe(host.querySelector('a').id);
  await act(async () => Simulate.keyDown(input(), { key: 'Enter' }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p', type: 'player', season: 2026, href: '/mlpn-preview/zawodnik/p?sezon=2026' }));
  expect(input().getAttribute('aria-expanded')).toBe('false');
  expect(input().value).toBe('');
});

test('team-name search includes its active players, and modified clicks retain normal links', async () => {
  await render(); await type('biali');
  expect(host.querySelectorAll('a')).toHaveLength(2);
  expect(host.querySelector('a').getAttribute('href')).toContain('/mlpn-preview/druzyna/Biali%20Wo%C5%82omin?sezon=2026');
  const preventDefault = jest.fn();
  await act(async () => Simulate.click(host.querySelector('a'), { button: 0, ctrlKey: true, preventDefault }));
  expect(onSelect).not.toHaveBeenCalled(); expect(preventDefault).not.toHaveBeenCalled();
  expect(input().getAttribute('aria-expanded')).toBe('true');
  await act(async () => Simulate.keyDown(input(), { key: 'Escape' }));
  expect(input().getAttribute('aria-expanded')).toBe('false');
});

test('changing current season cannot show old-season results while loading', async () => {
  await render(); await type('lukasz');
  expect(host.textContent).toContain('Łukasz Żółć');
  fetchActiveSeasonDirectory.mockImplementation(() => new Promise(() => {}));
  await render({ activeSeason: 2027 });
  expect(host.textContent).not.toContain('Łukasz Żółć');
  await act(async () => jest.advanceTimersByTime(200));
  expect(fetchActiveSeasonDirectory).toHaveBeenLastCalledWith(2027);
});

test('failed loading has a working retry rather than a false empty result', async () => {
  fetchActiveSeasonDirectory.mockRejectedValueOnce(new Error('offline'));
  await render(); await type('biali');
  expect(host.textContent).toContain('Nie udało się wczytać wyników.');
  const retry = [...host.querySelectorAll('button')].find(button => button.textContent === 'Spróbuj ponownie');
  await act(async () => Simulate.click(retry));
  await act(async () => jest.advanceTimersByTime(200));
  expect(host.querySelectorAll('a')).toHaveLength(2);
});
