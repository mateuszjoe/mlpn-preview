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
  props = { teams, fixtures: [fixture], season: 2026, now, onTeamChange: jest.fn(), onOpenMatch: jest.fn(), onOpenTeam: jest.fn() };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = originalPublicUrl;
});
const render = async extras => act(async () => root.render(<MyTeamBar {...props} {...extras} />));
const click = async (element, extras = {}) => act(async () => Simulate.click(element, { button: 0, ...extras }));
const trigger = () => host.querySelector('.mlpn-my-team__choose');

test('searches and selects an active team with keyboard support and restores focus', async () => {
  await render(); await click(trigger());
  const input = host.querySelector('input');
  expect(document.activeElement).toBe(input);
  await act(async () => Simulate.change(input, { target: { value: 'lodzkie zolwie' } }));
  const options = host.querySelectorAll('.mlpn-my-team__option');
  expect(options.length).toBe(1); expect(options[0].textContent).toContain('Łódzkie Żółwie');
  await act(async () => Simulate.keyDown(input, { key: 'ArrowDown' }));
  expect(document.activeElement).toBe(options[0]);
  await click(options[0]);
  expect(props.onTeamChange).toHaveBeenCalledWith('away');
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

test('shows the next opponent and time with preview-prefixed links and normal modified-click behavior', async () => {
  await render({ teamId: 'home' });
  const matchLink = host.querySelector('.mlpn-my-team__match');
  expect(matchLink.getAttribute('href')).toBe('/mlpn-preview/mecz/match-1?sezon=2026');
  expect(matchLink.textContent).toContain('Łódzkie Żółwie');
  expect(matchLink.textContent).toContain('28.11 · 18:30');
  expect(host.querySelector('.mlpn-my-team__name').getAttribute('href')).toBe('/mlpn-preview/druzyna/Al%20Mar%20Wo%C5%82omin?sezon=2026');
  const preventDefault = jest.fn();
  await click(matchLink, { ctrlKey: true, preventDefault });
  expect(props.onOpenMatch).not.toHaveBeenCalled(); expect(preventDefault).not.toHaveBeenCalled();
  await click(matchLink);
  expect(props.onOpenMatch).toHaveBeenCalledWith('match-1');
});

test('the chooser can be dismissed or the selection removed without creating a team', async () => {
  await render({ teamId: 'home' }); await click(trigger());
  await act(async () => Simulate.keyDown(host.querySelector('input'), { key: 'Escape' }));
  expect(host.querySelector('[role="dialog"]')).toBeNull();
  await click(trigger()); await click(host.querySelector('.mlpn-my-team__remove'));
  expect(props.onTeamChange).toHaveBeenCalledWith(null);
});

test('stale team preferences cannot display another season and hidden dates stay private', async () => {
  await render({ teamId: 'retired-team' });
  expect(host.querySelector('.mlpn-my-team__match')).toBeNull();
  expect(trigger().getAttribute('aria-label')).toBe('Wybierz swoją drużynę');
  await render({ teamId: 'home', fixtures: [{ ...fixture, scheduleHidden: true, date: null, time: '', scheduleDate: '2026-12-22', scheduleTime: '21:30' }] });
  expect(host.textContent).toContain('Termin wkrótce');
  expect(host.textContent).not.toContain('21:30'); expect(host.textContent).not.toContain('22.12');
  await render({ teamId: 'home', fixtures: [] });
  expect(host.textContent).toContain('Kolejny mecz nie jest jeszcze zaplanowany.');
});

test('the selected team crest and name share one profile link, and picker options show their crests', async () => {
  const logoTeams = teams.map((team, index) => ({ ...team, logoUrl: `https://images.example/club-${index}.png` }));
  await render({ teamId: 'home', teams: logoTeams });
  const teamLink = host.querySelector('.mlpn-my-team__name');
  expect(teamLink.querySelector('img').getAttribute('src')).toBe('https://images.example/club-0.png');
  expect(teamLink.querySelector('img').alt).toBe('');
  expect(host.querySelectorAll('a[href*="/druzyna/"]')).toHaveLength(1);
  expect(teamLink.querySelector('button, a')).toBeNull();
  await click(teamLink);
  expect(props.onOpenTeam).toHaveBeenCalledWith('Al Mar Wołomin');
  await click(trigger());
  expect([...host.querySelectorAll('.mlpn-my-team__option img')].map(img => img.getAttribute('src')))
    .toEqual(['https://images.example/club-0.png', 'https://images.example/club-1.png']);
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
  await click(trigger());
  expect(host.querySelector('.mlpn-my-team__option img').getAttribute('src')).toContain('/fc faworyt.png');
});
