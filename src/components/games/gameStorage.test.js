import { gameStorageKey } from './gameStorage';

const original = process.env.REACT_APP_REVIEW_PREVIEW;
afterEach(() => {
  if (original === undefined) delete process.env.REACT_APP_REVIEW_PREVIEW;
  else process.env.REACT_APP_REVIEW_PREVIEW = original;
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
