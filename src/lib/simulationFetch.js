import { createSimulationDataSource, simulatedPlayerStats, simulateMatch } from './simulationData';

const PLAYER_TABLES = new Set(['player_season_stats', 'v_team_roster', 'v_top_scorers', 'v_top_assists', 'v_top_yellow_cards', 'v_top_red_cards']);
const HANDLED = new Set(['seasons', 'season_teams', 'team_players', 'v_matches', 'v_standings', 'match_events', 'match_lineups', 'news', 'gallery_albums', ...PLAYER_TABLES]);
function andFilter(url, condition) {
  const previous = url.searchParams.get('and');
  url.searchParams.set('and', previous ? `(${previous.slice(1, -1)},${condition})` : `(${condition})`);
}
function addFields(url, fields) {
  const select = url.searchParams.get('select') || '*';
  if (select === '*') return;
  url.searchParams.set('select', `${select},${fields.join(',')}`);
}
function sortRows(rows, order) {
  if (!order) return rows;
  const columns = order.split(',').map(value => value.split('.'));
  return rows.sort((a, b) => {
    for (const [column, direction] of columns) {
      if (a[column] == null || b[column] == null) continue;
      const diff = typeof a[column] === 'number' ? a[column] - b[column] : String(a[column]).localeCompare(String(b[column]), 'pl');
      if (diff) return direction === 'desc' ? -diff : diff;
    }
    return 0;
  });
}

export function createSimulationFetch({ origin, read, date }) {
  const snapshot = createSimulationDataSource({ origin, date, read: url => read(url.toString(), { method: 'GET' }) });
  return async (input, options = {}) => {
    const original = new URL(input), table = original.pathname.split('/').pop();
    if (!HANDLED.has(table) || options.method === 'HEAD') return read(input, options);
    const url = new URL(original);
    let base;
    if (table === 'seasons') addFields(url, ['year']);
    else if (table === 'v_matches') addFields(url, ['id', 'season_year', 'match_date', 'status']);
    else if (table === 'news') url.searchParams.set('published_at', `lt.${date}T00:00:00+02:00`);
    else {
      base = await snapshot.base();
      if (table === 'v_standings') addFields(url, ['season_id', 'league_id', 'team_id']);
      if (PLAYER_TABLES.has(table)) addFields(url, ['player_id', 'season_id', 'league_id', 'team_id']);
      if (table === 'season_teams') {
        addFields(url, ['season_id', 'league_id', 'left_round']);
        if (url.searchParams.get('left_round') === 'is.null' && base.seasonId) {
          url.searchParams.delete('left_round');
          const later = [...base.rounds].map(([league, round]) => `and(league_id.eq.${league},left_round.gt.${round})`);
          andFilter(url, later.length ? `or(left_round.is.null,and(season_id.eq.${base.seasonId},or(${later.join(',')})))` : 'left_round.is.null');
        }
      }
      if ((table === 'team_players' || table === 'v_team_roster') && base.seasonId) {
        addFields(url, ['season_id', 'joined_date', 'left_date']);
        andFilter(url, `or(season_id.neq.${base.seasonId},joined_date.is.null,joined_date.lt.${date})`);
        if (url.searchParams.get('left_date') === 'is.null') {
          url.searchParams.delete('left_date');
          andFilter(url, `or(left_date.is.null,and(season_id.eq.${base.seasonId},left_date.gte.${date}))`);
        }
      }
      if (['match_events', 'match_lineups', 'gallery_albums'].includes(table) && base.blocked.size) {
        // Exclude before server pagination, so a short filtered page cannot hide
        // earlier match reports when callers iterate through a player's history.
        const condition = `match_id.not.in.(${[...base.blocked].join(',')})`;
        andFilter(url, condition);
      }
    }
    const response = await read(url.toString(), options);
    if (!response.ok || table === 'news' || ['match_events', 'match_lineups', 'gallery_albums'].includes(table)) return response;
    const value = await response.json();
    if (!value || typeof value !== 'object') return new Response(JSON.stringify(value), { status: response.status, headers: response.headers });
    const singleton = !Array.isArray(value);
    let rows = singleton ? [value] : value;
    let stats;
    if (PLAYER_TABLES.has(table) && rows.some(row => row.season_id === base.seasonId)) stats = await snapshot.stats();
    rows = rows.flatMap(row => {
      if (table === 'seasons') {
        if (Number(row.year) > snapshot.year) return [];
        return [{ ...row, ...(Number(row.year) === snapshot.year ? { status: 'active', is_current: true } : { is_current: false }) }];
      }
      if (table === 'v_matches') {
        if (Number(row.season_year) > snapshot.year) return [];
        return [Number(row.season_year) === snapshot.year ? simulateMatch(row, date) : row];
      }
      if (row.season_id !== base.seasonId) return [row];
      if (table === 'team_players') return [{ ...row, left_date: row.left_date && row.left_date >= date ? null : row.left_date }];
      if (table === 'season_teams') return [{ ...row, champion: false, promoted: false, relegated: false, final_position: null,
        left_round: row.left_round != null && Number(row.left_round) > (base.rounds.get(row.league_id) || 0) ? null : row.left_round }];
      if (table === 'v_standings') return [{ ...row, ...(base.rows.get(`${row.league_id}|${row.team_id}`) || {
        played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0,
        form_last5: [], streak_wins: 0, streak_unbeaten: 0, streak_winless: 0,
      }) }];
      if (PLAYER_TABLES.has(table)) {
        const simulated = simulatedPlayerStats(row, stats, table !== 'v_team_roster');
        if (table === 'v_team_roster' && simulated.left_date && simulated.left_date >= date) simulated.left_date = null;
        if (table !== 'v_team_roster') {
          const asOfTeam = base.playerTeams.get(`${row.player_id}|${row.league_id}`);
          if (asOfTeam) {
            simulated.team_id = asOfTeam.team_id;
            if (asOfTeam.teams?.name) {
              if (table.startsWith('v_top_')) Object.assign(simulated, { team_name: asOfTeam.teams.name, team_logo_url: asOfTeam.teams.logo_url, team_abbr: asOfTeam.teams.abbreviation });
              if (simulated.teams) simulated.teams = { ...simulated.teams, ...asOfTeam.teams };
            }
          }
        }
        const primary = { v_top_scorers: 'goals', v_top_assists: 'assists', v_top_yellow_cards: 'yellow_cards', v_top_red_cards: 'red_cards' }[table];
        return primary && !simulated[primary] ? [] : [simulated];
      }
      return [row];
    });
    if (PLAYER_TABLES.has(table)) {
      for (const field of ['goals', 'assists', 'yellow_cards', 'red_cards', 'appearances']) {
        const filter = original.searchParams.get(field)?.match(/^(eq|gt|gte|lt|lte)\.(-?\d+(?:\.\d+)?)$/);
        if (!filter) continue;
        const [, operator, operand] = filter, threshold = Number(operand);
        rows = rows.filter(row => {
          const value = Number(row[field]) || 0;
          return operator === 'eq' ? value === threshold : operator === 'gt' ? value > threshold : operator === 'gte' ? value >= threshold : operator === 'lt' ? value < threshold : value <= threshold;
        });
      }
    }
    sortRows(rows, original.searchParams.get('order'));
    const headers = new Headers(response.headers);
    headers.delete('content-length'); headers.delete('content-encoding');
    headers.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(singleton ? rows[0] || null : rows), { status: response.status, headers });
  };
}
