import { rankStandings } from './standingsRanking';

const FINISHED = new Set(['completed', 'walkover_home', 'walkover_away']);
const NOT_SCHEDULED = new Set(['cancelled', 'canceled', 'postponed', 'unplayed']);
const STAT_FIELDS = ['goals', 'assists', 'yellow_cards', 'red_cards', 'appearances'];
const zeroStats = () => Object.fromEntries(STAT_FIELDS.map(key => [key, 0]));
const key = (player, team, league) => `${player}|${team}|${league}`;
const validScore = value => value !== null && value !== undefined && String(value).trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0;

export function matchWasPlayed(match, date) {
  return Boolean(match.match_date && String(match.match_date).slice(0, 10) < date && FINISHED.has(match.status));
}

export function simulateMatch(match, date) {
  if (match.match_date && String(match.match_date).slice(0, 10) < date) return match;
  const status = NOT_SCHEDULED.has(match.status) ? match.status : 'scheduled';
  return { ...match, status, home_goals: null, away_goals: null,
    mvp_player_id: null, mvp_team_id: null, mvp_name: null, video_url: null, gallery_url: null,
    notes: String(match.notes || '').includes('[MLPN_SCHEDULE_HIDDEN]') ? '[MLPN_SCHEDULE_HIDDEN]' : null,
    referee: null, referee_id: null };
}

export function buildSimulationStats(matches, events, lineups, date) {
  const eligible = new Map(matches.filter(match => matchWasPlayed(match, date)).map(match => [match.id, match]));
  const byPlayer = new Map();
  const appearances = new Map();
  const ensure = (playerId, teamId, matchId) => {
    const match = eligible.get(matchId);
    if (!match || !playerId || ![match.home_team_id, match.away_team_id].includes(teamId)) return null;
    const id = key(playerId, teamId, match.league_id);
    if (!byPlayer.has(id)) { byPlayer.set(id, zeroStats()); appearances.set(id, new Set()); }
    appearances.get(id).add(matchId);
    return byPlayer.get(id);
  };
  for (const row of lineups) ensure(row.player_id, row.team_id, row.match_id);
  const seen = new Set();
  for (const event of events) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const player = ensure(event.player_id, event.team_id, event.match_id);
    if (event.event_type === 'GOAL' && !event.is_own_goal) {
      if (player) player.goals += 1;
      const assist = ensure(event.assist_player_id, event.team_id, event.match_id);
      if (assist) assist.assists += 1;
    }
    if (player && event.event_type === 'YELLOW_CARD') player.yellow_cards += 1;
    if (player && event.event_type === 'RED_CARD') player.red_cards += 1;
  }
  for (const [id, stats] of byPlayer) stats.appearances = appearances.get(id).size;
  return byPlayer;
}

export function simulatedPlayerStats(row, stats, aggregateLeague = false) {
  let result = stats.get(key(row.player_id, row.team_id, row.league_id)) || zeroStats();
  if (aggregateLeague) {
    result = zeroStats();
    for (const [id, value] of stats) {
      const [player, , league] = id.split('|');
      if (player === row.player_id && league === row.league_id) STAT_FIELDS.forEach(field => { result[field] += value[field]; });
    }
  }
  return { ...row, ...result, goals_per_match: result.appearances ? result.goals / result.appearances : 0 };
}

export function buildSimulationStandings(matches, teams, date) {
  const rows = new Map();
  const history = new Map();
  const completed = matches.filter(match => matchWasPlayed(match, date));
  const rounds = new Map();
  completed.forEach(match => rounds.set(match.league_id, Math.max(rounds.get(match.league_id) || 0, Number(match.round) || 0)));
  const register = (league, team) => {
    const id = `${league}|${team}`;
    if (!rows.has(id)) {
      rows.set(id, { played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0 });
      history.set(id, []);
    }
    return id;
  };
  const rankingRows = new Map();
  for (const match of matches) for (const side of ['home', 'away']) {
    const id = register(match.league_id, match[`${side}_team_id`]);
    rankingRows.set(id, { team: match[`${side}_team_name`], team_id: match[`${side}_team_id`], league: match.league_code });
  }
  const chronological = completed.slice().sort((a, b) => `${a.match_date} ${a.match_time || ''}`.localeCompare(`${b.match_date} ${b.match_time || ''}`) || String(a.id).localeCompare(String(b.id)));
  for (const match of chronological) {
    if (match.status === 'completed' && (!validScore(match.home_goals) || !validScore(match.away_goals))) continue;
    const score = match.status === 'walkover_home' ? [3, 0] : match.status === 'walkover_away' ? [0, 3] : [Number(match.home_goals), Number(match.away_goals)];
    for (const [side, opponent, index] of [['home', 'away', 0], ['away', 'home', 1]]) {
      const id = register(match.league_id, match[`${side}_team_id`]);
      const row = rows.get(id), gf = score[index], ga = score[1 - index];
      const result = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
      row.played += 1; row.goals_for += gf; row.goals_against += ga;
      row[result === 'W' ? 'won' : result === 'D' ? 'drawn' : 'lost'] += 1;
      row.points += result === 'W' ? 3 : result === 'D' ? 1 : 0;
      history.get(id).push({ result, opponent: match[`${opponent}_team_name`], score: `${gf} - ${ga}`, match_id: match.id, date: match.match_date, round: match.round });
    }
  }
  const withdrawn = new Map(teams.filter(team => team.left_round != null && Number(team.left_round) <= (rounds.get(team.league_id) || 0)).map(team => [`${team.league_id}|${team.team_id}`, true]));
  for (const [id, row] of rows) {
    const results = history.get(id).slice().reverse();
    const streak = predicate => { let count = 0; for (const item of results) { if (!predicate(item.result)) break; count++; } return count; };
    Object.assign(row, { goal_difference: row.goals_for - row.goals_against, form_last5: results.slice(0, 5), streak_wins: streak(result => result === 'W'), streak_unbeaten: streak(result => result !== 'L'), streak_winless: streak(result => result !== 'W') });
  }
  const leagueMatches = completed.map(match => ({ league: match.league_code, home: match.home_team_name, away: match.away_team_name, homeGoals: match.home_goals, awayGoals: match.away_goals, status: match.status }));
  const leagues = [...new Set([...rankingRows.values()].map(row => row.league))];
  for (const league of leagues) {
    const ranking = [...rankingRows].filter(([, row]) => row.league === league).map(([id, row]) => ({ ...row, id, pts: rows.get(id).points, gf: rows.get(id).goals_for, ga: rows.get(id).goals_against, withdrawn: withdrawn.has(id) }));
    rankStandings(ranking, leagueMatches, { leagueId: league }).forEach(row => { rows.get(row.id).position = row.pos; });
  }
  return { rows, rounds, withdrawn };
}

// Requests use an already validated anonymous transport. Nothing is written back.
// The shared promise avoids downloading match protocols for every ranking request.
export function createSimulationDataSource({ origin, read, date }) {
  const year = Number(date.slice(0, 4));
  let basePromise, statsPromise;
  const all = async (table, select, filters = {}) => {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const url = new URL(`${origin}/rest/v1/${table}`);
      Object.entries({ select, ...filters, order: 'id.asc', offset, limit: 1000 }).forEach(([name, value]) => url.searchParams.set(name, value));
      const response = await read(url);
      if (!response.ok) throw new Error('Nie udało się przygotować danych symulacji.');
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Nieprawidłowe dane symulacji.');
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  };
  const base = () => {
    if (!basePromise) basePromise = (async () => {
      const [matches, seasons] = await Promise.all([
        all('v_matches', 'id,season_id,season_year,league_id,league_code,round,match_date,match_time,status,home_team_id,away_team_id,home_team_name,away_team_name,home_goals,away_goals', { season_year: `eq.${year}` }),
        all('seasons', 'id,year', { year: `eq.${year}` }),
      ]);
      const seasonId = seasons[0]?.id;
      const [teams, rosters] = seasonId ? await Promise.all([
        all('season_teams', 'id,season_id,league_id,team_id,left_round', { season_id: `eq.${seasonId}` }),
        all('team_players', 'id,player_id,team_id,league_id,joined_date,teams(name,logo_url,abbreviation)', { season_id: `eq.${seasonId}` }),
      ]) : [[], []];
      const playerTeams = new Map();
      rosters.filter(row => !row.joined_date || row.joined_date < date)
        .sort((a, b) => String(a.joined_date || '').localeCompare(String(b.joined_date || '')) || String(a.id).localeCompare(String(b.id)))
        .forEach(row => { playerTeams.set(`${row.player_id}|${row.league_id}`, row); });
      const blocked = new Set(matches.filter(match => !matchWasPlayed(match, date)).map(match => match.id));
      return { matches, seasonId, blocked, playerTeams, ...buildSimulationStandings(matches, teams, date) };
    })().catch(error => { basePromise = null; throw error; });
    return basePromise;
  };
  const stats = () => {
    if (!statsPromise) statsPromise = (async () => {
      const snapshot = await base();
      const ids = snapshot.matches.filter(match => matchWasPlayed(match, date)).map(match => match.id);
      const events = [], lineups = [];
      for (let offset = 0; offset < ids.length; offset += 80) {
        const matchIds = ids.slice(offset, offset + 80);
        const [e, l] = await Promise.all([
          all('match_events', 'id,match_id,team_id,player_id,assist_player_id,event_type,is_own_goal', { match_id: `in.(${matchIds.join(',')})` }),
          all('match_lineups', 'id,match_id,team_id,player_id', { match_id: `in.(${matchIds.join(',')})` }),
        ]);
        events.push(...e); lineups.push(...l);
      }
      return buildSimulationStats(snapshot.matches, events, lineups, date);
    })().catch(error => { statsPromise = null; throw error; });
    return statsPromise;
  };
  return { base, stats, year };
}
