import { publicSupabase } from '../lib/supabase';
import { buildPlayerAppearances } from '../lib/playerAppearances';

const PAGE_SIZE = 1000;
const MATCH_JOIN = `matches!inner(
  id, season_id, league_id, round, status, match_date, match_time, home_team_id, away_team_id, home_goals, away_goals,
  seasons!inner(year), leagues(name, code),
  home:teams!matches_home_team_id_fkey(name), away:teams!matches_away_team_id_fkey(name)
)`;

async function allRows(factory) {
  const rows = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await factory().order('id').range(start, start + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function fetchPlayerAppearances(playerId, seasonYear) {
  const filterSeason = query => query
    .eq('matches.seasons.year', Number(seasonYear))
    .in('matches.status', ['completed', 'walkover_home', 'walkover_away']);
  const [lineups, events] = await Promise.all([
    allRows(() => filterSeason(publicSupabase.from('match_lineups')
      .select(`id, match_id, team_id, ${MATCH_JOIN}`)
      .eq('player_id', playerId))),
    allRows(() => filterSeason(publicSupabase.from('match_events')
      .select(`id, match_id, team_id, player_id, assist_player_id, event_type, is_own_goal, ${MATCH_JOIN}`)
      .or(`player_id.eq.${playerId},assist_player_id.eq.${playerId}`))),
  ]);
  return buildPlayerAppearances(playerId, lineups, events);
}
