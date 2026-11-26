import React, { useEffect, useId, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { getMatchTimeline, getTimelineWindow, formatTimelineDate, shiftTimelineDate } from '../lib/matchTimeline';
import { leagueName, TimelineMatchRow, TimelinePreview, useTimelineClock } from './MatchTimelineParts';
import './MatchTimeline.css';

export default function MatchSchedulePage({ fixtures = [], season, darkMode = false, now, initialStartDate, renderMatchDetails, matchHref, getTeamLogo }) {
  const clock = useTimelineClock(now);
  const timeline = useMemo(() => getMatchTimeline(fixtures, { now: clock, season }), [fixtures, clock, season]);
  const [chosenDate, setChosenDate] = useState(initialStartDate || '');
  const [league, setLeague] = useState('all');
  const [previewId, setPreviewId] = useState(null);
  const dateId = useId();
  const leagueId = useId();
  const startDate = chosenDate || timeline.startDate;
  const window = useMemo(() => getTimelineWindow(fixtures, { startDate, days: 5, league, season, now: clock }), [fixtures, startDate, league, season, clock]);
  const leagues = [...new Set(fixtures.filter(match => !season || match.season == null || String(match.season) === String(season)).map(match => match.league).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pl', { numeric: true }));
  const preview = previewId === null ? null : fixtures.find(match => String(match.id) === String(previewId));
  const previewMatch = renderMatchDetails ? match => setPreviewId(match.id) : undefined;

  useEffect(() => { setChosenDate(initialStartDate || ''); }, [season, initialStartDate]);

  return <section className={`match-schedule${darkMode ? ' is-dark' : ''}`} aria-labelledby="match-schedule-heading">
    <header className="match-schedule__heading"><div><span>MLPN{season ? ` · ${season}` : ''}</span><h1 id="match-schedule-heading">Harmonogram spotkań</h1></div><CalendarDays size={30} aria-hidden="true" /></header>
    <div className="match-schedule__filters">
      <div className="match-schedule__date-field"><label htmlFor={dateId}>Od dnia</label><input id={dateId} type="date" value={startDate || ''} onChange={event => { if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setChosenDate(event.target.value); }} /></div>
      <div className="match-schedule__league-field"><label htmlFor={leagueId}>Liga</label><select id={leagueId} value={league} onChange={event => setLeague(event.target.value)}><option value="all">Wszystkie ligi</option>{leagues.map(value => <option value={value} key={value}>{leagueName(value)}</option>)}</select></div>
      <button className="match-schedule__nearest" type="button" onClick={() => { setChosenDate(''); setLeague('all'); }}>Najbliższe mecze</button>
    </div>
    <nav className="match-schedule__range" aria-label="Zakres harmonogramu"><button type="button" aria-label="Poprzednie 5 dni" onClick={() => setChosenDate(shiftTimelineDate(startDate, -5))}><ChevronLeft size={21} aria-hidden="true" /></button><p>{formatTimelineDate(startDate, { short: true })}<span> — </span>{formatTimelineDate(shiftTimelineDate(startDate, 4), { short: true })}</p><button type="button" aria-label="Następne 5 dni" onClick={() => setChosenDate(shiftTimelineDate(startDate, 5))}><ChevronRight size={21} aria-hidden="true" /></button></nav>
    <div className="match-schedule__days">{window.days.map(day => <section className="match-schedule__day" key={day.date} aria-label={formatTimelineDate(day.date)}><h2>{formatTimelineDate(day.date)}<span>{day.matches.length}</span></h2>{day.matches.length ? <div className="match-timeline__list">{day.matches.map(match => <TimelineMatchRow key={match.id} match={match} season={season} onPreview={previewMatch} matchHref={matchHref} getTeamLogo={getTeamLogo} />)}</div> : <p className="match-timeline__empty">Brak spotkań.</p>}</section>)}</div>
    {window.undated.length > 0 && <section className="match-schedule__day match-schedule__undated"><h2>Termin wkrótce<span>{window.undated.length}</span></h2><div className="match-timeline__list">{window.undated.map(match => <TimelineMatchRow key={match.id} match={match} season={season} onPreview={previewMatch} matchHref={matchHref} getTeamLogo={getTeamLogo} />)}</div></section>}
    <TimelinePreview match={preview} darkMode={darkMode} renderMatchDetails={renderMatchDetails} onClose={() => setPreviewId(null)} />
  </section>;
}
