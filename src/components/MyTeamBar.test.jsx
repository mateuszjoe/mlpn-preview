import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MyTeamBar from './MyTeamBar';

const now = new Date('2026-11-26T10:00:00Z');
const teams = [{ id: 'home', name: 'Al Mar Wołomin', league: '1st' }, { id: 'away', name: 'Łódzkie Żółwie', league: '2nd' }];
const fixture = { id: 'match-1', season: 2026, status: 'scheduled', homeTeamId: 'home', awayTeamId: 'away', home: teams[0].name, away: teams[1].name, date: '2026-11-28', time: '18:30' };
let host, root, props;
const originalPublicUrl = process.env.PUBLIC_URL;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  process.env.PUBLIC_URL = '/mlpn-preview';
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  props = { teams, fixtures: [fixture], season: 2026, now, onOpenMatch: jest.fn(), onOpenTeam: jest.fn() };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = originalPublicUrl;
});
const render = async extras => act(async () => root.render(<MyTeamBar {...props} {...extras} />));
const click = async (element, extras = {}) => act(async () => Simulate.click(element, { button: 0, ...extras }));

test('shows the next opponent and time with preview-prefixed links and normal modified-click behavior', async () => {
  await render({ teamId: 'home' });
  const matchLink = host.querySelector('.mlpn-my-team__match');
  expect(matchLink.getAttribute('href')).toBe('/mlpn-preview/mecz/match-1?sezon=2026');
  expect(matchLink.textContent).toContain('Łódzkie Żółwie');
  expect(matchLink.textContent).toContain('28.11 · 18:30');
  expect(matchLink.getAttribute('aria-label')).toContain('Al Mar Wołomin z Łódzkie Żółwie, SOB, 28.11 · 18:30');
  expect(host.querySelector('.mlpn-my-team__name').getAttribute('href')).toBe('/mlpn-preview/druzyna/Al%20Mar%20Wo%C5%82omin?sezon=2026');
  const preventDefault = jest.fn();
  await click(matchLink, { ctrlKey: true, preventDefault });
  expect(props.onOpenMatch).not.toHaveBeenCalled(); expect(preventDefault).not.toHaveBeenCalled();
  await click(matchLink);
  expect(props.onOpenMatch).toHaveBeenCalledWith('match-1');
});

test('the bar only shows the team and match, with no duplicate account editor', async () => {
  await render({ teamId: 'home' });
  expect(host.querySelector('button, input, [role="dialog"]')).toBeNull();
  expect(host.textContent).not.toContain('Zmień');
});

test('stale team preferences cannot display another season and hidden dates stay private', async () => {
  await render({ teamId: 'retired-team' });
  expect(host.querySelector('.mlpn-my-team__match')).toBeNull();
  expect(host.querySelector('.mlpn-my-team__name')).toBeNull();
  await render({ teamId: 'home', fixtures: [{ ...fixture, scheduleHidden: true, date: null, time: '', scheduleDate: '2026-12-22', scheduleTime: '21:30' }] });
  expect(host.textContent).toContain('Termin wkrótce');
  expect(host.textContent).not.toContain('21:30'); expect(host.textContent).not.toContain('22.12');
  await render({ teamId: 'home', fixtures: [] });
  expect(host.textContent).toContain('Kolejny mecz nie jest jeszcze zaplanowany.');
});

test('the selected team crest and name share one accessible profile link', async () => {
  const logoTeams = teams.map((team, index) => ({ ...team, logoUrl: `https://images.example/club-${index}.png` }));
  await render({ teamId: 'home', teams: logoTeams });
  const teamLink = host.querySelector('.mlpn-my-team__name');
  expect(teamLink.querySelector('img').getAttribute('src')).toBe('https://images.example/club-0.png');
  expect(teamLink.querySelector('img').alt).toBe('');
  expect(teamLink.getAttribute('aria-label')).toBe('Twoja drużyna: Al Mar Wołomin');
  expect(host.querySelectorAll('a[href*="/druzyna/"]')).toHaveLength(1);
  expect(teamLink.querySelector('button, a')).toBeNull();
  await click(teamLink);
  expect(props.onOpenTeam).toHaveBeenCalledWith('Al Mar Wołomin');
});

test('a missing or broken crest falls back without a broken image and resets on a new team or source', async () => {
  const logoTeams = [
    { id: 'empty', name: 'Klub bez herbu' },
    { id: 'first', name: 'Pierwszy klub', logoUrl: 'https://images.example/broken.png' },
    { id: 'second', name: 'Drugi klub', logoUrl: 'https://images.example/second.png' },
  ];
  await render({ teams: logoTeams, teamId: 'empty' });
  expect(host.querySelector('.mlpn-my-team__name img')).toBeNull();
  expect(host.querySelector('.mlpn-my-team__name .mlpn-my-team__symbol')).not.toBeNull();
  await render({ teams: logoTeams, teamId: 'first' });
  await act(async () => Simulate.error(host.querySelector('.mlpn-my-team__name img')));
  expect(host.querySelector('.mlpn-my-team__name img')).toBeNull();
  expect(host.querySelector('.mlpn-my-team__name .mlpn-my-team__symbol')).not.toBeNull();
  await render({ teams: logoTeams, teamId: 'second' });
  expect(host.querySelector('.mlpn-my-team__name img').getAttribute('src')).toBe('https://images.example/second.png');
  await render({ teams: logoTeams, teamId: 'first' });
  expect(host.querySelector('.mlpn-my-team__name img').getAttribute('src')).toBe('https://images.example/broken.png');
  await act(async () => Simulate.error(host.querySelector('.mlpn-my-team__name img')));
  await render({ teams: logoTeams.map(team => team.id === 'first' ? { ...team, logoUrl: 'https://images.example/fixed.png' } : team), teamId: 'first' });
  expect(host.querySelector('.mlpn-my-team__name img').getAttribute('src')).toBe('https://images.example/fixed.png');
});

test('FC Faworyt uses the preferred local crest rather than a stale storage logo', async () => {
  const faworyt = { id: 'faworyt', name: 'FC Faworyt', league: '3rd', logoUrl: 'https://example.supabase.co/storage/v1/object/public/logos/old.png' };
  await render({ teams: [faworyt], teamId: 'faworyt' });
  expect(host.querySelector('.mlpn-my-team__name img').getAttribute('src')).toContain('/fc faworyt.png');
});
