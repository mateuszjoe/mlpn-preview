import { withAppBasePath } from '../lib/appPaths';
import React from 'react';
import './MatchParticipants.css';

export function PlayerProfileLink({ player, openPlayer, playerHref, className, children, title }) {
  if (!player.playerId) return <span className={className} title={title}>{children}</span>;
  return <a
    className={className}
    title={title}
    aria-label={player.playerName}
    href={withAppBasePath(playerHref(player.playerId))}
    onClick={event => {
      if (!openPlayer || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openPlayer(player.playerId);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }}
  >{children}</a>;
}

function EventIcons({ player }) {
  const icons = [
    ['goals', '⚽', 'Bramki'],
    ['assists', '👟', 'Asysty'],
    ['yellows', '🟨', 'Żółte kartki'],
    ['reds', '🟥', 'Czerwone kartki'],
    ['ownGoals', '⚽↩', 'Bramki samobójcze'],
  ];
  return <div className="match-participants__events">
    {icons.map(([key, icon, label]) => player[key] > 0 && <span
      key={key}
      aria-label={`${label}: ${player[key]}`}
      title={`${label}: ${player[key]}${key === 'goals' && player.penalties ? `, w tym z karnych: ${player.penalties}` : ''}`}
      className="match-participants__event"
    >
      <span aria-hidden="true">{icon}{player[key] > 1 ? `×${player[key]}` : ''}{key === 'goals' && player.penalties > 0 && <small> ({player.penalties} k.)</small>}</span>
    </span>)}
  </div>;
}

function shortName(name) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first.charAt(0)}. ${rest.join(' ')}` : first;
}

export default function MatchParticipants({ participants, homeName, awayName, darkMode, openPlayer, playerHref }) {
  return <div className={`match-participants${darkMode ? ' match-participants--dark' : ''}`}>
    {[['home', homeName], ['away', awayName]].map(([side, name]) => <section key={side} className="match-participants__team" aria-label={name}>
      <h3 className="match-participants__heading" title={name}>{name}</h3>
      {participants[side].length === 0
        ? <p className="match-participants__empty">Brak danych o zawodnikach.</p>
        : <ul className="match-participants__list">
          {participants[side].map(player => <li key={player.key} className="match-participants__row">
            <PlayerProfileLink player={player} openPlayer={openPlayer} playerHref={playerHref} className="match-participants__name" title={player.playerName}>
              {player.number != null && `${player.number}. `}
              <span className="match-participants__short-name">{shortName(player.playerName)}</span>
              <span className="match-participants__full-name">{player.playerName}</span>
            </PlayerProfileLink>
            <EventIcons player={player} />
          </li>)}
        </ul>}
    </section>)}
  </div>;
}
