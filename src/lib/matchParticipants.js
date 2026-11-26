// Match lineups and events share one row per player, including archive matches
// that have events but no saved lineup.
export function buildMatchParticipants(match, lineups = [], events = []) {
  const buckets = { home: new Map(), away: new Map() };
  const teamKey = (name, id) => {
    if (id && id === match.homeTeamId) return 'home';
    if (id && id === match.awayTeamId) return 'away';
    if (id && match.homeTeamId && match.awayTeamId) return null;
    if (name && name === match.home) return 'home';
    if (name && name === match.away) return 'away';
    return null;
  };
  const ensurePlayer = (side, { playerId, playerName, number, pos }) => {
    if (!side) return null;
    const name = String(playerName || '').trim();
    const key = playerId ? `id:${playerId}` : `name:${name.toLocaleLowerCase('pl')}`;
    if (!buckets[side].has(key)) {
      buckets[side].set(key, {
        key, playerId: playerId || null, playerName: name,
        number: number ?? null, pos: pos || '',
        goals: 0, penalties: 0, ownGoals: 0, assists: 0, yellows: 0, reds: 0,
      });
    }
    const player = buckets[side].get(key);
    if (!player.playerName && name) player.playerName = name;
    if (player.number == null && number != null) player.number = number;
    if (!player.pos && pos) player.pos = pos;
    return player;
  };

  for (const lineup of lineups || []) {
    ensurePlayer(teamKey(lineup.team, lineup.teamId), {
      playerId: lineup.id, playerName: lineup.name,
      number: lineup.number, pos: lineup.pos,
    });
  }
  for (const event of events || []) {
    const side = teamKey(event.team, event.teamId);
    const isGoal = event.type === 'GOAL' || event.type === 'OWN_GOAL';
    const isOwnGoal = event.ownGoal || event.type === 'OWN_GOAL';
    if (!isGoal && !['YELLOW', 'RED', 'YELLOW_CARD', 'RED_CARD'].includes(event.type)) continue;
    const player = ensurePlayer(side, event);
    if (!player) continue;
    if (isGoal) {
      if (isOwnGoal) player.ownGoals += 1;
      else {
        player.goals += 1;
        if (event.penalty) player.penalties += 1;
        if (event.assistId || event.assistName) {
          ensurePlayer(side, { playerId: event.assistId, playerName: event.assistName }).assists += 1;
        }
      }
    }
    if (event.type === 'YELLOW' || event.type === 'YELLOW_CARD') player.yellows += 1;
    if (event.type === 'RED' || event.type === 'RED_CARD') player.reds += 1;
  }
  const rows = (side) => Array.from(buckets[side].values())
    .map(player => ({ ...player, playerName: player.playerName || 'Nieznany zawodnik' }))
    .sort((a, b) => (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER)
      || a.playerName.localeCompare(b.playerName, 'pl'));
  return { home: rows('home'), away: rows('away') };
}
