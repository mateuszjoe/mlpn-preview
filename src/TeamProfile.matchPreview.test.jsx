import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import { TeamProfile } from './App';
import { fetchMatchDetails, fetchTeamProfile, fetchTeamRoster, fetchTeamHistory } from './services/supabaseQueries';

jest.mock('./lib/supabase', () => ({ publicSupabase: {}, supabase: {} }));
jest.mock('./services/supabaseQueries', () => ({
  fetchMatchDetails: jest.fn(), fetchTeamProfile: jest.fn(), fetchTeamRoster: jest.fn(), fetchTeamHistory: jest.fn(),
}));

const played = {
  id: 'played-1', home: 'Gospodarze', away: 'Goście', homeTeamId: 'home', awayTeamId: 'away',
  league: '1st', round: 20, date: '2026-11-08', time: '18:30', status: 'completed', homeGoals: 4, awayGoals: 1,
};
const upcoming = { ...played, id: 'upcoming-1', round: 21, date: '2026-12-10', time: '19:15', status: 'scheduled', homeGoals: null, awayGoals: null };
const hidden = { ...upcoming, id: 'hidden-1', round: 22, date: null, time: '', scheduleDate: '2027-02-28', scheduleTime: '21:45', scheduleHidden: true };
const live = { ...upcoming, id: 'live-1', round: 21, date: '2026-12-11', status: 'live', homeGoals: 7, awayGoals: 3 };
const event = { type: 'GOAL', teamId: 'home', team: 'Gospodarze', playerId: 'player-1', playerName: 'Jan Zawodnik' };
const originalPublicUrl = process.env.PUBLIC_URL;
let host, root, props, originalShowModal, originalClose;

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  process.env.PUBLIC_URL = '/mlpn-preview';
  window.history.replaceState({}, '', '/mlpn-preview/druzyna/Gospodarze?sezon=2026');
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  originalShowModal = HTMLDialogElement.prototype.showModal;
  originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  fetchTeamProfile.mockResolvedValue({}); fetchTeamRoster.mockResolvedValue([]); fetchTeamHistory.mockResolvedValue([]);
  fetchMatchDetails.mockResolvedValue({ events: [event, { ...event, id: 'goal-2' }], lineups: [] });
  props = {
    darkMode: false, team: 'Gospodarze', leagueId: '1st', currentSeason: 2026,
    teamRow: {}, recentMatches: [played], matches: [played], fixtures: [played, upcoming, hidden, live],
    stats: { tableByLeague: {}, teamStats: {} }, playersByTeam: {},
    onBack: jest.fn(), openTeam: jest.fn(), openPlayer: jest.fn(), openGallery: jest.fn(), goToLeague: jest.fn(),
  };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = originalPublicUrl;
  jest.restoreAllMocks(); jest.clearAllMocks();
});
const render = async next => act(async () => root.render(<TeamProfile {...props} {...next} />));
const dialog = () => document.querySelector('.mlpn-match-dialog');
const miniLink = id => [...host.querySelectorAll('.mlpn-team-match-preview-link')].find(link => link.getAttribute('href').includes(`/mecz/${id}`));
const click = async (element, options = {}) => act(async () => Simulate.click(element, { button: 0, ...options }));
const closeButton = () => dialog().querySelector('[aria-label="Zamknij szczegóły meczu"]');
const scheduleToggle = () => host.querySelector('button[aria-expanded]');

test('a recent match opens its existing report and X restores the same profile without expanding the season schedule', async () => {
  await render();
  const trigger = miniLink('played-1'), url = window.location.href;
  expect(trigger.getAttribute('href')).toContain('/mlpn-preview/mecz/played-1');
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
  expect(trigger.closest('button')).toBeNull();
  trigger.focus();
  await click(trigger);
  expect(dialog().hasAttribute('open')).toBe(true);
  expect(dialog().textContent).toContain('4 - 1');
  expect(dialog().querySelector('[aria-label="Jan Zawodnik"]').getAttribute('href')).toContain('/mlpn-preview/zawodnik/player-1');
  expect(dialog().textContent).toContain('⚽×2');
  expect(fetchMatchDetails).toHaveBeenCalledWith('played-1');
  expect(scheduleToggle().getAttribute('aria-expanded')).toBe('false');
  expect(window.location.href).toBe(url);
  await click(closeButton());
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(window.location.href).toBe(url);
  expect(window.scrollTo).not.toHaveBeenCalled();
  expect(props.onBack).not.toHaveBeenCalled();
});

test('opening and dismissing a match leaves an already expanded full schedule intact', async () => {
  await render();
  await click(scheduleToggle());
  expect(scheduleToggle().getAttribute('aria-expanded')).toBe('true');
  await click(miniLink('played-1'));
  await act(async () => dialog().dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(dialog()).toBeNull();
  expect(scheduleToggle().getAttribute('aria-expanded')).toBe('true');
  expect(host.textContent).toContain('Pełny terminarz');
});

test('upcoming matches show their date while hidden fixtures do not disclose the internal schedule', async () => {
  await render();
  await click(miniLink('upcoming-1'));
  expect(dialog().textContent).toContain('2026-12-10');
  expect(dialog().textContent).toContain('19:15');
  expect(fetchMatchDetails).not.toHaveBeenCalled();
  await click(closeButton());
  await click(miniLink('hidden-1'));
  expect(dialog().textContent).toContain('Termin wkrótce');
  expect(dialog().textContent).not.toContain('2027-02-28');
  expect(dialog().textContent).not.toContain('21:45');
});

test('a live match uses the original live score rather than the null schedule result', async () => {
  await render(); await click(miniLink('live-1'));
  expect(dialog().textContent).toContain('7 - 3');
  expect(fetchMatchDetails).toHaveBeenCalledWith('live-1');
});

test('following player or team links dismisses the dialog before normal profile navigation', async () => {
  await render(); await click(miniLink('played-1'));
  await click(dialog().querySelector('[aria-label="Jan Zawodnik"]'));
  expect(props.openPlayer).toHaveBeenCalledWith('player-1');
  expect(dialog()).toBeNull();
  await click(miniLink('played-1'));
  const sameTeam = [...dialog().querySelectorAll('button')].find(button => button.textContent === 'Gospodarze');
  await click(sameTeam);
  expect(props.openTeam).toHaveBeenCalledWith('Gospodarze');
  expect(dialog()).toBeNull();
});

test('modified clicks keep ordinary match links and switching season clears a local match preview', async () => {
  await render();
  const preventDefault = jest.fn();
  await click(miniLink('played-1'), { ctrlKey: true, preventDefault });
  expect(dialog()).toBeNull(); expect(preventDefault).not.toHaveBeenCalled();
  await click(miniLink('played-1'));
  await render({ currentSeason: 2027 });
  expect(dialog()).toBeNull();
});
