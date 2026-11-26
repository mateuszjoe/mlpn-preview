import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MatchDetailsDialog from './MatchDetailsDialog';

let host, root, trigger, showModal, close, originalShow, originalClose;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  trigger = document.createElement('button'); trigger.textContent = 'Ostatni mecz'; document.body.appendChild(trigger); trigger.focus();
  originalShow = HTMLDialogElement.prototype.showModal;
  originalClose = HTMLDialogElement.prototype.close;
  showModal = jest.fn(function () { this.setAttribute('open', ''); });
  close = jest.fn(function () { this.removeAttribute('open'); });
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = close;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove(); trigger.remove();
  HTMLDialogElement.prototype.showModal = originalShow;
  HTMLDialogElement.prototype.close = originalClose;
  document.documentElement.style.removeProperty('overflow'); document.body.style.removeProperty('overflow');
  jest.restoreAllMocks();
});
const render = async props => act(async () => root.render(<MatchDetailsDialog onClose={() => {}} {...props}><a href="/zawodnik/test">Jan Kowalski</a></MatchDetailsDialog>));
const dialog = () => document.querySelector('.mlpn-match-dialog');

test('opens a native modal outside the page tree, labels it and puts keyboard focus on the close control', async () => {
  await render({ title: 'Szczegóły meczu' });
  expect(showModal).toHaveBeenCalledTimes(1);
  expect(dialog().parentElement).toBe(document.body);
  expect(host.querySelector('dialog')).toBeNull();
  expect(document.getElementById(dialog().getAttribute('aria-labelledby')).textContent).toBe('Szczegóły meczu');
  expect(dialog().getAttribute('aria-modal')).toBe('true');
  expect(document.activeElement.getAttribute('aria-label')).toBe('Zamknij szczegóły meczu');
  expect(document.documentElement.style.overflow).toBe('hidden');
  expect(document.body.style.overflow).toBe('hidden');
});

test('close and Escape request dismissal without using browser navigation', async () => {
  const onClose = jest.fn();
  await render({ onClose });
  await act(async () => Simulate.click(dialog().querySelector('button')));
  expect(onClose).toHaveBeenCalledTimes(1);
  const event = new Event('cancel', { cancelable: true, bubbles: false });
  await act(async () => dialog().dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(2);
});

test('only a press and release outside the modal dismisses it; contents and dragging out stay open', async () => {
  const onClose = jest.fn();
  await render({ onClose });
  jest.spyOn(dialog(), 'getBoundingClientRect').mockReturnValue({ left: 20, right: 300, top: 20, bottom: 400 });
  await act(async () => {
    Simulate.pointerDown(dialog(), { clientX: 30, clientY: 30 });
    Simulate.click(dialog(), { clientX: 30, clientY: 30 });
    Simulate.pointerDown(dialog(), { clientX: 30, clientY: 30 });
    Simulate.click(dialog(), { clientX: 2, clientY: 2 });
  });
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => {
    Simulate.pointerDown(dialog(), { clientX: 2, clientY: 2 });
    Simulate.click(dialog(), { clientX: 2, clientY: 2 });
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('closing restores previous scroll styles and focus without scrolling the profile', async () => {
  document.documentElement.style.setProperty('overflow', 'clip', 'important');
  document.body.style.setProperty('overflow', 'auto');
  const focus = jest.spyOn(trigger, 'focus');
  await render();
  await act(async () => root.render(null));
  expect(close).toHaveBeenCalledTimes(1);
  expect(document.documentElement.style.overflow).toBe('clip');
  expect(document.documentElement.style.getPropertyPriority('overflow')).toBe('important');
  expect(document.body.style.overflow).toBe('auto');
  expect(document.activeElement).toBe(trigger);
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
});

test('updating match content leaves the open modal and focus intact, and removed triggers are not refocused', async () => {
  await render({ darkMode: true });
  expect(dialog().classList.contains('is-dark')).toBe(true);
  await render({ title: 'Mecz LIVE', darkMode: true });
  expect(showModal).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(dialog().querySelector('button'));
  const focus = jest.spyOn(trigger, 'focus');
  trigger.remove();
  await act(async () => root.render(null));
  expect(focus).not.toHaveBeenCalled();
});

test('a different dialog can supply its own heading, close label and sizing class', async () => {
  await render({ title: 'Konto MLPN', className: 'mlpn-member-dialog', closeLabel: 'Zamknij okno konta' });
  expect(dialog().classList.contains('mlpn-member-dialog')).toBe(true);
  expect(document.getElementById(dialog().getAttribute('aria-labelledby')).textContent).toBe('Konto MLPN');
  expect(document.activeElement.getAttribute('aria-label')).toBe('Zamknij okno konta');
});
