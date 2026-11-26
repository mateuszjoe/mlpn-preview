// The book is an editorial snapshot. During the October simulation its archive
// uses completed seasons only, rather than displaying November's final totals.
const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
const rank = rows => {
  let position = 0;
  return [...rows].sort((a, b) => b.value - a.value || a.holder.localeCompare(b.holder, 'pl'))
    .map((row, index, sorted) => {
      if (!index || row.value !== sorted[index - 1].value) position = index + 1;
      return { ...row, rank: position };
    }).filter(row => row.rank <= 5);
};
function archiveRecord(base, entries) {
  const ranking = rank(entries);
  if (!ranking.length) return null;
  const top = ranking[0];
  return { ...base, ...top, ranking, period: 'history', season: top.season || null,
    sourceUrl: top.sourceUrl, leagueCode: top.leagueCode || null,
    scope: 'Zakończone sezony · 2003–2025', sourceLabel: 'Archiwum MLPN do sezonu 2025',
    sourceNote: 'Zestawienie zachowanych danych zakończonych sezonów do 2025 roku.',
  };
}
const entryYear = entry => Number(entry.season || String(entry.sourceUrl || '').match(/sezon=(\d{4})/)?.[1]
  || String(entry.detail || '').match(/\b(20\d{2})\b/)?.[1]);

export function buildSimulationBook(source) {
  const champions = source.champions.filter(row => row.year < 2026);
  const medalMap = new Map();
  for (const podium of champions) for (const medal of ['gold', 'silver', 'bronze']) {
    const team = podium[medal];
    if (!medalMap.has(team)) medalMap.set(team, { team, gold: 0, silver: 0, bronze: 0, total: 0, years: [], medalYears: [] });
    const row = medalMap.get(team);
    row[medal]++; row.total++;
    row.medalYears.push({ year: podium.year, medal });
    if (medal === 'gold') row.years.push(podium.year);
  }
  const medals = [...medalMap.values()];
  const clubs = source.clubs.map(club => {
    const seasonRows = club.seasonRows.filter(row => row.year < 2026);
    const years = [...new Set(seasonRows.map(row => row.year))].sort();
    return { ...club, seasonRows, years, seasons: years.length, firstYear: years[0], lastYear: years.at(-1),
      goalsFor: sum(seasonRows, 'goalsFor'), goalsAgainst: sum(seasonRows, 'goalsAgainst'),
      sourceNames: [...new Set(seasonRows.map(row => row.sourceName).filter(Boolean))],
    };
  }).filter(club => club.seasons);
  function streak(team, goldOnly) {
    let best = 0, current = 0, start, bestStart, bestEnd, previous;
    for (const podium of [...champions].sort((a, b) => a.year - b.year)) {
      const present = goldOnly ? podium.gold === team : [podium.gold, podium.silver, podium.bronze].includes(team);
      current = present ? (previous === podium.year - 1 ? current + 1 : 1) : 0;
      if (current === 1) start = podium.year;
      if (current > best) { best = current; bestStart = start; bestEnd = podium.year; }
      previous = podium.year;
    }
    return { holder: team, value: best, detail: `${bestStart}–${bestEnd}` };
  }
  const records = source.records.filter(record => record.period === 'history').map(record => {
    let entries;
    if (record.id === 'history-titles') entries = medals.filter(row => row.gold).map(row => ({ holder: row.team, value: row.gold, detail: row.years.join(', ') }));
    else if (record.id === 'history-medals') entries = medals.map(row => ({ holder: row.team, value: row.total, detail: `${row.gold} złotych · ${row.silver} srebrnych · ${row.bronze} brązowych` }));
    else if (record.id === 'history-consecutive-titles' || record.id === 'history-consecutive-medals') entries = medals.map(row => streak(row.team, record.id === 'history-consecutive-titles')).filter(row => row.value);
    else if (record.id === 'all-time-club-goals') entries = clubs.map(row => ({ holder: row.team, value: row.goalsFor, detail: `${row.firstYear}–${row.lastYear} · ${row.seasons} sezonów` }));
    else if (record.id === 'all-time-club-seasons') entries = clubs.map(row => ({ holder: row.team, value: row.seasons, detail: row.years.join(', ') }));
    else if (record.id === 'all-time-team-season-goals' || record.id === 'all-time-team-season-balance') entries = clubs.flatMap(club => club.seasonRows.map(row => ({ holder: club.team, season: row.year,
      value: record.id === 'all-time-team-season-goals' ? row.goalsFor : row.goalsFor - row.goalsAgainst,
      detail: `${row.league} liga · ${row.year} · ${row.goalsFor}:${row.goalsAgainst}`,
    })));
    else if (record.id.startsWith('archive-') || record.id.startsWith('player-historical-')) entries = (record.ranking || []).filter(row => entryYear(row) && entryYear(row) < 2026);
    else if (record.id === 'player-career-goals') return record;
    else return null;
    return archiveRecord(record, entries);
  }).filter(Boolean);
  return { ...source, asOf: '2025-12-31', champions, medals, clubs, records,
    stories: source.stories.map(story => story.id === 'starszaki' ? { ...story,
      text: 'Pięć kolejnych mistrzostw w latach 2021–2025, sześć w całej historii i siedem sezonów z rzędu na podium w latach 2019–2025.',
    } : story),
    seasons: source.seasons.filter(row => row.year < 2026),
    methodology: [{ title: 'Zakres symulacji', text: 'Księga obejmuje tutaj zakończone sezony do 2025 roku. Bieżące wyniki sezonu 2026 są dostępne w tabelach i statystykach lig.' }],
  };
}
