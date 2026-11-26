import { publicSupabase } from '../lib/supabase';

const PAGE_SIZE = 500;
async function readPages(table, columns, matchIds) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await publicSupabase.from(table).select(columns)
      .in('match_id', matchIds).order('id').range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Nie udało się odczytać protokołów meczów.');
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

// Uses the existing anonymous read client; gameplay never writes to the league database.
export async function fetchGamesMatchReports(matchIds = []) {
  const ids = [...new Set(matchIds.filter(Boolean))];
  if (!ids.length) return { events: [], lineups: [] };
  const events = [], lineups = [];
  for (let offset = 0; offset < ids.length; offset += 60) {
    const chunk = ids.slice(offset, offset + 60);
    const [eventRows, lineupRows] = await Promise.all([
      readPages('match_events', 'id,match_id,event_type,team_id,player_id,assist_player_id,is_own_goal,players!match_events_player_id_fkey(display_name),assist:players!match_events_assist_player_id_fkey(display_name)', chunk),
      readPages('match_lineups', 'id,match_id,team_id,player_id,players(display_name)', chunk),
    ]);
    events.push(...eventRows);
    lineups.push(...lineupRows);
  }
  return { events, lineups };
}
