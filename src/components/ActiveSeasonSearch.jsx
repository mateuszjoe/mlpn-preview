import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, Shield, UserRound, X } from 'lucide-react';
import { fetchActiveSeasonDirectory } from '../services/activeSeasonDirectory';
import { searchActiveSeasonDirectory } from '../lib/activeSeasonSearch';
import { withAppBasePath } from '../lib/appPaths';
import './ActiveSeasonSearch.css';

const PAGE_SIZE = 20;
const leagueNames = { '1st': 'I Liga', '2nd': 'II Liga', '3rd': 'III Liga' };
const ordinaryClick = event => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
export function activeSearchResultHref(item) {
  return withAppBasePath(`/${item.type === 'player' ? 'zawodnik' : 'druzyna'}/${encodeURIComponent(item.type === 'player' ? item.id : item.name)}?sezon=${item.season}`);
}

export default function ActiveSeasonSearch({ activeSeason, darkMode = false, onSelect, className = '', variant = 'header', compactOnMobile = false }) {
  const listId = useId();
  const container = useRef(null);
  const input = useRef(null);
  const trigger = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [directory, setDirectory] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const year = Number(activeSeason);
  const hasQuery = query.trim().length >= 2;

  useEffect(() => {
    if (mobileOpen) input.current?.focus({ preventScroll: true });
  }, [mobileOpen]);
  useEffect(() => { setDirectory(null); setActiveIndex(-1); setError(false); }, [year]);
  useEffect(() => {
    if (!open || !hasQuery || !year || directory?.season === year) return undefined;
    let cancelled = false;
    setLoading(true); setError(false);
    const timer = setTimeout(() => {
      fetchActiveSeasonDirectory(year).then(result => {
        if (!cancelled) setDirectory(result);
      }).catch(() => { if (!cancelled) setError(true); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [year, directory, open, hasQuery, retry]);
  useEffect(() => {
    if (!open && !mobileOpen) return undefined;
    const outside = event => {
      if (!container.current?.contains(event.target)) { setOpen(false); setMobileOpen(false); setActiveIndex(-1); }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, mobileOpen]);
  const matches = useMemo(() => searchActiveSeasonDirectory(directory?.season === year ? directory : null, query), [directory, year, query]);
  const visible = matches.slice(0, limit);
  const expanded = open && hasQuery;

  useEffect(() => {
    if (activeIndex >= 0 && expanded) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, expanded, listId]);

  const close = (restoreFocus = false) => {
    if (restoreFocus) (mobileOpen ? trigger : input).current?.focus({ preventScroll: true });
    setOpen(false); setMobileOpen(false); setActiveIndex(-1);
  };
  const select = (event, item) => {
    if (!ordinaryClick(event)) return;
    if (onSelect) { event.preventDefault(); onSelect({ ...item, href: activeSearchResultHref(item) }); }
    setQuery(''); close(mobileOpen);
  };
  const onKeyDown = event => {
    if (event.nativeEvent?.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true);
      if (visible.length) setActiveIndex(index => event.key === 'ArrowDown'
        ? (index + 1) % visible.length : (index <= 0 ? visible.length - 1 : index - 1));
    } else if (event.key === 'Enter' && expanded && visible.length) {
      event.preventDefault();
      document.getElementById(`${listId}-${Math.max(0, activeIndex)}`)?.click();
    }
  };

  return <div ref={container} className={`mlpn-active-search${darkMode ? ' is-dark' : ''}${variant === 'surface' ? ' is-surface' : ''}${compactOnMobile ? ' is-mobile-compact' : ''}${mobileOpen ? ' is-mobile-open' : ''} ${className}`}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    }}>
    {compactOnMobile && <button ref={trigger} type="button" className="mlpn-active-search__toggle"
      aria-label="Szukaj zawodnika lub drużyny" aria-expanded={mobileOpen} aria-controls={`${listId}-content`}
      onClick={() => { setMobileOpen(true); setOpen(true); }}><Search size={19} aria-hidden="true" /></button>}
    <div id={`${listId}-content`} className="mlpn-active-search__content">
    <div className="mlpn-active-search__field">
      <Search size={17} aria-hidden="true" />
      <input ref={input} type="search" role="combobox" autoComplete="off" spellCheck={false}
        aria-label="Szukaj zawodnika lub drużyny" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && activeIndex >= 0 && visible[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        placeholder="Zawodnik lub drużyna" value={query}
        onChange={event => { setQuery(event.target.value); setOpen(true); setActiveIndex(-1); setLimit(PAGE_SIZE); }}
        onFocus={() => setOpen(true)} onKeyDown={onKeyDown} />
      {query && <button type="button" className="mlpn-active-search__clear" aria-label="Wyczyść wyszukiwanie"
        onClick={() => { setQuery(''); setOpen(false); setActiveIndex(-1); input.current?.focus(); }}><X size={15} aria-hidden="true" /></button>}
      {compactOnMobile && <button type="button" className="mlpn-active-search__close" aria-label="Zamknij wyszukiwanie"
        onClick={() => close(true)}><X size={19} aria-hidden="true" /></button>}
    </div>
    {expanded && <div className="mlpn-active-search__panel">
      <div className="mlpn-active-search__heading">{year ? `Sezon ${year}` : 'Aktualny sezon'}<span aria-live="polite">{matches.length ? `${matches.length} wyników` : ''}</span></div>
      {(!year || loading) && <p className="mlpn-active-search__status" role="status">Szukam…</p>}
      {error && !loading && <div className="mlpn-active-search__status" role="status">Nie udało się wczytać wyników.
        <button type="button" onClick={() => setRetry(value => value + 1)}>Spróbuj ponownie</button></div>}
      {!loading && !error && directory?.season === year && !matches.length && <p className="mlpn-active-search__status" role="status">Brak wyników w aktualnym sezonie.</p>}
      <ul id={listId} role="listbox" aria-label="Wyniki wyszukiwania" className="mlpn-active-search__results">
        {visible.map((item, index) => <li key={`${item.type}:${item.id}`} role="presentation">
          <a id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex}
            href={activeSearchResultHref(item)} className="mlpn-active-search__result"
            onMouseMove={() => setActiveIndex(index)} onClick={event => select(event, item)}>
            {item.type === 'team' ? <Shield size={19} aria-hidden="true" /> : <UserRound size={19} aria-hidden="true" />}
            <span><strong>{item.name}</strong><small>{item.type === 'team'
              ? `Drużyna · ${leagueNames[item.leagueCode] || item.leagueCode}`
              : item.teams.map(team => team.teamName).join(' · ')}</small></span>
          </a>
        </li>)}
      </ul>
      {!loading && matches.length > limit && <button type="button" className="mlpn-active-search__more"
        onClick={() => setLimit(value => value + PAGE_SIZE)}>Pokaż kolejne wyniki</button>}
    </div>}
    </div>
  </div>;
}
