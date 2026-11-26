import { createClient } from '@supabase/supabase-js';
import { createReadOnlyPreviewFetch, IS_REVIEW_PREVIEW } from './readOnlyPreview';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Brak zmiennych REACT_APP_SUPABASE_URL lub REACT_APP_SUPABASE_ANON_KEY.\n' +
    'Utwórz plik .env.local z tymi wartościami.'
  );
}

const previewFetch = IS_REVIEW_PREVIEW ? createReadOnlyPreviewFetch({ supabaseUrl, anonKey: supabaseAnonKey }) : undefined;

// Public reads in the review site always use the anonymous key and never reuse
// an authenticated session from another site on the same GitHub Pages origin.
export const publicSupabase = createClient(
  supabaseUrl || '',
  supabaseAnonKey || '',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: IS_REVIEW_PREVIEW ? 'mlpn-review-public' : 'mlpn-public',
    },
    ...(previewFetch ? { global: { fetch: previewFetch } } : {}),
  }
);

// In review mode every consumer gets the same guarded anonymous client.
export const supabase = IS_REVIEW_PREVIEW ? publicSupabase : createClient(
  supabaseUrl || '',
  supabaseAnonKey || '',
  {
    auth: {
      detectSessionInUrl: false,
      flowType: 'pkce',
      storageKey: 'mlpn-auth',
    },
  }
);
