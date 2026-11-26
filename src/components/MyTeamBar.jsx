import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { withAppBasePath } from '../lib/appPaths';
import { nextTeamMatch, teamMatchOpponent, teamMatchWhen } from '../lib/myTeam';
import { IS_SIMULATION, simulationNow } from '../lib/reviewSimulation';
import { resolvePreferredTeamLogo } from '../lib/teamLogos';
import './MyTeamBar.css';

const follow = (event, callback, value) => {
  if (!callback || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  callback(value);
};

function TeamCrest({ team }) {
  const logo = resolvePreferredTeamLogo(team.name, team.logoUrl);
  const [failedSource, setFailedSource] = useState(null);
  return <span className="mlpn-my-team__crest" aria-hidden="true">
    {logo && logo !== failedSource
      ? <img src={logo} alt="" onError={() => setFailedSource(logo)} />
      : <Shield size={24} className="mlpn-my-team__symbol" />}
  </span>;
}

export default function MyTeamBar({ teams = [], fixtures = [], teamId, season, onOpenMatch, onOpenTeam, darkMode = false, loading = false, error = '', now }) {
  const [clock, setClock] = useState(simulationNow);
  const currentTime = now || clock;
  const selectedTeam = teams.find(team => String(team.id) === String(teamId));
  const nextMatch = nextTeamMatch(fixtures, selectedTeam, season, currentTime);

  useEffect(() => {
    if (now || IS_SIMULATION) return undefined;
    const update = () => setClock(simulationNow());
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [now]);

  return <div className={`mlpn-my-team${selectedTeam ? ' has-team' : ''}${darkMode ? ' is-dark' : ''}`} aria-label="Twoja drużyna">
    <div className="mlpn-my-team__summary">
      {selectedTeam ? <>
        <a className="mlpn-my-team__name" href={withAppBasePath(`/druzyna/${encodeURIComponent(selectedTeam.name)}${season ? `?sezon=${season}` : ''}`)}
          title={`Twoja drużyna: ${selectedTeam.name}`} aria-label={`Twoja drużyna: ${selectedTeam.name}`} onClick={event => follow(event, onOpenTeam, selectedTeam.name)}>
          <TeamCrest key={selectedTeam.id} team={selectedTeam} /><span className="mlpn-my-team__team-name">{selectedTeam.name}</span>
        </a>
        {loading ? <span className="mlpn-my-team__muted">Ładowanie terminarza…</span> : nextMatch ?
          <a className="mlpn-my-team__match" href={withAppBasePath(`/mecz/${encodeURIComponent(nextMatch.id)}${season ? `?sezon=${season}` : ''}`)}
            aria-label={`${nextMatch.status === 'live' ? 'Mecz na żywo' : 'Najbliższy mecz'}: ${selectedTeam.name} z ${teamMatchOpponent(nextMatch, selectedTeam)}, ${teamMatchWhen(nextMatch, currentTime)}`}
            title={`${selectedTeam.name} z ${teamMatchOpponent(nextMatch, selectedTeam)} · ${teamMatchWhen(nextMatch, currentTime)}`}
            onClick={event => follow(event, onOpenMatch, nextMatch.id)}>
            <span className={nextMatch.status === 'live' ? 'mlpn-my-team__live' : 'mlpn-my-team__muted mlpn-my-team__match-label'}>{nextMatch.status === 'live' ? 'LIVE' : 'Najbliższy mecz'}</span>
            <span className="mlpn-my-team__opponent">z {teamMatchOpponent(nextMatch, selectedTeam)}</span>
            <span className="mlpn-my-team__when">{teamMatchWhen(nextMatch, currentTime)}</span>
          </a> : !error && <span className="mlpn-my-team__muted">Kolejny mecz nie jest jeszcze zaplanowany.</span>}
      </> : <><Shield size={24} aria-hidden="true" className="mlpn-my-team__symbol" /><span className="mlpn-my-team__muted">Twoja drużyna</span></>}
    </div>
    {error && <span className="mlpn-my-team__error" role="alert">{error}</span>}
  </div>;
}
