import { compareMatchesNewestFirst } from './fixtureChronology';

const FINISHED_STATUSES = new Set(['completed', 'walkover_home', 'walkover_away']);
export const RECORDED_STATS_SEASON = 2026;

// Attendance is authoritative. Events also identify documented appearances in
// older seasons where full attendance lists were not imported.
export function buildPlayerAppearances(playerId, lineups = [], events = []) {
  const byMatch = new Map();
  const ensure = (record, inLineup = false) => {
    const match = record.matches;
    if (!match || !FINISHED_STATUSES.has(match.status)) return null;
    if (![match.home_team_id, match.away_team_id].includes(record.team_id)) return null;
    if (!byMatch.has(match.id)) {
      byMatch.set(match.id, {
        id: match.id, season: match.seasons?.year,
        seasonId: match.season_id, leagueId: match.league_id,
        league: match.leagues?.name || '', leagueCode: match.leagues?.code || '',
        round: match.round, date: match.match_date, time: match.match_time?.slice(0, 5) || '',
        home: match.home?.name || '', away: match.away?.name || '',
        homeGoals: match.home_goals, awayGoals: match.away_goals,
        homeTeamId: match.home_team_id, awayTeamId: match.away_team_id,
        teamId: record.team_id, status: match.status, inLineup: false,
        goals: 0, assists: 0, yellowCards: 0, redCards: 0, ownGoals: 0,
      });
    }
    const row = byMatch.get(match.id);
    if (inLineup) { row.inLineup = true; row.teamId = record.team_id; }
    return row;
  };

  lineups.forEach(record => ensure(record, true));
  const seenEvents = new Set();
  events.forEach(event => {
    if (event.player_id !== playerId && event.assist_player_id !== playerId) return;
    if (seenEvents.has(event.id)) return;
    seenEvents.add(event.id);
    const row = ensure(event);
    if (!row) return;
    const ownGoal = event.is_own_goal || event.event_type === 'OWN_GOAL';
    const goal = event.event_type === 'GOAL' || event.event_type === 'OWN_GOAL';
    if (event.player_id === playerId) {
      if (goal) row[ownGoal ? 'ownGoals' : 'goals'] += 1;
      if (event.event_type === 'YELLOW_CARD') row.yellowCards += 1;
      if (event.event_type === 'RED_CARD') row.redCards += 1;
    }
    if (goal && !ownGoal && event.assist_player_id === playerId) row.assists += 1;
  });
  return [...byMatch.values()].sort(compareMatchesNewestFirst);
}

// Rebuild the audited season from the same match rows shown in the profile.
// Keep historical imports and zero-appearance roster entries, and create any
// missing team/league rows (including a second team after a transfer).
export function reconcilePlayerCareer(career, appearances, season = RECORDED_STATS_SEASON) {
  const fields = ['goals', 'assists', 'yellowCards', 'redCards'];
  const zero = { appearances: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0 };
  const key = row => JSON.stringify([
    row.leagueId || row.leagueCode || row.league || '', row.teamId || row.team || '',
  ]);
  const current = new Map();
  career.filter(row => Number(row.season) === Number(season)).forEach(row => {
    current.set(key(row), { ...row, ...zero });
  });
  const seen = new Set();
  appearances.forEach(match => {
    if (Number(match.season) !== Number(season) || seen.has(match.id)) return;
    seen.add(match.id);
    const metadata = {
      season: Number(season), seasonId: match.seasonId,
      leagueId: match.leagueId, league: match.league, leagueCode: match.leagueCode,
      teamId: match.teamId,
      team: match.teamId === match.homeTeamId ? match.home : match.away,
    };
    const identity = key(metadata);
    const row = current.get(identity) || { ...metadata, ...zero };
    row.appearances += 1;
    fields.forEach(field => { row[field] += Number(match[field]) || 0; });
    current.set(identity, row);
  });
  return [...career.filter(row => Number(row.season) !== Number(season)), ...current.values()];
}
