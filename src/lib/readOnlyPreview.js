import { IS_SIMULATION, SIMULATION_DATE } from './reviewSimulation';
import { createSimulationFetch } from './simulationFetch';

export const IS_REVIEW_PREVIEW = process.env.REACT_APP_REVIEW_PREVIEW === 'true';
export const PREVIEW_READ_ONLY_MESSAGE = 'To wersja do oceny. Logowanie i wysyłanie danych są wyłączone.';

const PUBLIC_TABLES = new Set([
  'seasons', 'season_teams', 'teams', 'players', 'team_players', 'player_season_stats',
  'match_events', 'match_lineups', 'v_matches', 'v_standings', 'v_team_roster',
  'v_top_scorers', 'v_top_assists', 'v_top_yellow_cards', 'v_top_red_cards',
  'news', 'polls', 'sponsors', 'gallery_albums', 'free_agents', 'typer_round_configs',
  'tournaments', 'tournament_teams', 'tournament_matches', 'tournament_group_standings',
  'tournament_documents', 'typer_world_cup_matches',
]);

// This preview has no authenticated database client. Even if a write screen is
// reached accidentally, its request is rejected here before any network call.
export function createReadOnlyPreviewFetch({ supabaseUrl, anonKey, fetchImpl = (...args) => globalThis.fetch(...args) }) {
  const origin = new URL(supabaseUrl).origin;
  const anonymousRead = async (input, init = {}) => {
    let url;
    try { url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url); }
    catch { url = null; }
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    const table = url?.pathname.match(/^\/rest\/v1\/([a-z_][a-z0-9_]*)$/)?.[1];
    if (!url || url.origin !== origin || url.username || url.password || !['GET', 'HEAD'].includes(method) || !PUBLIC_TABLES.has(table)) {
      return new Response(JSON.stringify({ code: 'PREVIEW_READ_ONLY', message: PREVIEW_READ_ONLY_MESSAGE }), {
        status: 403, headers: { 'Content-Type': 'application/json' },
      });
    }

    const headers = new Headers(init.headers || input?.headers || {});
    headers.set('apikey', anonKey);
    headers.set('Authorization', `Bearer ${anonKey}`);
    headers.set('Accept-Profile', 'public');
    headers.delete('Content-Profile');
    headers.delete('X-HTTP-Method-Override');
    // Use the validated URL and explicit GET/HEAD options rather than forwarding
    // an opaque Request that could retain a body, cookies or a redirect policy.
    return fetchImpl(url.toString(), {
      method, headers, signal: init.signal || input?.signal,
      credentials: 'omit', redirect: 'error',
    });
  };
  const simulatedRead = IS_SIMULATION ? createSimulationFetch({ origin, read: anonymousRead, date: SIMULATION_DATE }) : null;
  return async (input, init = {}) => {
    // Validate the original request before the simulation may perform extra reads.
    // Its internal requests go through this same anonymous allowlist.
    let url;
    try { url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url); } catch { return anonymousRead(input, init); }
    const method = String(init.method || input?.method || 'GET').toUpperCase();
    const table = url.pathname.match(/^\/rest\/v1\/([a-z_][a-z0-9_]*)$/)?.[1];
    if (!simulatedRead || url.origin !== origin || url.username || url.password || !['GET', 'HEAD'].includes(method) || !PUBLIC_TABLES.has(table)) return anonymousRead(input, init);
    return simulatedRead(url.toString(), { ...init, method, signal: init.signal || input?.signal, headers: init.headers || input?.headers });
  };
}
