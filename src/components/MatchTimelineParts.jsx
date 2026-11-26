import React, { useEffect, useState } from 'react';
import { ChevronRight, Shield } from 'lucide-react';
import MatchDetailsDialog from './MatchDetailsDialog';
import { withAppBasePath } from '../lib/appPaths';
import { resolvePreferredTeamLogo } from '../lib/teamLogos';
import { IS_SIMULATION, simulationNow } from '../lib/reviewSimulation';
import { formatTimelineDate, publicMatchDate, publicMatchTime } from '../lib/matchTimeline';

export function followTimelineLink(event, callback, value) {
  if (!callback || event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  callback(value);
}

export function useTimelineClock(now) {
  const [clock, setClock] = useState(simulationNow);
  useEffect(() => {
    if (now || IS_SIMULATION) return undefined;
    const update = () => setClock(simulationNow());
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [now]);
  return now || clock;
}

export const defaultMatchHref = (match, season) => withAppBasePath(`/mecz/${encodeURIComponent(match.id)}${season ? `?sezon=${season}` : ''}`);
export const defaultTeamHref = (name, season) => withAppBasePath(`/druzyna/${encodeURIComponent(name)}${season ? `?sezon=${season}` : ''}`);
export const leagueName = league => ({ 1: 'I Liga', 2: 'II Liga', 3: 'III Liga', '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga', '1-liga': 'I Liga', '2-liga': 'II Liga', '3-liga': 'III Liga' }[league] || league || '');
export const isLiveMatch = match => String(match?.status || '').toLowerCase() === 'live';
export const isMissingMatchResult = match => match?.resultConfirmed === false && ['played', 'completed', 'finished'].includes(String(match?.status || '').toLowerCase());
export const hasMatchResult = match => !isMissingMatchResult(match) && (isLiveMatch(match) || ['played', 'completed', 'finished', 'walkover', 'walkover_home', 'walkover_away'].includes(String(match?.status || '').toLowerCase()) || Boolean(match?.played || match?.resultConfirmed));

export function TimelineCrest({ name, source, getTeamLogo }) {
  const logo = resolvePreferredTeamLogo(name, getTeamLogo?.(name) || source);
  const [failed, setFailed] = useState(null);
  return <span className="match-timeline__crest" aria-hidden="true">{logo && logo !== failed
    ? <img src={logo} alt="" onError={() => setFailed(logo)} />
    : <Shield size={28} />}</span>;
}

export function matchScore(match) {
  const home = match.homeGoals ?? match.homeScore;
  const away = match.awayGoals ?? match.awayScore;
  return `${home ?? '–'} : ${away ?? '–'}`;
}

export function TimelineMatchRow({ match, season, showDate = false, onPreview, matchHref, getTeamLogo }) {
  const date = publicMatchDate(match);
  const time = publicMatchTime(match);
  const live = isLiveMatch(match);
  const result = hasMatchResult(match);
  const label = `${match.home} – ${match.away}, ${date ? formatTimelineDate(date) : 'Termin wkrótce'}${time ? `, ${time}` : ''}`;
  return <a className={`match-timeline__row${live ? ' is-live' : ''}`} href={matchHref?.(match) || defaultMatchHref(match, season)}
    aria-label={`Szczegóły meczu: ${label}`} onClick={event => followTimelineLink(event, onPreview, match)}>
    <span className="match-timeline__kickoff">
      {showDate && <span className="match-timeline__short-date">{date ? formatTimelineDate(date, { short: true }) : 'Wkrótce'}</span>}
      {live ? <span className="match-timeline__live">LIVE</span> : <strong>{time || '–:–'}</strong>}
    </span>
    <span className="match-timeline__fixture">
      <span className="match-timeline__meta">{leagueName(match.league)}{match.round ? ` · Kolejka ${match.round}` : ''}</span>
      <span className="match-timeline__row-team"><TimelineCrest name={match.home} source={match.homeLogoUrl} getTeamLogo={getTeamLogo} /><span>{match.home}</span></span>
      <span className="match-timeline__row-team"><TimelineCrest name={match.away} source={match.awayLogoUrl} getTeamLogo={getTeamLogo} /><span>{match.away}</span></span>
    </span>
    <span className="match-timeline__row-end">{result ? <strong className="match-timeline__row-score">{matchScore(match)}</strong> : isMissingMatchResult(match) ? <span className="match-timeline__missing-result">Brak wyniku</span> : <ChevronRight size={18} aria-hidden="true" />}</span>
  </a>;
}

export function TimelinePreview({ match, darkMode, renderMatchDetails, onClose }) {
  if (!match || !renderMatchDetails) return null;
  return <MatchDetailsDialog darkMode={darkMode} onClose={onClose}>{renderMatchDetails(match, onClose)}</MatchDetailsDialog>;
}
