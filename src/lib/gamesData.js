import { getLeagueStage } from './leagueStages';

const LEAGUES = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };
const FINISHED = new Set(['completed', 'walkover_home', 'walkover_away']);
const score = value => value !== null && value !== '' && Number.isInteger(Number(value)) && Number(value) >= 0;

export function buildPracticeRounds(matches = [], fixtures = [], season = 2026) {
  const grouped = new Map();
  const seen = new Set();
  for (const match of matches) {
    if (!match?.id || seen.has(match.id) || !LEAGUES[match.league] || !FINISHED.has(match.status) || match.resultConfirmed === false
      || !score(match.homeGoals) || !score(match.awayGoals) || !(Number(match.round) > 0)) continue;
    seen.add(match.id);
    const id = `${season}:${match.league}:${match.round}`;
    if (!grouped.has(id)) grouped.set(id, { id, season, leagueId: match.league, leagueName: LEAGUES[match.league],
      round: Number(match.round), stage: getLeagueStage(season, match.league, match.round),
      label: `${LEAGUES[match.league]} · Kolejka ${match.round} · ${season}`, matches: [] });
    const team = side => ({ id: match[`${side}TeamId`] || match[side], name: match[side],
      logo: match[`${side}LogoUrl`] || '', href: `/druzyna/${encodeURIComponent(match[side])}?sezon=${season}` });
    grouped.get(id).matches.push({ id: match.id, home: team('home'), away: team('away'),
      homeGoals: Number(match.homeGoals), awayGoals: Number(match.awayGoals), date: match.date,
      status: match.status, href: `/mecz/${encodeURIComponent(match.id)}?sezon=${season}` });
  }
  return [...grouped.values()].filter(round => !fixtures.some(fixture => fixture.league === round.leagueId
    && Number(fixture.round) === round.round && !FINISHED.has(fixture.status) && fixture.status !== 'cancelled'))
    .map(round => ({ ...round, matches: round.matches.filter(match => match.status === 'completed') }))
    .filter(round => round.matches.length)
    .sort((a, b) => a.leagueId.localeCompare(b.leagueId) || b.round - a.round);
}

export function selectFantasyRounds(rounds, count = 3) {
  return Object.keys(LEAGUES).flatMap(league => rounds.filter(round => round.leagueId === league).slice(0, count));
}

// Only public, recorded match events and attendance are used. No simulated results.
export function buildFantasyData(rounds, { events = [], lineups = [] }) {
  const players = new Map();
  const output = [];
  for (const round of rounds) {
    const stats = {};
    const roundPlayers = new Map();
    let complete = true;
    for (const match of round.matches) {
      const matchEvents = events.filter(event => event.match_id === match.id);
      const matchLineups = lineups.filter(lineup => lineup.match_id === match.id);
      const badLineup = matchLineups.some(lineup => !lineup.player_id || !lineup.players?.display_name
        || ![match.home.id, match.away.id].includes(lineup.team_id));
      const goals = matchEvents.filter(event => ['GOAL', 'OWN_GOAL'].includes(event.event_type));
      const creditedTeam = event => event.is_own_goal || event.event_type === 'OWN_GOAL'
        ? (event.team_id === match.home.id ? match.away.id : match.home.id) : event.team_id;
      const badEvent = matchEvents.some(event => {
        if (!['GOAL', 'OWN_GOAL', 'YELLOW_CARD', 'RED_CARD'].includes(event.event_type)) return false;
        if (![match.home.id, match.away.id].includes(event.team_id)) return true;
        if (event.is_own_goal || event.event_type === 'OWN_GOAL') return false;
        return !event.player_id || !event.players?.display_name
          || (event.event_type === 'GOAL' && event.assist_player_id && !event.assist?.display_name);
      });
      // An incomplete match report must not quietly become zero fantasy points.
      if (badEvent || badLineup || goals.filter(event => creditedTeam(event) === match.home.id).length !== match.homeGoals ||
        goals.filter(event => creditedTeam(event) === match.away.id).length !== match.awayGoals ||
        ![match.home.id, match.away.id].every(teamId => matchLineups.some(lineup => lineup.team_id === teamId))) {
        complete = false;
        break;
      }
      const ensure = (id, name, teamId) => {
        const team = [match.home, match.away].find(item => item.id === teamId);
        if (!id || !name || !team) return null;
        if (!roundPlayers.has(id)) roundPlayers.set(id, { id, name, teamId, teamName: team.name,
          leagueId: round.leagueId, leagueName: round.leagueName, logo: team.logo,
          href: `/zawodnik/${encodeURIComponent(id)}?sezon=${round.season}`, cost: 6 });
        if (!stats[id]) stats[id] = { goals: 0, assists: 0, yellows: 0, reds: 0, appearance: 0 };
        return stats[id];
      };
      const attended = new Set();
      for (const lineup of matchLineups) {
        const player = ensure(lineup.player_id, lineup.players?.display_name, lineup.team_id);
        if (player && !attended.has(lineup.player_id)) player.appearance += 1;
        attended.add(lineup.player_id);
      }
      for (const event of matchEvents) {
        const player = ensure(event.player_id, event.players?.display_name, event.team_id);
        if (event.event_type === 'GOAL' && !event.is_own_goal) {
          if (player) player.goals += 1;
          const assister = ensure(event.assist_player_id, event.assist?.display_name, event.team_id);
          if (assister) assister.assists += 1;
        }
        if (player && event.event_type === 'YELLOW_CARD') player.yellows += 1;
        if (player && event.event_type === 'RED_CARD') player.reds += 1;
      }
    }
    if (complete) {
      output.push({ id: round.id, label: round.label, leagueId: round.leagueId, leagueName: round.leagueName,
        stats, players: [...roundPlayers.values()] });
      roundPlayers.forEach((player, id) => { if (!players.has(id)) players.set(id, player); });
    }
  }
  const ids = new Set(output.flatMap(round => Object.keys(round.stats)));
  const pool = [...players.values()].filter(player => ids.has(player.id)).map(player => {
    const contribution = output.reduce((sum, round) => sum + (round.stats[player.id]?.goals || 0) * 2
      + (round.stats[player.id]?.assists || 0), 0);
    return { ...player, cost: Math.min(16, 6 + Math.ceil(Math.sqrt(contribution) * 2)) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const costs = new Map(pool.map(player => [player.id, player.cost]));
  return { players: pool, rounds: output.map(round => ({ ...round,
    players: round.players.map(player => ({ ...player, cost: costs.get(player.id) || 6 }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl')),
  })) };
}
