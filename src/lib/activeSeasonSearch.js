const PLACEHOLDER_TEAMS = new Set(['przerwa', '-przerwa-', 'xxx', 'wolne miejsce', 'wolne miejsce ii']);

export const normalizeSearchText = value => String(value || '').toLocaleLowerCase('pl')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();

// Membership in this season, rather than career history or an old is_active flag,
// is the source of truth for the public search directory.
export function buildActiveSeasonDirectory(season, seasonTeams = [], rosters = []) {
  const year = Number(season);
  const teamsById = new Map();
  for (const row of seasonTeams) {
    const team = row.teams;
    if (!team?.id || !team.name?.trim() || row.left_round != null || PLACEHOLDER_TEAMS.has(normalizeSearchText(team.name))) continue;
    if (row.seasons?.year != null && Number(row.seasons.year) !== year) continue;
    const leagueCode = row.leagues?.code || '';
    teamsById.set(team.id, { type: 'team', id: team.id, name: team.name.trim(),
      abbreviation: team.abbreviation || '', league: leagueCode, leagueCode,
      logoUrl: team.logo_url || '', season: year });
  }
  const playersById = new Map();
  for (const row of rosters) {
    const team = teamsById.get(row.team_id);
    if (!team || !row.player_id || row.left_date != null || !row.players) continue;
    if (row.seasons?.year != null && Number(row.seasons.year) !== year) continue;
    const player = row.players;
    const name = player.display_name?.trim() || [player.first_name, player.last_name].filter(Boolean).join(' ').trim();
    if (!name) continue;
    const membership = { teamId: team.id, teamName: team.name, leagueCode: team.leagueCode };
    const existing = playersById.get(row.player_id);
    if (existing) {
      if (!existing.teams.some(item => item.teamId === team.id)) existing.teams.push(membership);
    } else {
      playersById.set(row.player_id, { type: 'player', id: row.player_id, name,
        firstName: player.first_name || '', lastName: player.last_name || '',
        teamName: team.name, leagueCode: team.leagueCode, teams: [membership], season: year });
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'pl') || String(a.id).localeCompare(String(b.id));
  return { season: year, teams: [...teamsById.values()].sort(byName), players: [...playersById.values()].sort(byName) };
}

export function searchActiveSeasonDirectory(directory, query) {
  const text = normalizeSearchText(query);
  if (!directory || text.length < 2) return [];
  const terms = text.split(' ');
  const items = [...directory.teams, ...directory.players];
  const score = item => {
    const name = normalizeSearchText(item.name);
    return name === text ? 0 : name.startsWith(text) ? 1 : terms.every(term => name.includes(term)) ? 2 : 3;
  };
  return items.filter(item => {
    const searchable = normalizeSearchText([item.name, item.firstName, item.lastName, item.abbreviation,
      ...(item.teams || []).map(team => team.teamName)].filter(Boolean).join(' '));
    return terms.every(term => searchable.includes(term));
  }).sort((a, b) => score(a) - score(b) || (a.type === b.type ? 0 : a.type === 'team' ? -1 : 1)
    || a.name.localeCompare(b.name, 'pl') || String(a.id).localeCompare(String(b.id)));
}
