import { buildMatchParticipants } from './matchParticipants';

const match = {
  home: 'Repra',
  away: 'MDT',
  homeTeamId: 'home-team',
  awayTeamId: 'away-team',
};

function goal(overrides = {}) {
  return {
    type: 'GOAL',
    teamId: match.homeTeamId,
    team: match.home,
    playerId: 'scorer',
    playerName: 'Piotr Szulim',
    ...overrides,
  };
}

test('groups repeated goals into one player and retains assists, cards and penalty detail', () => {
  const lineups = [
    { id: 'scorer', name: 'Piotr Szulim', teamId: match.homeTeamId, number: 9, pos: 'ŚN' },
    { id: 'assistant', name: 'Marcin Czuboni', teamId: match.homeTeamId, number: 7 },
    { id: 'no-events', name: 'Gracz bez zdarzeń', teamId: match.awayTeamId },
  ];
  const events = [
    ...Array.from({ length: 5 }, (_, index) => goal({
      id: `goal-${index}`,
      penalty: index < 2,
      ...(index >= 2 ? { assistId: 'assistant', assistName: 'Marcin Czuboni' } : {}),
    })),
    goal({ type: 'YELLOW' }),
    goal({ type: 'YELLOW_CARD' }),
    goal({ type: 'RED_CARD' }),
  ];

  const result = buildMatchParticipants(match, lineups, events);
  expect(result.home).toHaveLength(2);
  expect(result.away).toHaveLength(1);
  expect(result.home.find(player => player.playerId === 'scorer')).toMatchObject({
    playerName: 'Piotr Szulim', number: 9, pos: 'ŚN',
    goals: 5, penalties: 2, ownGoals: 0, assists: 0, yellows: 2, reds: 1,
  });
  expect(result.home.find(player => player.playerId === 'assistant')).toMatchObject({
    assists: 3, goals: 0,
  });
  expect(result.away[0]).toMatchObject({ playerId: 'no-events', goals: 0, assists: 0 });
});

test('retains own goals separately without crediting the scorer or an assist', () => {
  const events = [
    goal({ ownGoal: true, assistId: 'assistant', assistName: 'Asystent' }),
    goal({ type: 'OWN_GOAL' }),
    goal({ type: 'RED' }),
  ];
  const result = buildMatchParticipants(match, [], events);
  expect(result.home).toHaveLength(1);
  expect(result.home[0]).toMatchObject({
    playerId: 'scorer', goals: 0, penalties: 0, ownGoals: 2, assists: 0, reds: 1,
  });
  expect(result.away).toHaveLength(0);
});

test('uses stable team IDs before stale names and falls back to names when IDs are absent', () => {
  const result = buildMatchParticipants(match, [
    { id: 'lineup-player', name: 'Zawodnik składu', teamId: match.homeTeamId, team: match.away },
  ], [
    goal({ playerId: 'home-player', team: match.away }),
    goal({ playerId: 'away-player', teamId: match.awayTeamId, team: match.home }),
    goal({ playerId: 'legacy-away', teamId: null, team: match.away }),
  ]);
  expect(result.home.map(player => player.playerId).sort()).toEqual(['home-player', 'lineup-player']);
  expect(result.away.map(player => player.playerId).sort()).toEqual(['away-player', 'legacy-away']);
});

test('preserves legacy events without player IDs and groups their names only within each team', () => {
  const events = [
    goal({ playerId: null, playerName: 'Jan Kowalski' }),
    goal({ playerId: null, playerName: 'Jan Kowalski' }),
    goal({ type: 'YELLOW', playerId: null, playerName: 'Jan Kowalski' }),
    goal({ playerId: null, playerName: 'Jan Kowalski', teamId: match.awayTeamId, team: match.away }),
    goal({ playerId: 'first-jan', playerName: 'Jan Kowalski' }),
    goal({ playerId: 'second-jan', playerName: 'Jan Kowalski' }),
  ];
  const result = buildMatchParticipants(match, [], events);
  expect(result.home).toHaveLength(3);
  expect(result.away).toHaveLength(1);
  expect(result.home.find(player => !player.playerId)).toMatchObject({
    playerId: null, playerName: 'Jan Kowalski', goals: 2, yellows: 1,
  });
  expect(result.away[0]).toMatchObject({ playerId: null, goals: 1 });
  expect(result.home.filter(player => player.playerId).map(player => player.playerId).sort())
    .toEqual(['first-jan', 'second-jan']);
  expect(new Set(result.home.map(player => player.key)).size).toBe(3);
  expect(result.home.reduce((total, player) => total + player.goals, 0)).toBe(4);
});

test('does not lose an identified assist when the legacy scorer has no player ID', () => {
  const result = buildMatchParticipants(match, [], [goal({
    playerId: null,
    playerName: 'Archiwalny strzelec',
    assistId: 'known-assistant',
    assistName: 'Znany Asystent',
  })]);
  expect(result.home).toHaveLength(2);
  expect(result.home.find(player => !player.playerId)).toMatchObject({ goals: 1 });
  expect(result.home.find(player => player.playerId === 'known-assistant')).toMatchObject({ assists: 1 });
});

test('handles missing lists without inventing participants', () => {
  expect(buildMatchParticipants(match, undefined, undefined)).toEqual({ home: [], away: [] });
});
