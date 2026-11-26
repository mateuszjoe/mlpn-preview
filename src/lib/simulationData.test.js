import { buildSimulationStandings, buildSimulationStats, simulatedPlayerStats, simulateMatch } from './simulationData';
import { getMatchTimeline } from './matchTimeline';

const date = '2026-10-01';
const match = (id, home, away, hg, ag, day = '2026-09-20', extra = {}) => ({ id, season_id: 's26', league_id: 'l1', league_code: '1st',
  home_team_id: home, home_team_name: home, away_team_id: away, away_team_name: away,
  status: 'completed', home_goals: hg, away_goals: ag, match_date: day, round: 15, ...extra });

test('results on October1 and unknown dates become upcoming without leaking result metadata', () => {
  const original = match('future', 'A', 'B', 8, 7, date, { mvp_name: 'Someone', video_url: 'video', notes: 'Winner B [MLPN_SCHEDULE_HIDDEN]' });
  expect(simulateMatch(original, date)).toMatchObject({ status: 'scheduled', home_goals: null, away_goals: null, mvp_name: null, video_url: null, notes: '[MLPN_SCHEDULE_HIDDEN]' });
  expect(original.home_goals).toBe(8);
  expect(simulateMatch({ ...original, match_date: null }, date).status).toBe('scheduled');
  expect(simulateMatch(match('past', 'A', 'B', 1, 0), date).status).toBe('completed');
});

test('the simulated schedule does not revive cancelled, postponed or unplayed fixtures', () => {
  const rows = ['cancelled', 'canceled', 'postponed', 'unplayed', 'completed'].map(status =>
    match(status, 'A', 'B', 8, 7, '2026-10-03', { status, match_time: '12:00', mvp_name: 'Someone' }));
  const fixtures = rows.map(row => simulateMatch(row, date)).map(row => ({
    id: row.id, date: row.match_date, time: row.match_time, status: row.status,
  }));
  expect(getMatchTimeline(fixtures, { now: new Date('2026-10-01T00:00:00+02:00') }).upcoming.map(fixture => fixture.id))
    .toEqual(['completed']);
  expect(rows[0].status).toBe('cancelled');
});

test.each(['cancelled', 'canceled', 'postponed', 'unplayed'])('preserves undated %s status while clearing result metadata', status => {
  const simulated = simulateMatch(match('unknown', 'A', 'B', 8, 7, null, {
    status, mvp_name: 'Someone', video_url: 'video', gallery_url: 'gallery', referee: 'Someone',
  }), date);
  expect(simulated).toMatchObject({
    status, home_goals: null, away_goals: null, mvp_name: null, video_url: null, gallery_url: null, referee: null,
  });
  const timeline = getMatchTimeline([{ id: simulated.id, date: simulated.match_date, status: simulated.status }], {
    now: new Date('2026-10-01T00:00:00+02:00'),
  });
  expect(timeline.featured).toBeNull();
  expect(timeline.undated).toEqual([]);
});

test('standings rebuild only known past results and use direct encounters for equal points', () => {
  const matches = [match('ab', 'A', 'B', 1, 0), match('bc', 'B', 'C', 9, 0), match('ca', 'C', 'A', 2, 0),
    match('future', 'B', 'A', 100, 0, '2026-10-04')];
  const { rows } = buildSimulationStandings(matches, [], date);
  expect(rows.get('l1|A')).toMatchObject({ played: 2, points: 3, goals_for: 1, goals_against: 2 });
  expect(rows.get('l1|B')).toMatchObject({ played: 2, points: 3, goals_for: 9, goals_against: 1, position: 1 });
  expect(rows.get('l1|B').form_last5.map(row => row.result)).toEqual(['W', 'L']);
});

test('head-to-head takes priority over overall goal difference for a two-way tie', () => {
  const matches = [match('ab', 'A', 'B', 1, 0), match('bc', 'B', 'C', 20, 0), match('ca', 'C', 'A', 1, 0), match('cd', 'C', 'D', 1, 0)];
  const { rows } = buildSimulationStandings(matches, [], date);
  expect(rows.get('l1|A').position).toBeLessThan(rows.get('l1|B').position);
});

test('past walkovers count with missing scores; a later withdrawal does not demote the team yet', () => {
  const matches = [match('wo', 'A', 'B', null, null, '2026-09-20', { status: 'walkover_home', round: 5 }), match('next', 'A', 'B', 1, 0, '2026-10-04', { round: 6 })];
  const { rows, withdrawn } = buildSimulationStandings(matches, [{ league_id: 'l1', team_id: 'A', left_round: 7 }], date);
  expect(rows.get('l1|A')).toMatchObject({ played: 1, points: 3, goals_for: 3 });
  expect(withdrawn.has('l1|A')).toBe(false);
});

test('player stats count past goals, assists, cards and unique recorded appearances only', () => {
  const matches = [match('past', 'A', 'B', 1, 0), match('future', 'A', 'B', 5, 0, date)];
  const events = [
    { id: 'e1', match_id: 'past', team_id: 'A', player_id: 'p1', assist_player_id: 'p2', event_type: 'GOAL' },
    { id: 'e2', match_id: 'past', team_id: 'A', player_id: 'p1', event_type: 'YELLOW_CARD' },
    { id: 'e3', match_id: 'future', team_id: 'A', player_id: 'p1', event_type: 'GOAL' },
    { id: 'e4', match_id: 'past', team_id: 'B', player_id: 'p3', event_type: 'GOAL', is_own_goal: true },
  ];
  const stats = buildSimulationStats(matches, [...events, events[0]], [
    { match_id: 'past', team_id: 'A', player_id: 'p1' }, { match_id: 'future', team_id: 'A', player_id: 'p1' },
  ], date);
  const player = id => simulatedPlayerStats({ player_id: id, team_id: id === 'p3' ? 'B' : 'A', league_id: 'l1', goals: 99 }, stats);
  expect(player('p1')).toMatchObject({ goals: 1, yellow_cards: 1, appearances: 1 });
  expect(player('p2')).toMatchObject({ goals: 0, assists: 1, appearances: 1 });
  expect(player('p3')).toMatchObject({ goals: 0, appearances: 1 });
  expect(player('absent')).toMatchObject({ goals: 0, appearances: 0 });
});
