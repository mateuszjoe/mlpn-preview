import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { AuthProvider, useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';

jest.mock('../lib/readOnlyPreview', () => ({ IS_REVIEW_PREVIEW: true, PREVIEW_READ_ONLY_MESSAGE: 'Wersja do oceny.' }));
jest.mock('../lib/supabase', () => ({ supabase: { auth: {
  getSession: jest.fn(), exchangeCodeForSession: jest.fn(), onAuthStateChange: jest.fn(),
  signInWithPassword: jest.fn(), signInWithOAuth: jest.fn(), signOut: jest.fn(),
}, from: jest.fn() } }));

test('preview ignores old sessions and OAuth callbacks and never authenticates', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let current;
  function Consumer() { current = useAuth(); return <p>{current.hasAdminAccess ? 'admin' : 'guest'}</p>; }
  localStorage.setItem('mlpn-auth', 'existing-session-from-another-project');
  window.history.replaceState({}, '', '/mlpn-preview/?code=oauth-callback');
  try {
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    expect(current.user).toBeNull();
    expect(current.loading).toBe(false);
    expect(current.hasAdminAccess).toBe(false);
    expect(current.can('users.write')).toBe(false);
    await expect(current.signIn('person@example.com', 'password')).rejects.toThrow('Wersja do oceny.');
    await expect(current.signInWithProvider('google')).rejects.toThrow('Wersja do oceny.');
    await current.signOut();
    Object.values(supabase.auth).forEach(method => expect(method).not.toHaveBeenCalled());
    expect(supabase.from).not.toHaveBeenCalled();
    expect(localStorage.getItem('mlpn-auth')).toBe('existing-session-from-another-project');
    expect(window.location.pathname).toBe('/mlpn-preview/');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.removeItem('mlpn-auth');
    window.history.replaceState({}, '', '/');
  }
});
