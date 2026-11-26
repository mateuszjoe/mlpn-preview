import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { withAppBasePath } from '../lib/appPaths';
import { getMatchTimeline, formatTimelineDate, publicMatchDate, publicMatchTime } from '../lib/matchTimeline';
import { defaultMatchHref, defaultTeamHref, followTimelineLink, isLiveMatch, leagueName, matchScore, TimelineCrest, TimelineMatchRow, TimelinePreview, useTimelineClock } from './MatchTimelineParts';
import './MatchTimeline.css';

export default function HomeMatchTimeline({ fixtures = [], season, darkMode = false, now, onOpenTeam, renderMatchDetails, matchHref, teamHref, getTeamLogo, onOpenSchedule, scheduleHref }) {
  const clock = useTimelineClock(now);
  const timeline = useMemo(() => getMatchTimeline(fixtures, { now: clock, season }), [fixtures, clock, season]);
  const [previewId, setPreviewId] = useState(null);
  const preview = previewId === null ? null : fixtures.find(match => String(match.id) === String(previewId));
  const featured = timeline.featured;
  const upcoming = timeline.next.slice(0, 5);
  const previewMatch = renderMatchDetails ? match => setPreviewId(match.id) : undefined;
  const href = scheduleHref || withAppBasePath(`/harmonogram${season ? `?sezon=${season}` : ''}`);
  const date = featured && publicMatchDate(featured);
  const time = featured && publicMatchTime(featured);
  const live = isLiveMatch(featured);

  return <section className="home-match-timeline" aria-labelledby="home-match-timeline-heading">
    <header className="home-match-timeline__heading">
      <h2 id="home-match-timeline-heading">Najbliższe mecze</h2>
      <a href={href} onClick={event => followTimelineLink(event, onOpenSchedule)}>Pełny harmonogram <ArrowRight size={17} aria-hidden="true" /></a>
    </header>
    {featured ? <div className="home-match-timeline__content">
      <div className="home-match-timeline__featured">
        <div className="home-match-timeline__featured-heading"><span className={live ? 'match-timeline__live' : 'home-match-timeline__label'}>{live ? 'Na żywo' : 'Najbliższy mecz'}</span><span className="match-timeline__meta">{leagueName(featured.league)}{featured.round ? ` · Kolejka ${featured.round}` : ''}</span></div>
        <p className="home-match-timeline__date">{date ? formatTimelineDate(date) : 'Termin wkrótce'}</p>
        <div className="home-match-timeline__match">
          {[['home', featured.home], ['away', featured.away]].map(([side, name], index) => <React.Fragment key={side}>
            {index === 1 && <div className="home-match-timeline__middle"><strong>{live ? matchScore(featured) : time || '–:–'}</strong><span>{live ? 'W trakcie' : 'Początek'}</span></div>}
            <a className="home-match-timeline__team" href={teamHref?.(name) || defaultTeamHref(name, season)} onClick={event => followTimelineLink(event, onOpenTeam, name)}>
              <TimelineCrest name={name} source={featured[`${side}LogoUrl`]} getTeamLogo={getTeamLogo} /><span>{name}</span>
            </a>
          </React.Fragment>)}
        </div>
        <a className="home-match-timeline__details" href={matchHref?.(featured) || defaultMatchHref(featured, season)} onClick={event => followTimelineLink(event, previewMatch, featured)}>Szczegóły meczu <ArrowRight size={17} aria-hidden="true" /></a>
      </div>
      <div className="home-match-timeline__next"><h3>Kolejne spotkania</h3>{upcoming.length ? <div className="match-timeline__list">{upcoming.map(match => <TimelineMatchRow key={match.id} match={match} season={season} showDate onPreview={previewMatch} matchHref={matchHref} getTeamLogo={getTeamLogo} />)}</div> : <p className="match-timeline__empty">Brak kolejnych zaplanowanych spotkań.</p>}</div>
    </div> : <p className="match-timeline__empty">Brak najbliższych spotkań z ustalonym terminem.</p>}
    {timeline.undated.length > 0 && <footer className="home-match-timeline__footer"><span>Termin nieustalony: {timeline.undated.length}</span></footer>}
    <TimelinePreview match={preview} darkMode={darkMode} renderMatchDetails={renderMatchDetails} onClose={() => setPreviewId(null)} />
  </section>;
}
