// Calendar time for the isolated review site. Authentication, timers and cache
// expiry keep using the real clock.
export function getSimulationDate(env = process.env) {
  if (env.REACT_APP_REVIEW_PREVIEW !== 'true') return null;
  const value = env.REACT_APP_SIMULATION_DATE;
  if (value !== '2026-10-01') return null;
  return value;
}

export const SIMULATION_DATE = getSimulationDate();
export const IS_SIMULATION = Boolean(SIMULATION_DATE);
const SIMULATION_INSTANT = '2026-10-01T00:00:00+02:00';

export function simulationNow() {
  return IS_SIMULATION ? new Date(SIMULATION_INSTANT) : new Date();
}

export function simulationDateKey() {
  if (SIMULATION_DATE) return SIMULATION_DATE;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
}

// Results on the simulated day have not happened yet: we start at midnight.
export function isAfterSimulationDate(value) {
  if (!IS_SIMULATION || !value) return false;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text >= SIMULATION_DATE;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) && timestamp >= new Date(SIMULATION_INSTANT).getTime();
}
