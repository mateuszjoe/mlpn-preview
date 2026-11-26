import { getAppBasePath, stripAppBasePath, withAppBasePath } from './appPaths';

const base = '/mlpn-preview';
test('project paths retain queries, fragments and encoded profile IDs without double prefixes', () => {
  expect(getAppBasePath('https://mateuszjoe.github.io/mlpn-preview/')).toBe(base);
  expect(withAppBasePath('/mecz/a%20b?sezon=2010#sklady', base)).toBe(`${base}/mecz/a%20b?sezon=2010#sklady`);
  expect(withAppBasePath(`${base}/gry/fantasy`, base)).toBe(`${base}/gry/fantasy`);
  expect(withAppBasePath(`${base}?sezon=2026`, base)).toBe(`${base}?sezon=2026`);
  expect(stripAppBasePath(`${base}/gry/quiz`, base)).toBe('/gry/quiz');
  expect(stripAppBasePath('/mlpn-preview-other/gry', base)).toBe('/mlpn-preview-other/gry');
});
test('external, downloaded, fragment and contact links are not rewritten', () => {
  for (const url of ['https://facebook.com/mlpn', '//example.org/logo.png', 'mailto:kontakt@mlpn.pl', 'tel:517611687', '#sekcja', 'data:image/png;base64,abc']) {
    expect(withAppBasePath(url, base)).toBe(url);
  }
});
test('review book references use the copy only for known current MLPN routes', () => {
  const previous = process.env.REACT_APP_REVIEW_PREVIEW;
  process.env.REACT_APP_REVIEW_PREVIEW = 'true';
  try {
    expect(withAppBasePath('https://mlpn.pl/mecz/123?sezon=2010', base)).toBe(`${base}/mecz/123?sezon=2010`);
    expect(withAppBasePath('https://mlpn.pl/archiwalny-dokument.pdf', base)).toBe('https://mlpn.pl/archiwalny-dokument.pdf');
    expect(withAppBasePath('https://mlpn.pl.evil.example/mecz/123', base)).toBe('https://mlpn.pl.evil.example/mecz/123');
  } finally {
    if (previous === undefined) delete process.env.REACT_APP_REVIEW_PREVIEW;
    else process.env.REACT_APP_REVIEW_PREVIEW = previous;
  }
});
