import { gameStorageKey } from './gameStorage';

const original = process.env.REACT_APP_REVIEW_PREVIEW;
const originalDate = process.env.REACT_APP_SIMULATION_DATE;
beforeEach(() => { delete process.env.REACT_APP_SIMULATION_DATE; });
afterEach(() => {
  if (original === undefined) delete process.env.REACT_APP_REVIEW_PREVIEW;
  else process.env.REACT_APP_REVIEW_PREVIEW = original;
  if (originalDate === undefined) delete process.env.REACT_APP_SIMULATION_DATE;
  else process.env.REACT_APP_SIMULATION_DATE = originalDate;
});

test('simulation scores cannot read or overwrite the normal preview scores', () => {
  process.env.REACT_APP_REVIEW_PREVIEW = 'true';
  process.env.REACT_APP_SIMULATION_DATE = '2026-10-01';
  expect(gameStorageKey('mlpn-games-quiz-v2')).toBe('mlpn-preview:simulation:2026-10-01:mlpn-games-quiz-v2');
  expect(gameStorageKey('typer-schedule-v1')).toBe('mlpn-preview:simulation:2026-10-01:typer-schedule-v1');
  process.env.REACT_APP_REVIEW_PREVIEW = 'false';
  expect(gameStorageKey('mlpn-games-quiz-v2')).toBe('mlpn-games-quiz-v2');
});

test('review game state cannot overwrite another project site on the same origin', () => {
  process.env.REACT_APP_REVIEW_PREVIEW = 'true';
  expect(gameStorageKey('mlpn-games-fantasy-v2')).toBe('mlpn-preview:mlpn-games-fantasy-v2');
  expect(gameStorageKey('mlpn-games-quiz-v2')).toBe('mlpn-preview:mlpn-games-quiz-v2');
});

test('ordinary builds retain their existing storage namespace', () => {
  process.env.REACT_APP_REVIEW_PREVIEW = 'false';
  expect(gameStorageKey('mlpn-games-typer-v2')).toBe('mlpn-games-typer-v2');
});
