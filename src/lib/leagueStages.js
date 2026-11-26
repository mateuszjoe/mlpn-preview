export const LEAGUE_STAGES = [
  { id: 'spring', label: 'Runda wiosenna' },
  { id: 'autumn', label: 'Runda jesienna' },
];

// Keep historical stage boundaries explicit: withdrawals can make the two
// stages unequal, and a postponed game's date does not change its stage.
// 2026 I/II: scripts/preview-season-2026-realignment.js LEAGUE_PLANS and
// scripts/apply-season-2026-realignment.sql (applied 2026-08-22).
// 2026 III: 13-team first cycle K1-K13; the autumn calendar covers K14-K26
// in scripts/apply-season-2026-autumn-calendar.sql.
const LEAGUE_STAGE_BOUNDARIES = {
  2026: {
    '1st': { firstHalfEnd: 11, lastMatchday: 20 },
    '2nd': { firstHalfEnd: 9, lastMatchday: 20 },
    '3rd': { firstHalfEnd: 13, lastMatchday: 26 },
  },
};

export function getLeagueStage(season, leagueId, matchday) {
  if (!['number', 'string'].includes(typeof matchday)) return null;
  const day = Number(matchday);
  const configuration = LEAGUE_STAGE_BOUNDARIES[Number(season)]?.[leagueId];
  if (!Number.isInteger(configuration?.firstHalfEnd) || !Number.isInteger(day)
    || day < 1 || day > configuration.lastMatchday) return null;
  return day <= configuration.firstHalfEnd ? 'spring' : 'autumn';
}
