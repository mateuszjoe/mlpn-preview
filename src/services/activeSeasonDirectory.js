import { publicSupabase } from '../lib/supabase';
import { buildActiveSeasonDirectory } from '../lib/activeSeasonSearch';
import { resolvePreferredTeamLogo } from '../lib/teamLogos';

const PAGE_SIZE = 500;
const CACHE_MS = 5 * 60 * 1000;
const directoryCache = new Map();

async function readPages(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await query().order('id').range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Nie udało się pobrać listy zawodników i drużyn.');
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

async function loadDirectory(year) {
  const [teams, rosters] = await Promise.all([
    readPages(() => publicSupabase.from('season_teams')
      .select('id,team_id,left_round,seasons!inner(year),leagues(code),teams!inner(id,name,abbreviation,logo_url)')
      .eq('seasons.year', year).is('left_round', null)),
    readPages(() => publicSupabase.from('team_players')
      .select('id,player_id,team_id,left_date,seasons!inner(year),players!inner(first_name,last_name,display_name)')
      .eq('seasons.year', year).is('left_date', null)),
  ]);
  const directory = buildActiveSeasonDirectory(year, teams, rosters);
  return { ...directory, teams: directory.teams.map(team => ({ ...team,
    logoUrl: resolvePreferredTeamLogo(team.name, team.logoUrl) })) };
}

// The caller must supply the actual current season, not the season being browsed.
// Search and the favourite-team picker share this small public directory.
export function fetchActiveSeasonDirectory(season) {
  const year = Number(season);
  if (!Number.isInteger(year) || year < 2003 || year > 2200) {
    return Promise.reject(new Error('Nieprawidłowy aktualny sezon.'));
  }
  const cached = directoryCache.get(year);
  if (cached && Date.now() - cached.loadedAt < CACHE_MS) return cached.promise;
  const entry = { loadedAt: Date.now(), promise: null };
  entry.promise = loadDirectory(year).catch(error => {
    if (directoryCache.get(year) === entry) directoryCache.delete(year);
    throw error;
  });
  directoryCache.set(year, entry);
  return entry.promise;
}
