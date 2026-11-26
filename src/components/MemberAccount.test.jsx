import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import MemberAccount from './MemberAccount';
import { useMember } from '../contexts/MemberContext';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';
import { prepareMemberAvatar } from '../lib/memberAvatar';

jest.mock('../contexts/MemberContext', () => ({ useMember: jest.fn() }));
jest.mock('../services/activeSeasonDirectory', () => ({ fetchActiveSeasonDirectory: jest.fn() }));
jest.mock('../lib/memberAvatar', () => ({ prepareMemberAvatar: jest.fn() }));
jest.mock('./MatchDetailsDialog', () => ({ __esModule: true, default: ({ children, onClose }) => <div role="dialog"><button onClick={onClose}>Zamknij</button>{children}</div> }));

const directory = { season: 2026, teams: [{ id: 'a', name: 'Al Mar Wołomin', league: '1st' }, { id: 'b', name: 'Rebelianci', league: '1st' }] };
let member, root, host, props;
let createObjectURL, revokeObjectURL;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  member = { user: { id: 'user-a', email: 'gracz@example.test' }, profile: { displayName: 'Jan Kowalski', teamId: 'a', avatarSource: 'google', avatarUrl: 'https://example.test/google.png',
    providerAvatars: [{ provider: 'google', label: 'Google', url: 'https://example.test/google.png' }] },
    providers: { google: true, facebook: true }, saveProfile: jest.fn().mockResolvedValue(true), clearAuthError: jest.fn(), signOut: jest.fn(), signIn: jest.fn() };
  useMember.mockImplementation(() => member);
  fetchActiveSeasonDirectory.mockResolvedValue(directory);
  createObjectURL = URL.createObjectURL; revokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
  URL.revokeObjectURL = jest.fn();
  props = { open: true, activeSeason: 2026, onOpen: jest.fn(), onClose: jest.fn() };
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); jest.clearAllMocks();
  URL.createObjectURL = createObjectURL; URL.revokeObjectURL = revokeObjectURL;
});
const render = async extra => act(async () => root.render(<MemberAccount {...props} {...extra} />));
const nameInput = () => host.querySelector('.mlpn-member-profile-field input');
const submit = () => host.querySelector('button[type="submit"]');
const click = element => act(async () => Simulate.click(element));
const change = (element, value) => act(async () => Simulate.change(element, { target: { value } }));
const upload = file => act(async () => Simulate.change(host.querySelector('input[type="file"]'), { target: { files: [file], value: '' } }));
const save = () => act(async () => Simulate.submit(host.querySelector('form')));

test('the account fetches current-season teams only while open and signed in', async () => {
  await render({ open: false });
  expect(fetchActiveSeasonDirectory).not.toHaveBeenCalled();
  expect(host.querySelector('.mlpn-member-account-trigger img').src).toBe('https://example.test/google.png');
  await render();
  expect(fetchActiveSeasonDirectory).toHaveBeenCalledWith(2026);
  expect(host.querySelector('select').value).toBe('a');
  expect(host.textContent).toContain('Al Mar Wołomin · I Liga');
  expect(host.textContent).not.toContain('wybierzesz na pasku');
  expect(host.querySelector('input[value="facebook"]')).toBeNull();
  member = { ...member, user: null };
  await render();
  expect(host.querySelector('form')).toBeNull();
  expect(fetchActiveSeasonDirectory).toHaveBeenCalledTimes(1);
});

test('drafts survive an auth refresh and reset when the account is reopened', async () => {
  await render();
  await change(nameInput(), 'Nowa nazwa');
  await change(host.querySelector('select'), 'b');
  member = { ...member, profile: { ...member.profile, displayName: 'Nazwa z odświeżenia' } };
  await render();
  expect(nameInput().value).toBe('Nowa nazwa');
  expect(host.querySelector('select').value).toBe('b');
  await render({ open: false });
  await render();
  expect(nameInput().value).toBe('Nazwa z odświeżenia');
  expect(host.querySelector('select').value).toBe('a');
});

test('saving submits the name, chosen team and avatar source, with a visible success status', async () => {
  await render();
  await change(nameInput(), '  Nowy gracz  ');
  await change(host.querySelector('select'), 'b');
  await act(async () => Simulate.change(host.querySelector('input[value="initials"]')));
  await save();
  expect(member.saveProfile).toHaveBeenCalledWith({ displayName: 'Nowy gracz', teamId: 'b', avatarSource: 'initials', avatarImage: null });
  expect(host.textContent).toContain('Zapisano zmiany.');
  await change(host.querySelector('select'), '');
  expect(host.textContent).not.toContain('Zapisano zmiany.');
  await save();
  expect(member.saveProfile).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: null }));
  await change(nameInput(), ' ');
  expect(submit().disabled).toBe(true);
  await save();
  expect(member.saveProfile).toHaveBeenCalledTimes(2);
});

test('a directory failure preserves the favourite team and prevents saving until retry succeeds', async () => {
  fetchActiveSeasonDirectory.mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.querySelector('select').value).toBe('a');
  expect(submit().disabled).toBe(true);
  expect(host.textContent).toContain('Nie udało się pobrać drużyn.');
  await save();
  expect(member.saveProfile).not.toHaveBeenCalled();
  await click([...host.querySelectorAll('button')].find(button => button.textContent === 'Spróbuj ponownie'));
  expect(submit().disabled).toBe(false);
  expect(host.querySelector('select').value).toBe('a');
});

test('a failed image leaves the old choice intact, valid uploads are previewed and object URLs are released', async () => {
  const first = { blob: new Blob(['first'], { type: 'image/webp' }), extension: 'webp' };
  const second = { blob: new Blob(['second'], { type: 'image/webp' }), extension: 'webp' };
  const file = new File(['photo'], 'photo.png', { type: 'image/png' });
  prepareMemberAvatar.mockRejectedValueOnce(new Error('Wybierz plik JPG, PNG lub WebP.')).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  await render();
  await upload(file);
  expect(host.textContent).toContain('Wybierz plik JPG, PNG lub WebP.');
  expect(host.querySelector('input[value="google"]').checked).toBe(true);
  expect(host.querySelector('.mlpn-member-avatar--large img').src).toBe('https://example.test/google.png');
  await upload(file);
  expect(host.querySelector('.mlpn-member-avatar--large img').getAttribute('src')).toBe('blob:first');
  expect(host.querySelector('input[value="upload"]').checked).toBe(true);
  await upload(file);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:first');
  await save();
  expect(member.saveProfile).toHaveBeenCalledWith(expect.objectContaining({ avatarSource: 'upload', avatarImage: second }));
  await save();
  expect(member.saveProfile).toHaveBeenLastCalledWith(expect.objectContaining({ avatarImage: null }));
  await render({ open: false });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:second');
});

test('closing while an image is being prepared discards its result without leaking a preview', async () => {
  let finish;
  prepareMemberAvatar.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await render();
  await upload(new File(['photo'], 'photo.png', { type: 'image/png' }));
  expect(submit().disabled).toBe(true);
  await render({ open: false });
  await act(async () => finish({ blob: new Blob(['image']), extension: 'webp' }));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
