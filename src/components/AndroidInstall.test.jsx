import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import AndroidInstallPrompt, { AndroidDownload, isAndroidBrowser } from './AndroidInstall';

const key = 'mlpn-preview:android-install';
const fortnight = 14 * 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 11, 14);
const dialog = () => document.querySelector('.mlpn-install-dialog[open]');
const click = element => act(async () => Simulate.click(element));
let host, root, clock, oldShow, oldClose, oldUrl;

async function visit(time = start) {
  if (root) await act(async () => root.unmount());
  clock.mockReturnValue(time);
  root = createRoot(host);
  await act(async () => root.render(<React.StrictMode>
    <AndroidInstallPrompt />
    <AndroidDownload />
  </React.StrictMode>));
}

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  clock = jest.spyOn(Date, 'now');
  oldUrl = process.env.PUBLIC_URL;
  process.env.PUBLIC_URL = '/mlpn-preview';
  oldShow = HTMLDialogElement.prototype.showModal;
  oldClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = null;
  host.remove();
  HTMLDialogElement.prototype.showModal = oldShow;
  HTMLDialogElement.prototype.close = oldClose;
  if (oldUrl === undefined) delete process.env.PUBLIC_URL;
  else process.env.PUBLIC_URL = oldUrl;
  jest.restoreAllMocks();
  localStorage.removeItem(key);
});

test('recognizes Android via platform or user agent and excludes iOS and desktop', () => {
  expect(isAndroidBrowser({ userAgentData: { platform: 'Android' } })).toBe(true);
  expect(isAndroidBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(true);
  expect(isAndroidBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3)' })).toBe(false);
  expect(isAndroidBrowser({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe(false);
});

test.each(['reload', 'later', 'close'])('%s keeps the original 14-day deadline', async method => {
  await visit();
  expect(dialog()).not.toBeNull();
  if (method === 'later') await click(dialog().querySelector('.mlpn-install-choices button'));
  if (method === 'close') await click(dialog().querySelector('.mlpn-match-dialog-close'));
  if (method !== 'reload') expect(dialog()).toBeNull();
  expect(localStorage.getItem(key)).toBe(String(start + fortnight));
  await visit(start + 1);
  expect(dialog()).toBeNull();
  await visit(start + fortnight - 1);
  expect(dialog()).toBeNull();
  await visit(start + fortnight);
  expect(dialog()).not.toBeNull();
});

test.each(['never', 'download', 'info'])('%s stops automatic prompts but keeps the Info link', async method => {
  await visit();
  const link = dialog().querySelector('a[download]');
  expect(link.getAttribute('href')).toBe('/mlpn-preview/downloads/' + link.download);
  expect(link.download).toMatch(/\.apk$/);
  await click(method === 'info' ? host.querySelector('a[download]') :
    method === 'download' ? link : dialog().querySelector('.mlpn-install-choices button:last-child'));
  if (method !== 'info') expect(dialog()).toBeNull();
  expect(localStorage.getItem(key)).toBe('never');
  await visit(start + 20 * fortnight);
  expect(dialog()).toBeNull();
  expect(host.querySelector('a[download]').href).toBe(link.href);
});

test.each(['getItem', 'setItem'])('blocked %s only leaves the manual download available', async method => {
  jest.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('Storage disabled'); });
  await visit();
  expect(dialog()).toBeNull();
  expect(host.querySelector('a[download]')).not.toBeNull();
});
