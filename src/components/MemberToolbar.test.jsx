import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MemberToolbar from './MemberToolbar';
import MyTeamBar from './MyTeamBar';
import ActiveSeasonSearch from './ActiveSeasonSearch';
import { useMember } from '../contexts/MemberContext';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';
import { fetchAllMatches } from '../services/supabaseQueries';

jest.mock('../contexts/MemberContext', () => ({ useMember: jest.fn() }));
jest.mock('../services/activeSeasonDirectory', () => ({ fetchActiveSeasonDirectory: jest.fn() }));
jest.mock('../services/supabaseQueries', () => ({ fetchAllMatches: jest.fn() }));
jest.mock('./ActiveSeasonSearch', () => ({ __esModule: true, default: jest.fn(() => null) }));
jest.mock('./MyTeamBar', () => {
  const React = require('react');
  const Component = jest.requireActual('./MyTeamBar').default;
  return { __esModule: true, default: jest.fn(props => React.createElement(Component, props)) };
});

const teams = [{ id: 'team-a', name: 'Al Mar Wołomin', league: '1st' }, { id: 'team-b', name: 'Rebelianci', league: '1st' }];
const directory = { season: 2026, teams, players: [] };
const fixture = { id: 'current-fixture', season: 2026, status: 'scheduled',
  homeTeamId: 'team-a', awayTeamId: 'team-b', home: teams[0].name, away: teams[1].name,
  date: '2026-12-05', time: '19:30' };
const oldFixture = { ...fixture, id: 'archive-fixture', season: 2025, away: 'Dawny rywal', date: '2025-12-05' };
const deferred = () => { let resolve, reject; const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; }); return { promise, resolve, reject }; };
let host, root, member, props, visibility, originalVisibility;
beforeEach(() => {
  jest.useFakeTimers('modern'); jest.setSystemTime(new Date('2026-11-26T10:00:00Z'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  MyTeamBar.mockImplementation(value => React.createElement(jest.requireActual('./MyTeamBar').default, value));
  ActiveSeasonSearch.mockImplementation(() => null);
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  visibility = 'visible';
  originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  member = { user: { id: 'user-a' }, teamId: 'team-a', saving: false, saveError: '', saveTeam: jest.fn() };
  useMember.mockImplementation(() => member);
  fetchActiveSeasonDirectory.mockResolvedValue(directory);
  fetchAllMatches.mockResolvedValue({ fixtures: [fixture] });
  props = { activeSeason: 2026, viewedSeason: 2026, fixtures: [fixture],
    onOpenAccount: jest.fn(), onSearchSelect: jest.fn(), onOpenTeam: jest.fn(), onOpenMatch: jest.fn() };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); jest.useRealTimers(); jest.clearAllMocks();
  if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility);
  else delete document.visibilityState;
});
const render = async extra => act(async () => root.render(<MemberToolbar {...props} {...extra} />));
const click = async element => act(async () => Simulate.click(element, { button: 0 }));
const lastProps = component => component.mock.calls.at(-1)[0];

test('current-season page reuses its fixtures and always searches the actual season', async () => {
  await render();
  expect(fetchActiveSeasonDirectory).toHaveBeenCalledWith(2026);
  expect(fetchAllMatches).not.toHaveBeenCalled();
  expect(host.querySelector('.mlpn-my-team__match').textContent).toContain('Rebelianci');
  expect(host.textContent).toContain('05.12 · 19:30');
  expect(lastProps(ActiveSeasonSearch)).toMatchObject({ activeSeason: 2026, variant: 'surface', compactOnMobile: true });
  expect(host.querySelector('.mlpn-my-team button')).toBeNull();
});

test('an archived page fetches current fixtures and never uses its old-season schedule', async () => {
  const pending = deferred(); fetchAllMatches.mockReturnValueOnce(pending.promise);
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  expect(fetchAllMatches).toHaveBeenCalledWith(2026);
  expect(host.textContent).toContain('Ładowanie terminarza');
  expect(host.textContent).not.toContain('Dawny rywal');
  expect(lastProps(ActiveSeasonSearch).activeSeason).toBe(2026);
  await act(async () => pending.resolve({ fixtures: [fixture] }));
  expect(host.querySelector('.mlpn-my-team__match').getAttribute('href')).toContain('current-fixture?sezon=2026');
  expect(lastProps(MyTeamBar).fixtures).toEqual([fixture]);
});

test('changing the actual season cannot expose old directory or resolve a late old request over new data', async () => {
  const old = deferred(), next = deferred();
  fetchAllMatches.mockImplementation(year => year === 2026 ? old.promise : next.promise);
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  const nextDirectory = { ...directory, season: 2027, teams: [{ ...teams[0], name: 'Nowa drużyna' }, teams[1]] };
  fetchActiveSeasonDirectory.mockResolvedValueOnce(nextDirectory);
  await render({ activeSeason: 2027, viewedSeason: 2025, fixtures: [oldFixture] });
  expect(host.textContent).not.toContain('Al Mar Wołomin');
  expect(host.querySelector('.mlpn-my-team__match')).toBeNull();
  await act(async () => old.resolve({ fixtures: [fixture] }));
  expect(host.querySelector('.mlpn-my-team__match')).toBeNull();
  const nextFixture = { ...fixture, season: 2027, id: 'next-fixture', date: '2027-01-12' };
  await act(async () => next.resolve({ fixtures: [nextFixture] }));
  expect(lastProps(MyTeamBar).fixtures).toEqual([nextFixture]);
  expect(host.querySelector('.mlpn-my-team__match').getAttribute('href')).toContain('next-fixture?sezon=2027');
});

test('logout cancels pending requests and shows only the account entry while keeping public search', async () => {
  const pendingDirectory = deferred(), pendingFixtures = deferred();
  fetchActiveSeasonDirectory.mockReturnValueOnce(pendingDirectory.promise);
  fetchAllMatches.mockReturnValueOnce(pendingFixtures.promise);
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  member = { ...member, user: null, teamId: null };
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  await act(async () => { pendingDirectory.resolve(directory); pendingFixtures.resolve({ fixtures: [fixture] }); });
  expect(host.querySelector('.mlpn-my-team')).toBeNull();
  expect(host.textContent).not.toContain('Rebelianci');
  expect(lastProps(ActiveSeasonSearch).activeSeason).toBe(2026);
  await click(host.querySelector('.mlpn-member-toolbar-choose'));
  expect(props.onOpenAccount).toHaveBeenCalledTimes(1);
});

test('a failed fixture read offers retry instead of claiming that no match is planned', async () => {
  fetchAllMatches.mockRejectedValueOnce(new Error('offline'));
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  expect(host.textContent).toContain('Nie udało się odświeżyć terminarza.');
  expect(host.textContent).not.toContain('Kolejny mecz nie jest jeszcze zaplanowany.');
  await click(host.querySelector('.mlpn-member-toolbar-retry'));
  expect(host.querySelector('.mlpn-my-team__match').textContent).toContain('Rebelianci');
});

test('a failed team-directory read does not masquerade as no registered teams', async () => {
  fetchActiveSeasonDirectory.mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.textContent).toContain('Nie udało się pobrać drużyn.');
  expect(host.textContent).not.toContain('Brak drużyn w aktualnym sezonie.');
  await click(host.querySelector('.mlpn-member-toolbar-retry'));
  expect(lastProps(MyTeamBar).teams).toEqual(teams);
});

test('successful empty fixtures are a true no-upcoming state with no editing action', async () => {
  await render({ fixtures: [] });
  expect(host.textContent).toContain('Kolejny mecz nie jest jeszcze zaplanowany.');
  expect(lastProps(MyTeamBar).onTeamChange).toBeUndefined();
  expect(host.querySelector('.mlpn-my-team button')).toBeNull();
  expect(host.querySelector('.mlpn-member-toolbar-retry')).toBeNull();
});

test('a member without a favourite team opens account settings rather than a second picker', async () => {
  member = { ...member, teamId: null };
  await render();
  expect(host.querySelector('.mlpn-my-team')).toBeNull();
  expect(host.querySelector('.mlpn-member-toolbar-choose').textContent).toBe('Wybierz swoją drużynę');
  await click(host.querySelector('.mlpn-member-toolbar-choose'));
  expect(props.onOpenAccount).toHaveBeenCalledTimes(1);
});

test('profile-save errors stay in account settings instead of appearing beside the next match', async () => {
  member = { ...member, saveError: 'Nie udało się zapisać profilu.' };
  await render();
  expect(host.textContent).not.toContain(member.saveError);
  expect(host.querySelector('[role="alert"]')).toBeNull();
});

test('archive fixtures refresh when visible, pause while hidden, and stop after logout', async () => {
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  expect(fetchAllMatches).toHaveBeenCalledTimes(1);
  visibility = 'hidden';
  await act(async () => jest.advanceTimersByTime(60000));
  expect(fetchAllMatches).toHaveBeenCalledTimes(1);
  visibility = 'visible';
  await act(async () => document.dispatchEvent(new Event('visibilitychange')));
  expect(fetchAllMatches).toHaveBeenCalledTimes(2);
  member = { ...member, user: null, teamId: null };
  await render({ viewedSeason: 2025, fixtures: [oldFixture] });
  await act(async () => jest.advanceTimersByTime(60000));
  expect(fetchAllMatches).toHaveBeenCalledTimes(2);
});
