import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import HomeMatchTimeline from './HomeMatchTimeline';
import MatchSchedulePage from './MatchSchedulePage';

const now = new Date('2026-10-01T12:00:00+02:00');
const game = (id, date, time, extra = {}) => ({ id, date, time, season: 2026, status: 'scheduled', league: '1st', round: 22, home: `Gospodarze ${id}`, away: `Goście ${id}`, homeGoals: 0, awayGoals: 0, ...extra });
let host, root, originalShow, originalClose;
const originalPublicUrl = process.env.PUBLIC_URL;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  process.env.PUBLIC_URL = '/mlpn-preview';
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  originalShow = HTMLDialogElement.prototype.showModal;
  originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  HTMLDialogElement.prototype.showModal = originalShow; HTMLDialogElement.prototype.close = originalClose;
  if (originalPublicUrl === undefined) delete process.env.PUBLIC_URL; else process.env.PUBLIC_URL = originalPublicUrl;
});
const renderHome = async props => act(async () => root.render(<HomeMatchTimeline season={2026} now={now} {...props} />));
const renderPage = async props => act(async () => root.render(<MatchSchedulePage season={2026} now={now} {...props} />));
const click = async (element, props = {}) => act(async () => Simulate.click(element, { button: 0, ...props }));
const rows = () => [...host.querySelectorAll('.match-timeline__row')];

test('homepage uses cross-league kickoff order, not round order, and preserves match and team links', async () => {
  const fixtures = [game('later', '2026-10-04', '10:00', { round: 1 }), game('nearest', '2026-10-03', '09:00', { league: '3rd', round: 24 }), game('second', '2026-10-03', '10:00', { league: '2nd', round: 7 })];
  const onOpenTeam = jest.fn(); const onOpenSchedule = jest.fn();
  await renderHome({ fixtures, onOpenTeam, onOpenSchedule });
  expect(host.querySelector('.home-match-timeline__featured').textContent).toContain('Gospodarze nearest');
  expect(host.querySelector('.home-match-timeline__featured').textContent).toContain('III Liga · Kolejka 24');
  expect(host.querySelector('.home-match-timeline__middle').textContent).toContain('09:00');
  expect(rows().map(row => row.getAttribute('href'))).toEqual(['/mlpn-preview/mecz/second?sezon=2026', '/mlpn-preview/mecz/later?sezon=2026']);
  const team = host.querySelector('.home-match-timeline__team');
  expect(team.getAttribute('href')).toBe('/mlpn-preview/druzyna/Gospodarze%20nearest?sezon=2026');
  await click(team, { ctrlKey: true }); expect(onOpenTeam).not.toHaveBeenCalled();
  await click(team); expect(onOpenTeam).toHaveBeenCalledWith('Gospodarze nearest');
  const schedule = host.querySelector('.home-match-timeline__heading a');
  expect(schedule.getAttribute('href')).toBe('/mlpn-preview/harmonogram?sezon=2026');
  expect(host.querySelectorAll('a[href="/mlpn-preview/harmonogram?sezon=2026"]')).toHaveLength(1);
  await click(schedule); expect(onOpenSchedule).toHaveBeenCalledTimes(1);
});

test('clicking a match opens details without navigation and close returns keyboard focus', async () => {
  const fixtures = [game('first', '2026-10-03', '10:00'), game('next', '2026-10-03', '11:00')];
  await renderHome({ fixtures, renderMatchDetails: match => <p>Raport {match.id}</p> });
  const matchLink = rows()[0]; matchLink.focus();
  await click(matchLink, { metaKey: true }); expect(document.querySelector('dialog')).toBeNull();
  await click(matchLink);
  expect(document.querySelector('dialog').textContent).toContain('Raport next');
  await click(document.querySelector('dialog button'));
  expect(document.querySelector('dialog')).toBeNull(); expect(document.activeElement).toBe(matchLink);
});

test('live fixture is promoted and scheduled score defaults are not shown as results', async () => {
  await renderHome({ fixtures: [game('next', '2026-10-01', '15:00'), game('live', '2026-10-01', '13:00', { status: 'live', homeGoals: 3, awayGoals: 2 })] });
  expect(host.querySelector('.home-match-timeline__featured').textContent).toContain('Na żywo');
  expect(host.querySelector('.home-match-timeline__middle').textContent).toContain('3 : 2');
  expect(rows()[0].textContent).toContain('15:00'); expect(rows()[0].querySelector('.match-timeline__row-score')).toBeNull();
});

test('full schedule covers five calendar days, advances by five days, and filters leagues', async () => {
  const fixtures = [game('one', '2026-10-03', '10:00'), game('two', '2026-10-05', '12:00', { league: '2nd' }), game('three', '2026-10-08', '12:00')];
  await renderPage({ fixtures });
  expect(host.querySelectorAll('.match-schedule__days > section')).toHaveLength(5);
  expect(host.querySelector('input[type="date"]').value).toBe('2026-10-03');
  expect(rows()).toHaveLength(2);
  await act(async () => Simulate.change(host.querySelector('select'), { target: { value: '2nd' } }));
  expect(rows()).toHaveLength(1); expect(rows()[0].textContent).toContain('Gospodarze two');
  await click(host.querySelector('[aria-label="Następne 5 dni"]'));
  expect(host.querySelector('input[type="date"]').value).toBe('2026-10-08'); expect(rows()).toHaveLength(0);
  await click(host.querySelector('.match-schedule__nearest'));
  expect(host.querySelector('input[type="date"]').value).toBe('2026-10-03'); expect(rows()).toHaveLength(2);
});

test('hidden schedule is separated from dated fixtures and never leaks its date or time', async () => {
  const fixtures = [game('normal', '2026-10-03', '10:00'), game('hidden', '2026-10-04', '21:27', { scheduleHidden: true, scheduleDate: '2026-10-04', scheduleTime: '21:27' })];
  await renderPage({ fixtures });
  expect(host.querySelector('.match-schedule__undated').textContent).toContain('Gospodarze hidden');
  expect(host.textContent).not.toContain('21:27');
  expect(host.querySelector('.match-schedule__undated a').getAttribute('aria-label')).toContain('Termin wkrótce');
  await renderHome({ fixtures: [fixtures[1], game('old', '2026-09-30', '12:00', { played: true, status: 'completed' })] });
  expect(host.querySelector('.home-match-timeline__featured')).toBeNull();
  expect(host.textContent).not.toContain('Gospodarze old'); expect(host.textContent).toContain('Termin nieustalony: 1');
});

test('missing completed results are not presented as 0:0 while walkover scores remain visible', async () => {
  const fixtures = [game('unknown-result', '2026-10-03', '10:00', { status: 'completed', played: true, resultConfirmed: false }), game('walkover', '2026-10-03', '11:00', { status: 'walkover_home', played: true, resultConfirmed: false, homeGoals: 3 })];
  await renderPage({ fixtures, initialStartDate: '2026-10-03' });
  expect(rows()[0].textContent).toContain('Brak wyniku');
  expect(rows()[0].querySelector('.match-timeline__row-score')).toBeNull();
  expect(rows()[1].querySelector('.match-timeline__row-score').textContent).toBe('3 : 0');
});
