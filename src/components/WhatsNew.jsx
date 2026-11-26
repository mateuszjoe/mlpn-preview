import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, Gamepad2, LayoutDashboard, LogIn, Search, Shield } from 'lucide-react';
import MatchDetailsDialog from './MatchDetailsDialog';
import './WhatsNew.css';

export const WHATS_NEW_VERSION = '2026-11-remaster-games';
export const WHATS_NEW_STORAGE_KEY = 'mlpn-preview:whats-new:seen';

const features = [
  { Icon: Gamepad2, title: 'Typer, Quiz MLPN i Fantasy liga', text: 'Typuj wyniki 1X2, odpowiadaj na czas i układaj własną ósemkę.' },
  { Icon: BookOpen, title: 'Księga MLPN', text: 'Historia ligi, rekordy, mistrzowie i statystyki z poprzednich sezonów.' },
  { Icon: LogIn, title: 'Logowanie przez Google i Facebooka', text: 'Zaloguj się i ustaw swój profil: nazwę, zdjęcie oraz drużynę.' },
  { Icon: Shield, title: 'Twoja drużyna i najbliższy mecz', text: 'Rywal, dzień i godzina spotkania — zawsze pod ręką, na górze strony.' },
  { Icon: LayoutDashboard, title: 'Odświeżona strona główna', text: 'Nowy wygląd, najbliższy mecz i krótka lista kolejnych spotkań.' },
  { Icon: CalendarDays, title: 'Harmonogram według dat', text: 'Mecze wszystkich lig w kolejności rozegrania, niezależnie od kolejki.' },
  { Icon: Search, title: 'Szybkie wyszukiwanie', text: 'Znajdź zawodnika lub drużynę z aktualnego sezonu za pomocą lupki.' },
];

function hasSeen(version) {
  return ['localStorage', 'sessionStorage'].some(storage => {
    try { return window[storage].getItem(WHATS_NEW_STORAGE_KEY) === version; }
    catch { return false; }
  });
}

function remember(version) {
  for (const storage of ['localStorage', 'sessionStorage']) {
    try { window[storage].setItem(WHATS_NEW_STORAGE_KEY, version); }
    catch { /* Browsing and closing still work when storage is unavailable. */ }
  }
}

export function useWhatsNewAnnouncement({ enabled, autoEnabled = true, version = WHATS_NEW_VERSION }) {
  const [open, setOpen] = useState(false);
  const dismissed = useRef(new Set());

  useEffect(() => {
    if (!enabled) { setOpen(false); return; }
    if (!autoEnabled || dismissed.current.has(version) || hasSeen(version)) return;
    // Do not cover an account, match, or menu that the visitor has already opened.
    if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
    setOpen(true);
  }, [enabled, autoEnabled, version]);

  useEffect(() => {
    const onStorage = event => {
      if (event.key === WHATS_NEW_STORAGE_KEY && event.newValue === version) {
        dismissed.current.add(version);
        setOpen(false);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [version]);

  const close = useCallback(() => {
    dismissed.current.add(version);
    remember(version);
    setOpen(false);
  }, [version]);
  const show = useCallback(() => { if (enabled) setOpen(true); }, [enabled]);
  return { open: enabled && open, close, show };
}

export function WhatsNewContent() {
  return <div className="mlpn-whats-new-content">
    <ul className="mlpn-whats-new-list">
      {features.map(({ Icon, title, text }) => <li key={title}>
        <span className="mlpn-whats-new-icon" aria-hidden="true"><Icon size={20} /></span>
        <div><h3>{title}</h3><p>{text}</p></div>
      </li>)}
    </ul>
  </div>;
}

export function WhatsNewPage({ darkMode, onShow }) {
  return <section className={`mlpn-whats-new-page${darkMode ? ' is-dark' : ''}`}>
    <header><h1>Co nowego</h1></header>
    <WhatsNewContent />
    <button type="button" className="mlpn-whats-new-reopen" onClick={onShow}>Pokaż okno z nowościami</button>
  </section>;
}

export default function WhatsNewDialog({ darkMode, onClose }) {
  return <MatchDetailsDialog title="Nowości w MLPN" className="mlpn-whats-new-dialog"
    closeLabel="Zamknij nowości" darkMode={darkMode} onClose={onClose}>
    <WhatsNewContent />
    <button type="button" className="mlpn-whats-new-confirm" onClick={onClose}>OK, sprawdzam</button>
  </MatchDetailsDialog>;
}
