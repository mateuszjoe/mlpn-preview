import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { withAppBasePath } from '../lib/appPaths';
import MatchDetailsDialog from './MatchDetailsDialog';
import icon from './mlpn-android-icon.png';
import './AndroidInstall.css';

const APK = 'MLPN-Test-0.1.0.apk';
const KEY = 'mlpn-preview:android-install';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export function isAndroidBrowser(browser = navigator) {
  return browser.userAgentData?.platform === 'Android' || /\bAndroid\b/i.test(browser.userAgent);
}

function remember(value) {
  try {
    localStorage.setItem(KEY, value);
    return localStorage.getItem(KEY) === value;
  } catch { return false; }
}

// Save on display so that refreshing or leaving the page also counts as a dismissal.
function reservePrompt() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'never' || Number(saved) > Date.now()) return false;
    return remember(String(Date.now() + SNOOZE_MS));
  } catch { return false; }
}

function DownloadLink({ onDownload }) {
  return <a className="mlpn-install-download" href={withAppBasePath('/downloads/' + APK)}
    download={APK} onClick={() => { remember('never'); onDownload?.(); }}>
    <Download size={19} aria-hidden="true" /> Pobierz na Androida
  </a>;
}

function AppTitle() {
  return <span className="mlpn-install-title">
    <img src={icon} width="52" height="52" alt="" />
    <span><span className="mlpn-install-version">Wersja testowa · 0.1.0</span>MLPN na Androida</span>
  </span>;
}

const details = 'APK · 15,2 MB · Android 7+ (ARM64)';

export function AndroidDownload() {
  return <section className="mlpn-install-info" aria-label="Aplikacja MLPN">
    <h2><AppTitle /></h2>
    <div><DownloadLink /><p>{details}</p></div>
  </section>;
}

export default function AndroidInstallPrompt({ darkMode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!window.HTMLDialogElement?.prototype.showModal ||
        window.matchMedia?.('(display-mode: standalone)').matches ||
        document.querySelector('dialog[open], [aria-modal="true"]')) return;
    if (reservePrompt()) setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const sync = event => {
      if (event.key === KEY && event.newValue) setOpen(false);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [open]);

  const close = () => setOpen(false);
  if (!open) return null;
  return <MatchDetailsDialog className="mlpn-install-dialog" title={<AppTitle />}
    closeLabel="Zamknij na 14 dni" darkMode={darkMode} onClose={close}>
    <p className="mlpn-install-copy">Sprawdź wynik bez logowania lub zaloguj się i zobacz mecz swojej drużyny.</p>
    <DownloadLink onDownload={close} />
    <p className="mlpn-install-meta">{details}</p>
    <p className="mlpn-install-hint">Po pobraniu otwórz plik APK i potwierdź instalację.</p>
    <div className="mlpn-install-choices">
      <button type="button" onClick={close}>Może później</button>
      <button type="button" onClick={() => { remember('never'); close(); }}>Nie pokazuj ponownie</button>
    </div>
  </MatchDetailsDialog>;
}
