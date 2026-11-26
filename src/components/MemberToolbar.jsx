import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useMember } from '../contexts/MemberContext';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';
import { fetchAllMatches } from '../services/supabaseQueries';
import ActiveSeasonSearch from './ActiveSeasonSearch';
import MyTeamBar from './MyTeamBar';
import './MemberToolbar.css';

export default function MemberToolbar({ activeSeason, viewedSeason, fixtures, darkMode, onOpenAccount, onSearchSelect, onOpenTeam, onOpenMatch }) {
  const member = useMember();
  const [directory, setDirectory] = useState(null);
  const [extraFixtures, setExtraFixtures] = useState(null);
  const [directoryError, setDirectoryError] = useState('');
  const [fixtureError, setFixtureError] = useState('');
  const [retry, setRetry] = useState(0);
  const isCurrentView = Number(activeSeason) === Number(viewedSeason);

  useEffect(() => {
    if (!member.user || !activeSeason) return undefined;
    let cancelled = false;
    setDirectory(null); setDirectoryError('');
    fetchActiveSeasonDirectory(activeSeason).then(value => { if (!cancelled) setDirectory(value); })
      .catch(() => { if (!cancelled) setDirectoryError('Nie udało się pobrać drużyn.'); });
    return () => { cancelled = true; };
  }, [member.user?.id, activeSeason, retry]);

  useEffect(() => {
    setExtraFixtures(null); setFixtureError('');
    if (!member.user || !activeSeason || isCurrentView) return undefined;
    let cancelled = false, pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        const data = await fetchAllMatches(activeSeason);
        if (!cancelled) { setExtraFixtures({ season: activeSeason, fixtures: data.fixtures }); setFixtureError(''); }
      } catch { if (!cancelled) setFixtureError('Nie udało się odświeżyć terminarza.'); }
      finally { pending = false; }
    };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [member.user?.id, activeSeason, isCurrentView, retry]);

  const activeDirectory = Number(directory?.season) === Number(activeSeason) ? directory : null;
  const activeFixtures = isCurrentView ? fixtures : (Number(extraFixtures?.season) === Number(activeSeason) ? extraFixtures?.fixtures : null);
  const loadError = directoryError || fixtureError;

  return <div className={`mlpn-member-toolbar${darkMode ? ' is-dark' : ''}`}>
    <div className="mlpn-member-toolbar-team">
      {member.user ? <>
        <MyTeamBar teams={activeDirectory?.teams || []} fixtures={activeFixtures || []} season={activeSeason}
          teamId={member.teamId} darkMode={darkMode} saving={member.saving}
          loading={!loadError && (!activeDirectory || !activeFixtures)} error={loadError || member.saveError}
          onTeamChange={id => { if (id === null || activeDirectory?.teams.some(team => team.id === id)) member.saveTeam(id); }}
          onOpenTeam={onOpenTeam} onOpenMatch={onOpenMatch} />
        {loadError && <button type="button" className="mlpn-member-toolbar-retry" onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button>}
      </> : <button type="button" className="mlpn-member-toolbar-choose" onClick={onOpenAccount}>
        <Shield size={16} aria-hidden="true" /> Twoja drużyna
      </button>}
    </div>
    <ActiveSeasonSearch activeSeason={activeSeason} darkMode={darkMode} onSelect={onSearchSelect} variant="surface" />
  </div>;
}
