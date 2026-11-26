import { createClient } from '@supabase/supabase-js';
import { getAppBasePath, withAppBasePath } from './appPaths';

export const MEMBER_AUTH_STORAGE_KEY = 'mlpn-preview:member-auth';
export const MEMBER_AVATAR_BUCKET = 'mlpn-preview-avatars';
const RETURN_KEY = 'mlpn-preview:member-return';

export function getMemberConfig(env = process.env) {
  try {
    const url = new URL(env.REACT_APP_MEMBER_SUPABASE_URL);
    const key = env.REACT_APP_MEMBER_SUPABASE_PUBLISHABLE_KEY;
    if (!key || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/'
      || url.search || url.hash) return null;
    if (!key.startsWith('sb_publishable_')) return null;
    return { url: url.origin, key };
  } catch { return null; }
}

// Existing MLPN identities can be reused through an explicitly configured Auth API.
// The preview session stays separate; league reads still use the anonymous client.
export function createMemberFetch(origin, fetcher = (...args) => fetch(...args)) {
  return async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    const avatarBase = `/storage/v1/object/${MEMBER_AVATAR_BUCKET}`;
    const publicAvatarBase = `/storage/v1/object/public/${MEMBER_AVATAR_BUCKET}/`;
    const avatarPath = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/avatar-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|jpg)$/i;
    const avatarRequest = (url.pathname.startsWith(`${avatarBase}/`) && method === 'POST' && avatarPath.test(url.pathname.slice(avatarBase.length + 1)))
      || (url.pathname === avatarBase && method === 'DELETE')
      || (url.pathname.startsWith(publicAvatarBase) && ['GET', 'HEAD'].includes(method) && avatarPath.test(url.pathname.slice(publicAvatarBase.length)));
    if (url.origin !== origin || url.username || url.password || (!url.pathname.startsWith('/auth/v1/') && !avatarRequest)) {
      throw new Error('Niedozwolony adres logowania.');
    }
    const controller = new AbortController();
    const signal = init.signal || input?.signal;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(abort, 15000);
    try { return await fetcher(input, { ...init, signal: controller.signal, credentials: 'omit', redirect: 'error' }); }
    finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  };
}

export const memberConfig = getMemberConfig();
export const memberClient = memberConfig ? createClient(memberConfig.url, memberConfig.key, {
  auth: {
    storageKey: MEMBER_AUTH_STORAGE_KEY,
    flowType: 'pkce',
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
  },
  global: { fetch: createMemberFetch(memberConfig.url) },
}) : null;

export function safeMemberReturn(value, origin = window.location.origin) {
  const fallback = withAppBasePath('/');
  try {
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
    const url = new URL(value, origin);
    const base = getAppBasePath();
    if (url.origin !== origin || (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`))
      || url.pathname === withAppBasePath('/auth/callback')) return fallback;
    ['code', 'error', 'error_code', 'error_description'].forEach(key => url.searchParams.delete(key));
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return fallback; }
}

export function storeMemberReturn() {
  try {
    sessionStorage.setItem(RETURN_KEY, safeMemberReturn(`${window.location.pathname}${window.location.search}${window.location.hash}`));
  } catch { /* The callback can return to the preview home when storage is unavailable. */ }
}

export function finishMemberCallback() {
  let target = withAppBasePath('/');
  try { target = safeMemberReturn(sessionStorage.getItem(RETURN_KEY)); sessionStorage.removeItem(RETURN_KEY); } catch { /* Use home. */ }
  window.history.replaceState(window.history.state, '', target);
  window.dispatchEvent(new Event('popstate'));
}

const exchanges = new WeakMap();
export function initialMemberSession(client, search = window.location.search, hash = window.location.hash) {
  const params = new URLSearchParams(search);
  const fragment = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const providerError = params.get('error') || fragment.get('error') || params.get('error_code') || fragment.get('error_code');
  if (providerError) return Promise.reject(new Error(providerError));
  const code = params.get('code');
  if (!code) return client.auth.getSession();
  const existing = exchanges.get(client);
  if (existing?.code === code) return existing.promise;
  const promise = client.auth.exchangeCodeForSession(code);
  exchanges.set(client, { code, promise });
  return promise;
}

export async function fetchMemberProviders(config = memberConfig) {
  if (!config) return { google: false, facebook: false };
  const response = await createMemberFetch(config.url)(`${config.url}/auth/v1/settings`, {
    headers: { apikey: config.key },
  });
  if (!response.ok) throw new Error('Nie udało się sprawdzić logowania.');
  const data = await response.json();
  return { google: data.external?.google === true, facebook: data.external?.facebook === true };
}

export function memberAuthMessage(error) {
  const message = String(error?.code || error?.message || '').toLowerCase();
  if (message.includes('access_denied')) return 'Logowanie zostało anulowane. Możesz spróbować ponownie.';
  if (message.includes('pkce') || message.includes('code_verifier') || message.includes('flow_state')) {
    return 'Link logowania wygasł. Rozpocznij logowanie ponownie w tej samej przeglądarce.';
  }
  if (message.includes('provider') || message.includes('not enabled')) return 'Ta metoda logowania nie jest jeszcze dostępna.';
  return 'Nie udało się zalogować. Spróbuj ponownie.';
}
