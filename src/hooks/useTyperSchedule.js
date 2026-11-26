import { useCallback, useEffect, useRef, useState } from 'react';
import { TYPER_SCHEDULE_STORAGE_KEY, TYPER_SCHEDULE_CHANGED_EVENT, REVIEW_TYPER_SCHEDULE_STORAGE_KEY, emptyTyperSchedule, cleanTyperSchedule,
  isLocalTyperPreview, isReviewTyperPreview, saveTyperRound } from '../components/games/typerSchedule';
import reviewSchedule from '../data/reviewTyperSchedule.json';
import { IS_SIMULATION } from '../lib/reviewSimulation';

export const LOCAL_TYPER_SCHEDULE_URL = '/__local-api/typer-schedule';
const LOAD_ERROR = 'Nie udało się wczytać wspólnego zestawu typera. Sprawdź, czy lokalny podgląd jest uruchomiony.';
const SAVE_ERROR = 'Nie udało się zapisać zestawu. Spróbuj ponownie.';
const CONFLICT_ERROR = 'Zestaw został zmieniony w innej przeglądarce. Wybierz go ponownie, żeby wczytać aktualną wersję.';

function readLegacySchedule() {
  try {
    return cleanTyperSchedule(JSON.parse(window.localStorage.getItem(TYPER_SCHEDULE_STORAGE_KEY)));
  } catch (_) { return emptyTyperSchedule(); }
}

function readReviewSchedule() {
  try {
    const value = JSON.parse(window.localStorage.getItem(REVIEW_TYPER_SCHEDULE_STORAGE_KEY));
    if (Number.isSafeInteger(value?.revision) && value.revision >= 0
      && value?.schedule?.version === 1 && Array.isArray(value.schedule.rounds)) {
      return { revision: value.revision, schedule: cleanTyperSchedule(value.schedule) };
    }
  } catch (_) { /* A blocked store still permits playing the bundled pack. Saves report failures. */ }
  return { revision: 0, schedule: IS_SIMULATION ? emptyTyperSchedule() : cleanTyperSchedule(reviewSchedule) };
}

async function requestSchedule(method = 'GET', value) {
  if (isReviewTyperPreview()) {
    const current = readReviewSchedule();
    if (method === 'GET') return current;
    if (value.revision !== current.revision) return { ...current, conflict: true };
    const next = { revision: current.revision + 1, schedule: cleanTyperSchedule(value.schedule) };
    window.localStorage.setItem(REVIEW_TYPER_SCHEDULE_STORAGE_KEY, JSON.stringify(next));
    return next;
  }
  const response = await fetch(LOCAL_TYPER_SCHEDULE_URL, {
    method, cache: 'no-store', credentials: 'same-origin',
    ...(method === 'PUT' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) } : {}),
  });
  const payload = await response.json();
  if ((!response.ok && response.status !== 409) || !Number.isSafeInteger(payload?.revision) || payload.revision < 0
    || payload?.schedule?.version !== 1 || !Array.isArray(payload.schedule.rounds)) throw new Error(method === 'GET' ? LOAD_ERROR : SAVE_ERROR);
  return { revision: payload.revision, schedule: cleanTyperSchedule(payload.schedule), conflict: response.status === 409 };
}

export function useTyperSchedule() {
  const local = isLocalTyperPreview() || isReviewTyperPreview();
  const [schedule, setSchedule] = useState(emptyTyperSchedule);
  const [loading, setLoading] = useState(local);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const latest = useRef(null);
  const alive = useRef(false);
  const pendingRefresh = useRef(null);
  const pendingSave = useRef(false);

  const accept = useCallback(value => {
    if (!alive.current || (latest.current && value.revision < latest.current.revision)) return;
    latest.current = { revision: value.revision, schedule: value.schedule };
    setSchedule(value.schedule); setLoading(false); setError(''); setStorageError(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!isLocalTyperPreview() && !isReviewTyperPreview()) return;
    if (pendingRefresh.current) return pendingRefresh.current;
    const request = (async () => {
      try {
        let remote = await requestSchedule();
        // Migrate an earlier preview once, only while the shared store is untouched.
        // A conflicting import adopts the server winner instead of overwriting it.
        if (!isReviewTyperPreview() && !latest.current && remote.revision === 0 && remote.schedule.rounds.length === 0) {
          const legacy = readLegacySchedule();
          if (legacy.rounds.length) remote = await requestSchedule('PUT', { revision: 0, schedule: legacy });
        }
        accept(remote);
      } catch (_) {
        if (alive.current) { setError(LOAD_ERROR); setLoading(false); setStorageError(true); }
      }
    })();
    pendingRefresh.current = request;
    try { await request; } finally { if (pendingRefresh.current === request) pendingRefresh.current = null; }
  }, [accept]);

  useEffect(() => {
    alive.current = true;
    if (!local) { setLoading(false); return () => { alive.current = false; }; }
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    const onStorage = event => { if (isReviewTyperPreview() && event.key === REVIEW_TYPER_SCHEDULE_STORAGE_KEY) refresh(); };
    const interval = window.setInterval(onVisible, 5000);
    window.addEventListener(TYPER_SCHEDULE_CHANGED_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      alive.current = false;
      window.clearInterval(interval);
      window.removeEventListener(TYPER_SCHEDULE_CHANGED_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, [local, refresh]);

  const saveRound = useCallback(async (config, pool, options) => {
    if (!isLocalTyperPreview() && !isReviewTyperPreview()) throw new Error('Ten panel zapisuje konfigurację wyłącznie w podglądzie lokalnym.');
    if (!latest.current) throw new Error(LOAD_ERROR);
    if (pendingSave.current) throw new Error('Trwa zapisywanie zestawu.');
    const previous = latest.current;
    const next = saveTyperRound(previous.schedule, config, pool, options);
    pendingSave.current = true;
    try {
      const saved = await requestSchedule('PUT', { revision: previous.revision, schedule: next });
      accept(saved);
      if (saved.conflict) throw Object.assign(new Error(CONFLICT_ERROR), { conflict: true });
      window.dispatchEvent(new CustomEvent(TYPER_SCHEDULE_CHANGED_EVENT));
      return saved.schedule.rounds.find(round => round.id === config.id)
        || saved.schedule.rounds.find(round => round.season === Number(config.season) && round.number === Number(config.number));
    } catch (failure) {
      if (!failure.conflict && alive.current) setStorageError(true);
      throw new Error(failure.conflict ? CONFLICT_ERROR : SAVE_ERROR);
    } finally { pendingSave.current = false; }
  }, [accept]);

  return { schedule, saveRound, storageError, loading, error, retry: refresh };
}

export default useTyperSchedule;
