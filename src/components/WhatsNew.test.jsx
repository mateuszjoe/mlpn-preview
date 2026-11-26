import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import WhatsNewDialog, { WhatsNewPage, useWhatsNewAnnouncement, WHATS_NEW_STORAGE_KEY, WHATS_NEW_VERSION } from './WhatsNew';

let host, root, originalShowModal, originalClose;
const dialog = () => document.querySelector('.mlpn-whats-new-dialog');

function Announcement({ enabled = true, autoEnabled = true, version = WHATS_NEW_VERSION, darkMode = false }) {
  const announcement = useWhatsNewAnnouncement({ enabled, autoEnabled, version });
  return <>
    <WhatsNewPage darkMode={darkMode} onShow={announcement.show} />
    {announcement.open && <WhatsNewDialog darkMode={darkMode} onClose={announcement.close} />}
  </>;
}

const render = async props => act(async () => root.render(<Announcement {...props} />));
const click = async element => act(async () => Simulate.click(element));
const close = async () => click(dialog().querySelector('.mlpn-whats-new-confirm'));
const remount = async props => {
  await act(async () => root.unmount());
  root = createRoot(host);
  await render(props);
};

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear();
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  originalShowModal = HTMLDialogElement.prototype.showModal;
  originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.querySelectorAll('[data-test-existing-modal]').forEach(element => element.remove());
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
  jest.restoreAllMocks();
  localStorage.clear(); sessionStorage.clear();
  document.documentElement.style.removeProperty('overflow'); document.body.style.removeProperty('overflow');
});

test('waits for an eligible public view and closes again when that view becomes unavailable', async () => {
  await render({ enabled: false });
  expect(dialog()).toBeNull();
  await click(host.querySelector('.mlpn-whats-new-reopen'));
  expect(dialog()).toBeNull();
  await render({ enabled: true });
  expect(dialog()).not.toBeNull();
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBeNull();
  await render({ enabled: false });
  expect(dialog()).toBeNull();
  expect(document.body.style.overflow).toBe('');
});

test('acknowledgement is persisted and stays dismissed across navigation and a fresh mount', async () => {
  await render();
  await close();
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(WHATS_NEW_VERSION);
  expect(dialog()).toBeNull();
  await render({ enabled: false });
  await render({ enabled: true });
  expect(dialog()).toBeNull();
  sessionStorage.clear();
  await remount();
  expect(dialog()).toBeNull();
});

test('a later release appears even after the preceding release was acknowledged', async () => {
  localStorage.setItem(WHATS_NEW_STORAGE_KEY, 'previous-release');
  await render();
  expect(dialog()).not.toBeNull();
  await close();
  await render({ version: 'next-release' });
  expect(dialog()).not.toBeNull();
  await close();
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe('next-release');
});

test('Info can reopen acknowledged news without automatically interrupting the page', async () => {
  localStorage.setItem(WHATS_NEW_STORAGE_KEY, WHATS_NEW_VERSION);
  await render({ autoEnabled: false });
  expect(dialog()).toBeNull();
  const trigger = host.querySelector('.mlpn-whats-new-reopen');
  trigger.focus();
  await click(trigger);
  expect(dialog()).not.toBeNull();
  await click(dialog().querySelector('[aria-label="Zamknij nowości"]'));
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(WHATS_NEW_VERSION);
});

test('Escape dismisses and remembers the announcement just like the confirmation button', async () => {
  await render();
  const event = new Event('cancel', { cancelable: true });
  await act(async () => dialog().dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
  expect(dialog()).toBeNull();
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(WHATS_NEW_VERSION);
});

test('session storage prevents repeated announcements when persistent storage is blocked', async () => {
  const originalGet = Storage.prototype.getItem;
  const originalSet = Storage.prototype.setItem;
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
    if (this === localStorage) throw new Error('Storage blocked');
    return originalGet.call(this, key);
  });
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    if (this === localStorage) throw new Error('Storage blocked');
    return originalSet.call(this, key, value);
  });
  await render();
  await close();
  expect(sessionStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(WHATS_NEW_VERSION);
  await remount();
  expect(dialog()).toBeNull();
});

test('closing still works without either storage and does not reopen during in-page navigation', async () => {
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage blocked'); });
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
  await render();
  expect(dialog()).not.toBeNull();
  await close();
  await render({ enabled: false });
  await render({ enabled: true });
  expect(dialog()).toBeNull();
  await click(host.querySelector('.mlpn-whats-new-reopen'));
  expect(dialog()).not.toBeNull();
});

test.each(['native', 'custom'])('does not cover an existing %s modal', async type => {
  const existing = document.createElement(type === 'native' ? 'dialog' : 'div');
  existing.dataset.testExistingModal = '';
  existing.setAttribute(type === 'native' ? 'open' : 'aria-modal', type === 'native' ? '' : 'true');
  document.body.appendChild(existing);
  await render();
  expect(dialog()).toBeNull();
  expect(localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBeNull();
});

test('acknowledgement in another tab closes this announcement but unrelated storage changes do not', async () => {
  await render();
  for (const event of [
    new StorageEvent('storage', { key: 'another-key', newValue: WHATS_NEW_VERSION }),
    new StorageEvent('storage', { key: WHATS_NEW_STORAGE_KEY, newValue: 'another-version' }),
  ]) await act(async () => window.dispatchEvent(event));
  expect(dialog()).not.toBeNull();
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: WHATS_NEW_STORAGE_KEY, newValue: WHATS_NEW_VERSION })));
  expect(dialog()).toBeNull();
  await render({ enabled: false });
  await render({ enabled: true });
  expect(dialog()).toBeNull();
});

test('the dark announcement includes games, the league book and the other new features', async () => {
  await render({ darkMode: true });
  expect(dialog().classList.contains('is-dark')).toBe(true);
  expect(document.getElementById(dialog().getAttribute('aria-labelledby')).textContent).toBe('Nowości w MLPN');
  expect(dialog().querySelectorAll('.mlpn-whats-new-list > li')).toHaveLength(7);
  for (const feature of ['Typer', 'Quiz MLPN', 'Fantasy liga', 'Księga MLPN']) {
    expect(dialog().textContent).toContain(feature);
  }
  expect(dialog().textContent).toContain('Harmonogram według dat');
  expect(document.activeElement.getAttribute('aria-label')).toBe('Zamknij nowości');
});
