import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MainNavigation, { MobileNavigation } from './MainNavigation';

const items = [
  { id: 'home', label: 'Strona główna', href: '/', children: [{ id: 'news', label: 'Aktualności', href: '/aktualnosci' }] },
  { id: 'tournaments', label: 'Turnieje', href: '/turnieje' },
  { id: 'leagues', label: 'Ligi', active: true, children: [
    { id: '1st', label: 'I Liga', href: '/1-liga', active: true, children: [
      { id: 'table', label: 'Tabela', href: '/1-liga/tabela', active: true },
      { id: 'calendar', label: 'Kalendarz', href: '/1-liga/kalendarz' },
    ] },
    { id: '2nd', label: 'II Liga', href: '/2-liga' },
    { id: '3rd', label: 'III Liga', href: '/3-liga', disabled: true, disabledReason: 'III Liga nie istniała w tym sezonie', children: [{ id: 'table', label: 'Tabela', href: '/3-liga/tabela' }] },
  ] },
  { id: 'info', label: 'Info', href: '/info/o-nas', children: [{ id: 'contact', label: 'Kontakt', href: '/info/kontakt' }] },
  { id: 'book', label: 'Księga MLPN', href: '/ksiega-mlpn' },
  { id: 'games', label: 'Gry MLPN', href: '/gry' },
];

let host;
let root;
let onNavigate;
const click = element => act(async () => Simulate.click(element));
const key = (element, value) => act(async () => Simulate.keyDown(element, { key: value }));
const render = async Component => act(async () => root.render(<Component items={items} onNavigate={onNavigate} />));

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  onNavigate = jest.fn();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

test('desktop has six fixed top entries and keeps ordinary destinations as native links', async () => {
  await render(MainNavigation);
  const topEntries = host.querySelectorAll('.mlpn-main-navigation__items > li');
  expect(topEntries).toHaveLength(6);
  expect(Array.from(topEntries).map(node => node.firstElementChild.textContent)).toEqual(items.map(item => item.label));
  expect(host.querySelector('a[href="/"]')).not.toBeNull();
  expect(host.querySelector('a[href="/gry"]')).not.toBeNull();
  expect(host.querySelector('a[href="/info/kontakt"]')).toBeNull();
  expect(host.querySelector('a[href="/aktualnosci"]')).toBeNull();
  expect(host.querySelectorAll('button')).toHaveLength(1);
});

test('desktop league disclosure opens, navigates to the chosen league and closes', async () => {
  await render(MainNavigation);
  const trigger = host.querySelector('button');
  const panel = document.getElementById(trigger.getAttribute('aria-controls'));
  expect(panel.hidden).toBe(true);
  await click(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(panel.hidden).toBe(false);
  await click(panel.querySelector('a[href="/2-liga"]'));
  expect(onNavigate).toHaveBeenCalledWith(items[2].children[1], expect.any(Object));
  expect(panel.hidden).toBe(true);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

test('desktop supports Enter, Space, ArrowDown and Escape with focus returning to the trigger', async () => {
  await render(MainNavigation);
  const trigger = host.querySelector('button');
  const panel = document.getElementById(trigger.getAttribute('aria-controls'));
  trigger.focus();
  await key(trigger, 'Enter');
  expect(panel.hidden).toBe(false);
  await key(trigger, ' ');
  expect(panel.hidden).toBe(true);
  await key(trigger, 'ArrowDown');
  expect(document.activeElement).toBe(panel.querySelector('a'));
  await key(document.activeElement, 'Escape');
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

test('desktop disclosure closes on outside pointer and when keyboard focus leaves', async () => {
  await render(MainNavigation);
  const trigger = host.querySelector('button');
  const panel = document.getElementById(trigger.getAttribute('aria-controls'));
  await click(trigger);
  await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(panel.hidden).toBe(true);
  await key(trigger, 'ArrowDown');
  expect(panel.hidden).toBe(false);
  await act(async () => host.querySelector('a[href="/gry"]').focus());
  expect(panel.hidden).toBe(true);
});

test('disabled III Liga has an explanation and no navigable destination', async () => {
  await render(MainNavigation);
  await click(host.querySelector('button'));
  expect(host.querySelector('a[href="/3-liga"]')).toBeNull();
  const disabled = host.querySelector('[aria-disabled="true"]');
  expect(disabled.textContent).toContain('III Liga nie istniała w tym sezonie');
  await click(disabled);
  expect(onNavigate).not.toHaveBeenCalled();
});

test('modified link clicks keep their event and browser default available to the parent', async () => {
  await render(MainNavigation);
  await act(async () => Simulate.click(host.querySelector('a[href="/gry"]'), { ctrlKey: true, button: 0 }));
  const [item, event] = onNavigate.mock.calls[0];
  expect(item.id).toBe('games');
  expect(event.ctrlKey).toBe(true);
  expect(event.isDefaultPrevented()).toBe(false);
});

test('mobile keeps parents directly navigable and expands their subsections separately without reordering', async () => {
  await render(MobileNavigation);
  const labels = () => Array.from(host.querySelectorAll('.mlpn-mobile-navigation__items > li > .mlpn-mobile-navigation__row > :first-child .mlpn-navigation__label')).map(node => node.textContent);
  expect(labels()).toEqual(items.map(item => item.label));
  await click(host.querySelector('a[href="/"]'));
  expect(onNavigate.mock.calls[0][0].id).toBe('home');
  const expandHome = host.querySelector('button[aria-label="Rozwiń: Strona główna"]');
  const homePanel = document.getElementById(expandHome.getAttribute('aria-controls'));
  expect(homePanel.hidden).toBe(true);
  await click(expandHome);
  expect(homePanel.hidden).toBe(false);
  await click(homePanel.querySelector('a[href="/aktualnosci"]'));
  expect(onNavigate.mock.calls[1][0].id).toBe('news');
  expect(labels()).toEqual(items.map(item => item.label));
});

test('mobile starts with six collapsed rows, including the active league, and expands only on request', async () => {
  await render(MobileNavigation);
  const leagues = host.querySelector('.mlpn-mobile-navigation__group');
  expect(host.querySelectorAll('.mlpn-mobile-navigation__items > li')).toHaveLength(6);
  expect(host.querySelectorAll('button[aria-expanded="true"]')).toHaveLength(0);
  expect(leagues.getAttribute('aria-expanded')).toBe('false');
  const leaguePanel = document.getElementById(leagues.getAttribute('aria-controls'));
  expect(leaguePanel.hidden).toBe(true);
  await click(leagues);
  expect(leagues.getAttribute('aria-expanded')).toBe('true');
  const expandLeague = host.querySelector('button[aria-label="Rozwiń: I Liga"]');
  expect(expandLeague.getAttribute('aria-expanded')).toBe('false');
  await click(expandLeague);
  const table = host.querySelector('a[href="/1-liga/tabela"]');
  expect(table.getAttribute('aria-current')).toBe('page');
  expect(table.closest('ul').hidden).toBe(false);
  await click(table);
  expect(onNavigate.mock.calls[0][0].id).toBe('table');
  const collapseLeague = host.querySelector('button[aria-label="Zwiń: I Liga"]');
  await key(table, 'Escape');
  expect(table.closest('ul').hidden).toBe(true);
  expect(document.activeElement).toBe(collapseLeague);
  expect(leagues.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('a[href="/3-liga"]')).toBeNull();
  expect(host.querySelector('a[href="/3-liga/tabela"]')).toBeNull();
});
