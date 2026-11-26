import { mlpnBookData } from '../data/mlpnBookData';
import { buildSimulationBook } from './simulationBook';

test('removes 2026 podium and recalculates medal and club totals without mutating the archive', () => {
  const original = JSON.stringify(mlpnBookData);
  const book = buildSimulationBook(mlpnBookData);
  expect(book.champions.every(row => row.year < 2026)).toBe(true);
  expect(book.medals.reduce((total, row) => total + row.gold, 0)).toBe(23);
  const alMar = book.medals.find(row => row.team === 'Al Mar Wołomin');
  expect(alMar.gold).toBe(0);
  const starszaki = book.clubs.find(row => row.team === 'Starszaki');
  expect(starszaki.goalsFor).toBe(1735);
  expect(starszaki.seasons).toBe(23);
  expect(starszaki.seasonRows.every(row => row.year < 2026)).toBe(true);
  expect(book.records.find(row => row.id === 'history-consecutive-medals').value).toBe(7);
  expect(book.records.some(row => row.period === '2026')).toBe(false);
  expect(book.seasons.some(row => row.year === 2026)).toBe(false);
  expect(book.records.flatMap(row => row.ranking || []).some(row => /sezon=2026/.test(row.sourceUrl || ''))).toBe(false);
  expect(JSON.stringify(mlpnBookData)).toBe(original);
});
