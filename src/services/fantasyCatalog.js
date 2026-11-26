import { publicSupabase } from '../lib/supabase';
import { buildFantasyCatalog, FANTASY_HISTORY_YEARS } from '../lib/fantasyValuation';
import { resolvePreferredTeamLogo } from '../lib/teamLogos';

const PAGE_SIZE = 500;
async function readPages(factory) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await factory().order('id').range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Nie udało się odczytać katalogu fantasy.');
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

// Public read-only roster and season summaries; no account or private player fields.
export async function fetchFantasyCatalog(season) {
  const year = Number(season);
  if (!Number.isInteger(year) || year < 2003 || year > 2200) throw new Error('Nieprawidłowy sezon fantasy.');
  const historical = query => query.gte('seasons.year', year - FANTASY_HISTORY_YEARS).lt('seasons.year', year);
  const results = await Promise.allSettled([
    readPages(() => publicSupabase.from('team_players')
      .select('id,player_id,team_id,joined_date,left_date,seasons!inner(year),leagues(code),players(first_name,last_name,display_name,position),teams(name,logo_url)')
      .eq('seasons.year', year).is('left_date', null)),
    readPages(() => historical(publicSupabase.from('player_season_stats')
      .select('id,player_id,team_id,goals,assists,appearances,seasons!inner(year),leagues(code)'))),
    readPages(() => historical(publicSupabase.from('season_teams')
      .select('id,team_id,final_position,champion,seasons!inner(year),leagues(code)'))),
  ]);
  if (results[0].status === 'rejected') throw results[0].reason;
  const result = buildFantasyCatalog(year, { rosters: results[0].value,
    stats: results[1].status === 'fulfilled' ? results[1].value : [],
    teamSeasons: results[2].status === 'fulfilled' ? results[2].value : [],
    historyUnavailable: results.slice(1).some(item => item.status === 'rejected'),
  });
  return { ...result, players: result.players.map(player => ({ ...player, logo: resolvePreferredTeamLogo(player.teamName, player.logo) })) };
}
