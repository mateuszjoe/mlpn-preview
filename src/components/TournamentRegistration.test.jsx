import React from 'react';
import { createRoot } from 'react-dom/client';
import { act, Simulate } from 'react-dom/test-utils';
import TournamentRegistration from './TournamentRegistration';
import { createContactSubmissionId, submitContactMessage } from '../services/contactService';

jest.mock('../lib/supabase', () => ({ publicSupabase: {}, supabase: {} }));
jest.mock('../services/contactService', () => ({ ...jest.requireActual('../services/contactService'), createContactSubmissionId: jest.fn(), submitContactMessage: jest.fn() }));

const tournament = { slug: 'halinow-2026', name: 'Turniej halowy MLPN', date: '2026-12-20', teams: [] };
const FIRST_ID = '03f70555-1437-4464-a0ab-b0766e977619';
const SECOND_ID = '03f70555-1437-4464-a0ab-b0766e977620';
let host, root;

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  createContactSubmissionId.mockReturnValueOnce(FIRST_ID).mockReturnValue(SECOND_ID);
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

async function render(value = tournament, props = {}) {
  await act(async () => root.render(<TournamentRegistration tournament={value} {...props} />));
}
async function toggleForm() { await act(async () => Simulate.click(host.querySelector('button[aria-controls]'))); }
async function change(name, value) {
  await act(async () => Simulate.change(host.querySelector(`[name="${name}"]`), { target: { name, value } }));
}
async function fill() {
  for (const [name, value] of Object.entries({ teamName: 'Testowa Drużyna', name: 'Jan Kowalski', email: 'Jan@example.org', phone: '+48 123 456 789', message: 'Czy można zgłosić 12 zawodników?' })) await change(name, value);
}
async function submit() { await act(async () => Simulate.submit(host.querySelector('form'))); }

test('offers all four verified contact channels and never invents registered teams or capacity', async () => {
  await render();
  expect(host.querySelector('button[aria-controls]').textContent).toContain('Formularz zgłoszeniowy');
  expect(host.querySelector('a[href="tel:517611687"]')).not.toBeNull();
  expect(host.querySelector('a[href^="mailto:kontakt@mlpn.pl"]')).not.toBeNull();
  expect(host.querySelector('a[href^="https://www.facebook.com/MLPN-"]').textContent).toContain('Napisz na Facebooku');
  expect(host.querySelector('.tr-team-count').textContent).toBe('0');
  expect(host.querySelectorAll('.tr-team-list li')).toHaveLength(0);
  expect(host.querySelector('[role="status"]')).toBeNull();
  expect(submitContactMessage).not.toHaveBeenCalled();
});

test('shows genuine registration count, capacity and native team links with in-app normal clicks', async () => {
  const onOpenTeam = jest.fn();
  const teamHref = id => `/preview/halinow-2026/druzyna/${encodeURIComponent(id)}`;
  await render({ ...tournament, participantCount: 30, registration: { maxTeams: 16 }, teams: [{ id: 't1', name: 'Drużyna A' }, { id: 't2', name: 'Drużyna B' }] }, { teamHref, onOpenTeam });
  expect(host.querySelectorAll('.tr-team-list li')).toHaveLength(2);
  expect(host.querySelector('.tr-team-count').getAttribute('aria-label')).toBe('Zgłoszone drużyny: 2 z 16');
  const link = host.querySelector('a.tr-team-name');
  expect(link.getAttribute('href')).toBe(teamHref('t1'));
  const preventDefault = jest.fn();
  await act(async () => Simulate.click(link, { button: 0, preventDefault }));
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(onOpenTeam).toHaveBeenCalledWith('t1');
  onOpenTeam.mockClear();
  const nativeDefault = jest.fn();
  await act(async () => Simulate.click(link, { button: 0, ctrlKey: true, preventDefault: nativeDefault }));
  expect(nativeDefault).not.toHaveBeenCalled();
  expect(onOpenTeam).not.toHaveBeenCalled();
});

test('closed registration keeps the team list and contact information but removes submission form', async () => {
  await render({ ...tournament, registration: { open: false }, teams: [{ id: 't1', name: 'Drużyna A' }] });
  expect(host.textContent).toContain('Zapisy zamknięte');
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('button[aria-controls]')).toBeNull();
  expect(host.querySelectorAll('.tr-team-list li')).toHaveLength(1);
  expect(host.querySelector('a[href^="tel:"]')).not.toBeNull();
});

test('validates required and optional fields, honeypot and focuses the first invalid field without sending', async () => {
  await render(); await toggleForm(); await submit();
  expect(submitContactMessage).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(host.querySelector('[name="teamName"]'));
  expect(host.querySelector('[name="email"]').getAttribute('aria-invalid')).toBe('true');
  await fill(); await change('phone', 'nie numer'); await submit();
  expect(host.querySelector('[name="phone"]').getAttribute('aria-invalid')).toBe('true');
  await change('phone', ''); await change('website', 'spam'); await submit();
  expect(submitContactMessage).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało się przyjąć wiadomości');
});

test('sends tournament and team context to the inbox once and requires organizer confirmation without publishing a team', async () => {
  let resolve;
  submitContactMessage.mockReturnValue(new Promise(done => { resolve = done; }));
  await render(); await toggleForm(); await fill(); await submit(); await submit();
  expect(submitContactMessage).toHaveBeenCalledTimes(1);
  expect(host.querySelector('fieldset').disabled).toBe(true);
  const [fields, id] = submitContactMessage.mock.calls[0];
  expect(id).toBe(FIRST_ID);
  expect(fields).toMatchObject({ name: 'Jan Kowalski', email: 'jan@example.org', subject: 'Zgłoszenie drużyny: Turniej halowy MLPN' });
  expect(fields.message).toContain('Turniej: Turniej halowy MLPN');
  expect(fields.message).toContain('halinow-2026');
  expect(fields.message).toContain('Drużyna: Testowa Drużyna');
  expect(fields.message).toContain('+48 123 456 789');
  expect(fields.message).toContain('Czy można zgłosić 12 zawodników?');
  await act(async () => resolve(FIRST_ID));
  expect(host.querySelector('[role="status"]').textContent).toContain('aby potwierdzić udział drużyny');
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('.tr-team-count').textContent).toBe('0');
  expect(tournament.teams).toEqual([]);
});

test('preserves the draft and retry id through a failed request and collapsing the form', async () => {
  submitContactMessage.mockRejectedValueOnce(new Error('network')).mockResolvedValue(FIRST_ID);
  await render(); await toggleForm(); await fill(); await submit();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Nie udało się potwierdzić');
  await toggleForm(); await toggleForm();
  expect(host.querySelector('[name="teamName"]').value).toBe('Testowa Drużyna');
  expect(host.querySelector('[name="message"]').value).toContain('12 zawodników');
  await change('email', 'JAN@EXAMPLE.ORG'); await submit();
  expect(submitContactMessage.mock.calls.map(call => call[1])).toEqual([FIRST_ID, FIRST_ID]);
  expect(createContactSubmissionId).toHaveBeenCalledTimes(1);
});

test('changed registration content gets a new retry id; optional phone and note can be empty', async () => {
  submitContactMessage.mockRejectedValue(new Error('network'));
  await render(); await toggleForm(); await fill(); await submit();
  await change('teamName', 'Inna Drużyna'); await change('message', ''); await change('phone', ''); await submit();
  expect(submitContactMessage.mock.calls.map(call => call[1])).toEqual([FIRST_ID, SECOND_ID]);
  expect(submitContactMessage.mock.calls[1][0].message).toContain('Drużyna: Inna Drużyna');
  expect(submitContactMessage.mock.calls[1][0].message).not.toContain('Telefon kontaktowy');
});

test('switching the tournament resets the form, and unsafe Facebook URLs are not rendered', async () => {
  await render(); await toggleForm(); await fill();
  await render({ ...tournament, slug: 'other', name: 'Drugi turniej', registration: { facebookUrl: 'javascript:alert(1)' } });
  expect(host.querySelector('[name="teamName"]').value).toBe('');
  expect(host.querySelector('a[href^="javascript:"]')).toBeNull();
});

test.each([
  'https://facebook.com/mlpn',
  'https://www.facebook.com/mlpn',
  'https://m.facebook.com/mlpn',
  'https://m.me/mlpn',
  'https://messenger.com/t/mlpn',
  'https://www.messenger.com/t/mlpn',
])('shows the same permitted Facebook or Messenger address as the organizer settings: %s', async facebookUrl => {
  await render({ ...tournament, registration: { facebookUrl } });
  const link = host.querySelector('a[target="_blank"]');
  expect(link).not.toBeNull();
  expect(link.getAttribute('href')).toBe(facebookUrl);
  expect(link.getAttribute('rel')).toContain('noopener');
});

test.each([
  'http://facebook.com/mlpn',
  'javascript:alert(1)',
  'https://facebook.com.example.org/mlpn',
  'https://notfacebook.com/mlpn',
  'https://m.me.example.org/mlpn',
  'https://user:password@facebook.com/mlpn',
  'https://facebook.com@example.org/mlpn',
  'not a url',
])('does not render a disallowed registration channel address: %s', async facebookUrl => {
  await render({ ...tournament, registration: { facebookUrl } });
  expect(host.querySelector('a[target="_blank"]')).toBeNull();
});
