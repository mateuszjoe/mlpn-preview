import { season2026Honours } from '../../data/season2026Honours';
import { champions } from '../../data/mlpnBookHistory';
import { SIMULATION_DATE } from '../../lib/reviewSimulation';

// Questions use the organiser's gala selections, rather than live or simulated stats.
const LEAGUES = { '1st': ['I ligi', 'I Liga', '1-liga'], '2nd': ['II ligi', 'II Liga', '2-liga'], '3rd': ['III ligi', 'III Liga', '3-liga'] };
const summaries = Object.values(season2026Honours);
const awardNames = [...new Set(summaries.flatMap(summary => summary.awards.map(award => award.name)))];
const clubNames = [...new Set(summaries.flatMap(summary => [summary.champion, ...summary.awards.map(award => award.team)]))];
const choices = (correct, pool) => [correct, ...[...new Set(pool)].filter(value => value !== correct).slice(0, 3)];
const categoryQuestions = {
  'Najlepszy zawodnik': 'Kto otrzymał nagrodę dla najlepszego zawodnika',
  'Najlepszy strzelec': 'Kto został najlepszym strzelcem',
  'Najlepszy asystent': 'Kto otrzymał nagrodę dla najlepszego asystenta',
  'Najlepszy bramkarz': 'Kto otrzymał nagrodę dla najlepszego bramkarza',
};

const seasonQuestions = Object.entries(season2026Honours).flatMap(([leagueId, summary]) => {
  const [league, label, slug] = LEAGUES[leagueId];
  const base = { category: `${label} · 2026`, sourceHref: `/${slug}?sezon=2026`, sourceLabel: `Podsumowanie: ${label} 2026` };
  const questions = [{
    ...base, id: `2026-${leagueId}-champion`, prompt: `Która drużyna zdobyła mistrzostwo ${league} w sezonie 2026?`,
    answer: summary.champion, options: choices(summary.champion, clubNames),
    explanation: `Mistrzem ${league} w sezonie 2026 została drużyna ${summary.champion}.`,
  }];
  summary.awards.forEach((award, index) => {
    const categoryNames = summaries.flatMap(item => item.awards.filter(candidate => candidate.category === award.category).map(candidate => candidate.name));
    questions.push({
      ...base, id: `2026-${leagueId}-award-${index}`, prompt: `${categoryQuestions[award.category]} ${league} w sezonie 2026?`,
      answer: award.name, options: choices(award.name, [...categoryNames, ...awardNames]),
      explanation: `${award.category}: ${award.name} (${award.team})${award.stat && award.stat !== 'MVP' ? ` — ${award.stat}` : ''}. To oficjalne wyróżnienie sezonu 2026.`,
    });
    if (award.category === 'Najlepszy strzelec' || award.category === 'Najlepszy asystent') {
      const value = parseInt(award.stat, 10);
      const unit = award.category === 'Najlepszy strzelec' ? 'goli' : 'asyst';
      questions.push({
        ...base, id: `2026-${leagueId}-total-${index}`,
        prompt: `Ile ${unit} ma ${award.name} w oficjalnym podsumowaniu ${league} za sezon 2026?`,
        answer: String(value), options: choices(String(value), [value - 5, value + 3, value + 8].map(String)),
        explanation: `W oficjalnym podsumowaniu sezonu 2026 ${award.name} ma ${value} ${unit}.`,
      });
    }
    if (award.category === 'Najlepszy bramkarz') {
      questions.push({
        ...base, id: `2026-${leagueId}-keeper-club`,
        prompt: `Który klub reprezentował ${award.name}, najlepszy bramkarz ${league} w sezonie 2026?`,
        answer: award.team, options: choices(award.team, clubNames),
        explanation: `${award.name} otrzymał wyróżnienie za sezon 2026 jako zawodnik drużyny ${award.team}.`,
      });
    }
  });
  summary.bestEight.forEach((player, index) => {
    const playerSource = { ...base, playerHref: `/zawodnik/${player.playerId}?sezon=2026`, playerLabel: player.name };
    questions.push({
      ...playerSource, id: `2026-${leagueId}-eight-club-${index}`,
      prompt: `Który klub reprezentuje ${player.name} w najlepszej ósemce ${league} sezonu 2026?`,
      answer: player.team, options: choices(player.team, [...summary.bestEight.map(item => item.team), ...clubNames]),
      explanation: `${player.name} znalazł się w najlepszej ósemce jako zawodnik drużyny ${player.team}.`,
    });
    questions.push({
      ...playerSource, id: `2026-${leagueId}-eight-position-${index}`,
      prompt: `Na jakiej pozycji wybrano ${player.name} do najlepszej ósemki ${league} sezonu 2026?`,
      answer: player.position, options: choices(player.position, ['Bramkarz', 'Środkowy obrońca', 'Środkowy pomocnik', 'Środkowy napastnik', 'Prawy pomocnik']),
      explanation: `Oficjalna ósemka: ${player.name} — ${player.position.toLocaleLowerCase('pl')}.`,
    });
  });
  return questions;
});

const historyClubs = [...new Set(champions.flatMap(row => [row.gold, row.silver, row.bronze]))];
const historyQuestions = champions.flatMap(row => ['gold', 'silver', 'bronze'].map((medal, index) => ({
  id: `history-${row.year}-${medal}`,
  category: `Historia · ${row.year}`,
  prompt: `Która drużyna zajęła ${index + 1}. miejsce w I lidze w sezonie ${row.year}?`,
  answer: row[medal], options: choices(row[medal], historyClubs),
  explanation: `Podium I ligi ${row.year}: 1. ${row.gold}, 2. ${row.silver}, 3. ${row.bronze}.`,
  sourceHref: `/1-liga/tabela?sezon=${row.year}`, sourceLabel: `Tabela I ligi ${row.year}`,
})));

export function quizQuestionsAtDate(date) {
  if (!date) return [...seasonQuestions, ...historyQuestions];
  const year = Number(date.slice(0, 4));
  // Gala awards and current-year podiums are still unknown during the season.
  const availableHistory = champions.filter(row => row.year < year).sort((a, b) => a.year - b.year);
  const previousYear = availableHistory[availableHistory.length - 1]?.year;
  const teams = [...new Set(availableHistory.flatMap(row => [row.gold, row.silver, row.bronze]))];
  const records = teams.flatMap((team, index) => {
    const podium = availableHistory.filter(row => [row.gold, row.silver, row.bronze].includes(team));
    const firstYear = podium[0].year;
    return [{
      id: `history-${previousYear}-medal-count-${index}`, category: `Historia · do ${previousYear}`,
      prompt: `Ile miejsc na podium I ligi zdobyła drużyna ${team} do końca sezonu ${previousYear}?`,
      answer: String(podium.length), options: choices(String(podium.length), [1, 2, 3, 5, 7, 10, 15, 20].map(String)),
      explanation: `${team}: ${podium.length} miejsc na podium I ligi w sezonach ${podium.map(row => row.year).join(', ')}.`,
      sourceHref: `/1-liga/tabela?sezon=${firstYear}`, sourceLabel: `Pierwsze podium: I liga ${firstYear}`,
    }, {
      id: `history-${previousYear}-first-podium-${index}`, category: `Historia · do ${previousYear}`,
      prompt: `W którym roku drużyna ${team} po raz pierwszy znalazła się na podium I ligi MLPN?`,
      answer: String(firstYear), options: choices(String(firstYear), availableHistory.map(row => String(row.year))),
      explanation: `Pierwsze miejsce na podium I ligi drużyna ${team} zdobyła w sezonie ${firstYear}.`,
      sourceHref: `/1-liga/tabela?sezon=${firstYear}`, sourceLabel: `Tabela I ligi ${firstYear}`,
    }];
  });
  return [...historyQuestions.filter(question => Number(question.id.split('-')[1]) < year), ...records];
}

export const quizQuestions = quizQuestionsAtDate(SIMULATION_DATE);
