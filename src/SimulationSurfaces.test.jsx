import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { getCalendarCurrentRoundForLeague, isFixtureUpcomingFromNow, LeagueHomePage, HomeDashboardFeatureCard } from './App';
import MyTeamBar from './components/MyTeamBar';
import { chooseFeaturedTournament } from './lib/tournamentEntry';

jest.mock('./lib/supabase', () => ({ publicSupabase: {}, supabase: {} }));
jest.mock('./services/supabaseQueries', () => ({}));
jest.mock('./lib/reviewSimulation', () => ({
  IS_SIMULATION: true, SIMULATION_DATE: '2026-10-01',
  simulationNow: () => new Date('2026-09-30T22:00:00Z'),
}));

const next = { id: 'october', home: 'Gospodarze', away: 'Goście', homeTeamId: 'home', awayTeamId: 'away',
  league: '1st', round: 15, date: '2026-10-03', time: '18:00', status: 'scheduled', homeGoals: null, awayGoals: null };
let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const render = async element => act(async () => root.render(element));

test('calendar and upcoming fixtures use October 1 in Warsaw, not the actual day or September 30 UTC', () => {
  const fixtures = [{ ...next, round: 14, date: '2026-09-28' }, next,
    { ...next, round: 20, date: '2026-11-26' }];
  expect(getCalendarCurrentRoundForLeague(fixtures, '1st', { '1st': 20 }, 20)).toBe(15);
  expect(isFixtureUpcomingFromNow({ date: '2026-09-30', time: '23:59' })).toBe(false);
  expect(isFixtureUpcomingFromNow({ date: '2026-10-01', time: '00:00' })).toBe(true);
  expect(isFixtureUpcomingFromNow(next)).toBe(true);
});

test('league home displays its upcoming match and hides final honours even if the stored season status is completed', async () => {
  await render(<LeagueHomePage darkMode={false} leagueId="1st" leagueName="I Liga" table={[]}
    matches={[]} fixtures={[next]} matchById={{}} playersByTeam={{}} stats={{ playerStats: {}, teamStats: {} }}
    currentSeason={2026} availableSeasons={[2025, 2026]} seasonStatus="completed" currentRound={15}
    playedRounds={14} totalRounds={20} totalRoundsByLeague={{ '1st': 20 }} playedRoundsByLeague={{ '1st': 14 }} />);
  expect(host.querySelector('.season-honours')).toBeNull();
  expect(host.textContent).not.toContain('Tabela końcowa');
  expect(host.textContent).toContain('Gospodarze');
  expect(host.textContent).toContain('Goście');
  expect(host.textContent).toContain('18:00');
});

test('home shows the ongoing-season match view instead of the completed-season honours carousel', async () => {
  await render(<HomeDashboardFeatureCard currentSeason={2026} featuredMatchData={next} featuredMatchPlayed={false}
    featuredTone={{}} featuredHomeForm={[]} featuredAwayForm={[]} featuredPositionOf={() => null}
    spotlightLeagues={[]} leagueLabel={() => 'I Liga'} matchById={{}} />);
  expect(host.querySelector('.season-honours')).toBeNull();
  expect(host.textContent).not.toContain('Podsumowanie sezonu');
  expect(host.textContent).toContain('Start spotkania');
  expect(host.textContent).toContain('18:00');
});

test('the chosen team finds its October match rather than skipping to the real current date', async () => {
  await render(<MyTeamBar teams={[{ id: 'home', name: 'Gospodarze', league: '1st' }]} teamId="home" season={2026}
    fixtures={[{ ...next, id: 'november', date: '2026-11-28' }, next]} />);
  expect(host.querySelector('.mlpn-my-team__match').getAttribute('href')).toContain('/mecz/october');
  expect(host.textContent).toContain('03.10 · 18:00');
});

test('tournament entry chooses a tournament still upcoming on the simulated date', () => {
  const october = { slug: 'october', status: 'upcoming', date: '2026-10-10' };
  const december = { slug: 'december', status: 'upcoming', date: '2026-12-20' };
  expect(chooseFeaturedTournament([december, october])).toBe(october);
});
