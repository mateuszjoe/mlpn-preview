import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MatchParticipants, { PlayerProfileLink } from './MatchParticipants';

let host;
let root;
let scrollTo;

const playerHref = id => `/zawodnik/${encodeURIComponent(id)}?sezon=2010&ctx=3rd&sekcja=calendar`;
const player = {
  key: 'scorer', playerId: 'scorer', playerName: 'Piotr Szulim',
  number: null, pos: '', goals: 5, penalties: 2, ownGoals: 1,
  assists: 3, yellows: 2, reds: 1,
};

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  scrollTo.mockRestore();
});

test('renders one compact row per player with accessible event counts and penalty detail', async () => {
  const awayPlayer = {
    ...player, key: 'away-scorer', playerId: 'away-scorer', playerName: 'Jakub Rokicki',
    goals: 4, penalties: 0, ownGoals: 0, assists: 0, yellows: 0, reds: 0,
  };
  await act(async () => root.render(<MatchParticipants
    participants={{ home: [player], away: [awayPlayer] }}
    homeName="Repra" awayName="MDT" darkMode={false}
    openPlayer={jest.fn()} playerHref={playerHref}
  />));

  expect(host.querySelectorAll('li')).toHaveLength(2);
  const scorer = host.querySelector(`a[href="${playerHref(player.playerId)}"]`);
  expect(scorer).not.toBeNull();
  const row = scorer.closest('li');
  for (const label of ['Bramki: 5', 'Asysty: 3', 'Żółte kartki: 2', 'Czerwone kartki: 1', 'Bramki samobójcze: 1']) {
    expect(row.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
  }
  expect(row.querySelector('[title="Bramki: 5, w tym z karnych: 2"]')).not.toBeNull();
  expect(row.textContent).toMatch(/(?:[×x]\s*5|5\s*[×x])/);
  expect(host.textContent).toContain('Repra');
  expect(host.textContent).toContain('MDT');
});

test('keeps an unidentified historical player visible without a fabricated profile link', async () => {
  await act(async () => root.render(<MatchParticipants
    participants={{ home: [{ ...player, key: 'legacy:Piotr Szulim', playerId: null }], away: [] }}
    homeName="Repra" awayName="MDT" darkMode
    openPlayer={jest.fn()} playerHref={playerHref}
  />));
  expect(host.querySelectorAll('li')).toHaveLength(1);
  expect(host.querySelector('li').textContent).toMatch(/Szulim/);
  expect(host.querySelector('li a')).toBeNull();
  expect(host.querySelector('[aria-label="Bramki: 5"]')).not.toBeNull();
});

test('player links retain season/context and use in-app navigation only for a normal click', async () => {
  const openPlayer = jest.fn();
  await act(async () => root.render(<PlayerProfileLink
    player={player} playerHref={playerHref} openPlayer={openPlayer}
    className="player-link" title="Profil zawodnika"
  >Piotr Szulim</PlayerProfileLink>));
  const link = host.querySelector('a.player-link');
  expect(link.getAttribute('href')).toBe('/zawodnik/scorer?sezon=2010&ctx=3rd&sekcja=calendar');
  expect(link.getAttribute('title')).toBe('Profil zawodnika');
  const preventDefault = jest.fn();
  await act(async () => Simulate.click(link, { button: 0, preventDefault }));
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(openPlayer).toHaveBeenCalledWith('scorer');
  openPlayer.mockClear();

  for (const modifier of [
    { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true },
    { button: 1 }, { defaultPrevented: true },
  ]) {
    const nativeDefault = jest.fn();
    await act(async () => Simulate.click(link, { button: 0, ...modifier, preventDefault: nativeDefault }));
    expect(nativeDefault).not.toHaveBeenCalled();
  }
  expect(openPlayer).not.toHaveBeenCalled();
});

test('a player link still works as a native anchor when the in-app callback is absent', async () => {
  await act(async () => root.render(<PlayerProfileLink player={player} playerHref={playerHref}>
    Piotr Szulim
  </PlayerProfileLink>));
  const link = host.querySelector('a');
  expect(link.getAttribute('href')).toBe(playerHref('scorer'));
  const preventDefault = jest.fn();
  await act(async () => Simulate.click(link, { button: 0, preventDefault }));
  expect(preventDefault).not.toHaveBeenCalled();
});

test('the shared profile link does not navigate an unidentified MVP', async () => {
  const openPlayer = jest.fn();
  await act(async () => root.render(<PlayerProfileLink
    player={{ playerId: null }} playerHref={playerHref} openPlayer={openPlayer}
    className="mvp-player" title="MVP"
  >Archiwalny zawodnik</PlayerProfileLink>));
  expect(host.querySelector('a')).toBeNull();
  expect(host.querySelector('span.mvp-player').textContent).toBe('Archiwalny zawodnik');
  expect(openPlayer).not.toHaveBeenCalled();
});
