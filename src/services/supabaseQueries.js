import { publicSupabase } from '../lib/supabase';
import { createReadOnlyPreviewFetch, IS_REVIEW_PREVIEW } from '../lib/readOnlyPreview';
import { fetchPlayerAppearances } from './playerAppearancesService';
import { reconcilePlayerCareer, RECORDED_STATS_SEASON } from '../lib/playerAppearances';
import { IS_SIMULATION, SIMULATION_DATE, simulationDateKey } from '../lib/reviewSimulation';

// Drużyny-atrapy (rezerwacje miejsc, pauzy) - filtrowane z wyników
const PLACEHOLDER_TEAMS = ['przerwa', '-przerwa-', 'xxx', 'wolne miejsce', 'wolne miejsce ii'];
const isPlaceholder = (name) => PLACEHOLDER_TEAMS.includes(name?.toLowerCase().trim());
const PUBLIC_PAGE_SIZE = 1000;
const getSeasonTeamKey = (leagueId, teamId) => `${leagueId}:${teamId}`;
const SCHEDULE_HIDDEN_MARKER = "[MLPN_SCHEDULE_HIDDEN]";
const hasScheduleHiddenMarker = (notes) => String(notes || "").includes(SCHEDULE_HIDDEN_MARKER);
const STANDINGS_SELECT = [
  'season_id',
  'league_id',
  'team_id',
  'team_name',
  'league_code',
  'position',
  'played',
  'won',
  'drawn',
  'lost',
  'goals_for',
  'goals_against',
  'points',
  'form_last5',
  'streak_unbeaten',
  'streak_wins',
  'streak_winless',
  'team_logo_url',
].join(',');
const MATCHES_SELECT = [
  'id',
  'league_code',
  'home_team_id',
  'away_team_id',
  'status',
  'round',
  'match_date',
  'match_time',
  'venue',
  'home_team_name',
  'away_team_name',
  'home_goals',
  'away_goals',
  'video_url',
  'gallery_url',
  'home_team_logo',
  'away_team_logo',
  'referee',
  'mvp_player_id',
  'mvp_name',
  'mvp_team_id',
  'notes',
].join(',');

async function fetchAllPublicRows(queryFactory, pageSize = PUBLIC_PAGE_SIZE) {
  const rows = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await queryFactory(from, to);
    if (error) throw error;

    const chunk = data || [];
    rows.push(...chunk);

    if (chunk.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

// ============================================================
// SEZONY
// ============================================================

export async function fetchSeasons() {
  const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL;
  const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY;

  // Bezpośredni fetch (bypass publicSupabase-js klienta)
  const url = `${SUPABASE_URL}/rest/v1/seasons?select=id,year,name,status,is_current&order=year.asc`;
  const fetchPublic = IS_REVIEW_PREVIEW
    ? createReadOnlyPreviewFetch({ supabaseUrl: SUPABASE_URL, anonKey: SUPABASE_KEY })
    : fetch;
  const resp = await fetchPublic(url, {
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
    },
  });

  if (!resp.ok) {
    throw new Error(`Seasons fetch failed: ${resp.status} ${resp.statusText}`);
  }

  const data = await resp.json();
  return data || [];
}

export async function fetchSeasonConfig(seasonYear) {
  const { data: season, error: sErr } = await publicSupabase
    .from('seasons')
    .select('id, status')
    .eq('year', seasonYear)
    .single();

  if (sErr) throw sErr;
  if (!season) throw new Error(`Nie znaleziono sezonu ${seasonYear}.`);

  // Zawsze obliczaj z rzeczywistych meczów (season_leagues bywa nieaktualne)
  const { data: matchStats, error: matchStatsError } = await publicSupabase
    .from('v_matches')
    .select('round, status, match_date, match_time, league_code')
    .eq('season_year', seasonYear);

  if (matchStatsError) throw matchStatsError;

  if (!matchStats?.length) {
    return { currentRound: 1, playedRounds: 0, totalRounds: 0, totalRoundsByLeague: {}, playedRoundsByLeague: {} };
  }

  const isCompleted = (s) => s === 'completed' || s === 'walkover_home' || s === 'walkover_away';

  // ── Globalne statystyki (zachowane dla kompatybilności) ──
  const allRounds = matchStats.map(m => m.round);
  const completedRounds = matchStats.filter(m => isCompleted(m.status)).map(m => m.round);

  const maxRound = Math.max(...allRounds);
  const maxCompleted = completedRounds.length > 0 ? Math.max(...completedRounds) : 0;

  const totalRounds = maxRound;
  const playedRounds = maxCompleted;

  // ── Statystyki PER LIGA ──
  const byLeague = {};
  for (const m of matchStats) {
    const lc = m.league_code;
    if (!lc) continue;
    if (!byLeague[lc]) byLeague[lc] = { rounds: [], completedRounds: [] };
    byLeague[lc].rounds.push(m.round);
    if (isCompleted(m.status)) byLeague[lc].completedRounds.push(m.round);
  }

  const totalRoundsByLeague = {};
  const playedRoundsByLeague = {};
  for (const [lc, data] of Object.entries(byLeague)) {
    totalRoundsByLeague[lc] = Math.max(...data.rounds);
    playedRoundsByLeague[lc] = data.completedRounds.length > 0 ? Math.max(...data.completedRounds) : 0;
  }

  // ── Oblicz bieżącą kolejkę na podstawie daty ──
  const today = simulationDateKey();
  let currentRound;

  if (season.status === 'completed') {
    currentRound = maxCompleted;
  } else {
    // A postponed spring match must not move the autumn calendar back to round7.
    const next = matchStats.filter(match => ['scheduled', 'live'].includes(match.status)
      && match.match_date && match.match_date >= today)
      .sort((a, b) => `${a.match_date} ${a.match_time || '23:59'}`.localeCompare(`${b.match_date} ${b.match_time || '23:59'}`)
        || Number(a.round) - Number(b.round))[0];
    currentRound = next?.round || maxCompleted + 1;
    currentRound = Math.min(currentRound, maxRound);
  }

  return {
    currentRound: currentRound || 1,
    playedRounds: playedRounds || 0,
    totalRounds: totalRounds || 18,
    totalRoundsByLeague,
    playedRoundsByLeague,
  };
}

// ============================================================
// TABELE LIGOWE (standings)
// ============================================================

export async function fetchStandings(seasonYear) {
  const { data, error } = await publicSupabase
    .from('v_standings')
    .select(STANDINGS_SELECT)
    .eq('season_year', seasonYear)
    .order('league_code')
    .order('position');

  if (error) throw error;

  const standingsRows = (data || []).filter((row) => !isPlaceholder(row.team_name));
  const seasonIds = [...new Set(standingsRows.map((row) => row.season_id).filter(Boolean))];
  const withdrawnTeams = new Map();

  if (seasonIds.length > 0) {
    const seasonTeams = await fetchAllPublicRows((from, to) =>
      publicSupabase
        .from('season_teams')
        .select('season_id, league_id, team_id, left_round')
        .in('season_id', seasonIds)
        .not('left_round', 'is', null)
        .range(from, to)
    );

    for (const row of seasonTeams) {
      withdrawnTeams.set(getSeasonTeamKey(row.league_id, row.team_id), row.left_round);
    }
  }

  const tableByLeague = {};
  const teamStats = {};

  // Mapowanie wyników formy: angielski (DB) → polski (frontend)
  const mapFormResult = (r) => r === 'D' ? 'R' : r === 'L' ? 'P' : r;

  for (const row of standingsRows) {
    // Filtruj drużyny-atrapy
    if (isPlaceholder(row.team_name)) continue;

    const code = row.league_code;
    if (!tableByLeague[code]) tableByLeague[code] = [];
    const withdrawnRound = withdrawnTeams.get(getSeasonTeamKey(row.league_id, row.team_id)) ?? null;

    // Forma: odwróć (najnowszy na prawo) + mapowanie D→R, L→P
    const rawForm = row.form_last5 || [];
    const form5 = rawForm.slice().reverse().map(f => ({
      ...f,
      result: mapFormResult(f.result),
    }));

    const entry = {
      team: row.team_name,
      league: code,
      played: row.played || 0,
      win: row.won || 0,
      draw: row.drawn || 0,
      loss: row.lost || 0,
      gf: row.goals_for || 0,
      ga: row.goals_against || 0,
      pts: row.points || 0,
      pos: row.position || 0,
      originalPos: row.position || 0,
      form5,
      lastResults: form5,
      streakUnbeaten: row.streak_unbeaten || 0,
      streakWins: row.streak_wins || 0,
      streakWinless: row.streak_winless || 0,
      logoUrl: row.team_logo_url,
      withdrawn: withdrawnRound !== null,
      withdrawnRound,
    };

    tableByLeague[code].push(entry);
  }

  for (const rows of Object.values(tableByLeague)) {
    rows.sort((a, b) => {
      if (a.withdrawn !== b.withdrawn) return a.withdrawn ? 1 : -1;
      if (a.originalPos !== b.originalPos) return a.originalPos - b.originalPos;
      return b.pts - a.pts || a.team.localeCompare(b.team, 'pl');
    });

    rows.forEach((entry, index) => {
      entry.pos = index + 1;
      teamStats[entry.team] = entry;
    });
  }

  return { tableByLeague, teamStats };
}

// ============================================================
// MECZE (fixtures + matches)
// ============================================================

export async function fetchAllMatches(seasonYear) {
  const { data, error } = await publicSupabase
    .from('v_matches')
    .select(MATCHES_SELECT)
    .eq('season_year', seasonYear)
    .order('round')
    .order('match_date')
    .order('match_time');

  if (error) throw error;

  const fixtures = [];
  const matches = [];

  for (const row of (data || [])) {
    // Filtruj mecze z drużynami-atrapami
    if (isPlaceholder(row.home_team_name) || isPlaceholder(row.away_team_name)) continue;

    const isCompleted = row.status === 'completed' ||
      row.status === 'walkover_home' ||
      row.status === 'walkover_away';
    const scheduleHidden = hasScheduleHiddenMarker(row.notes) && !isCompleted;

    const fixture = {
      id: row.id,
      season: Number(seasonYear),
      resultConfirmed: row.status === 'completed' && [row.home_goals, row.away_goals].every(value =>
        ['number', 'string'].includes(typeof value) && String(value).trim() !== ''
        && Number.isInteger(Number(value)) && Number(value) >= 0),
      league: row.league_code,
      homeTeamId: row.home_team_id,
      awayTeamId: row.away_team_id,
      status: row.status || 'scheduled',
      round: row.round,
      date: scheduleHidden ? null : row.match_date,
      time: scheduleHidden ? '' : (row.match_time ? row.match_time.slice(0, 5) : ''),
      scheduleDate: row.match_date || null,
      scheduleTime: row.match_time ? row.match_time.slice(0, 5) : '',
      scheduleHidden,
      venue: row.venue || '',
      home: row.home_team_name,
      away: row.away_team_name,
      homeGoals: row.status === 'live' ? (row.home_goals ?? 0) : null,
      awayGoals: row.status === 'live' ? (row.away_goals ?? 0) : null,
      videoUrl: row.video_url || null,
      galleryUrl: row.gallery_url || null,
      homeLogoUrl: row.home_team_logo,
      awayLogoUrl: row.away_team_logo,
    };
    fixtures.push(fixture);

    if (isCompleted) {
      matches.push({
        ...fixture,
        played: true,
        homeGoals: row.home_goals ?? 0,
        awayGoals: row.away_goals ?? 0,
        status: row.status,
        referee: row.referee || '',
        mvp: row.mvp_name ? {
          playerId: row.mvp_player_id,
          playerName: row.mvp_name,
          team:
            row.mvp_team_id === row.home_team_id
              ? row.home_team_name
              : row.mvp_team_id === row.away_team_id
                ? row.away_team_name
                : null,
        } : null,
        events: [],
        homeLineup: [],
        awayLineup: [],
      });
    }
  }

  return { fixtures, matches };
}

// ============================================================
// DRUŻYNY W SEZONIE
// ============================================================

export async function fetchTeamsForSeason(seasonYear) {
  const { data: season, error: seasonError } = await publicSupabase
    .from('seasons')
    .select('id, status, is_current')
    .eq('year', seasonYear)
    .single();

  if (seasonError) throw seasonError;
  if (!season) return [];

  const { data: seasonTeams, error } = await publicSupabase
    .from('season_teams')
    .select(`
      team_id,
      joined_round,
      left_round,
      final_position,
      promoted,
      relegated,
      champion,
      teams ( id, name, abbreviation, logo_url, founded_year, home_venue, district, team_photo_url ),
      leagues!inner ( code, name )
    `)
    .eq('season_id', season.id)
    .order('final_position');

  if (error) throw error;

  const leagues = {};
  for (const st of (seasonTeams || [])) {
    // Filtruj drużyny-atrapy
    if (isPlaceholder(st.teams?.name)) continue;

    const code = st.leagues.code;
    if (!leagues[code]) {
      leagues[code] = {
        id: code,
        name: st.leagues.name,
        teams: [],
        allTeams: [],
        withdrawnTeams: [],
      };
    }

    const teamName = st.teams.name;
    const includeHistoricalTeam = season.status === 'completed';
    leagues[code].allTeams.push(teamName);

    if (st.left_round == null || includeHistoricalTeam) {
      leagues[code].teams.push(teamName);
    } else {
      leagues[code].withdrawnTeams.push(teamName);
    }
  }

  return Object.values(leagues).sort((a, b) => {
    const order = { '1st': 1, '2nd': 2, '3rd': 3 };
    return (order[a.id] || 99) - (order[b.id] || 99);
  });
}

// ============================================================
// STATYSTYKI ZAWODNIKÓW
// ============================================================

export async function fetchTopScorers(seasonYear) {
  const { data, error } = await publicSupabase
    .from('v_top_scorers')
    .select('player_id, display_name, team_name, league_code, goals, assists')
    .eq('season_year', seasonYear)
    .order('goals', { ascending: false })
    .order('assists', { ascending: false });

  if (error) throw error;

  return (data || [])
    .filter(row => Number(row.goals || 0) > 0)
    .map(row => ({
      playerId: row.player_id,
      name: row.display_name,
      team: row.team_name,
      league: row.league_code,
      goals: row.goals || 0,
      assists: row.assists || 0,
    }));
}

export async function fetchTopAssists(seasonYear) {
  const { data, error } = await publicSupabase
    .from('v_top_assists')
    .select('player_id, display_name, team_name, league_code, goals, assists')
    .eq('season_year', seasonYear)
    .order('assists', { ascending: false })
    .order('goals', { ascending: false });

  if (error) throw error;

  return (data || [])
    .filter(row => Number(row.assists || 0) > 0)
    .map(row => ({
      playerId: row.player_id,
      name: row.display_name,
      team: row.team_name,
      league: row.league_code,
      goals: row.goals || 0,
      assists: row.assists || 0,
    }));
}

export async function fetchTopYellow(seasonYear) {
  const { data, error } = await publicSupabase
    .from('v_top_yellow_cards')
    .select('player_id, display_name, team_name, league_code, yellow_cards, red_cards')
    .eq('season_year', seasonYear)
    .order('yellow_cards', { ascending: false });

  if (error) throw error;

  return (data || [])
    .filter(row => Number(row.yellow_cards || 0) > 0)
    .map(row => ({
      playerId: row.player_id,
      name: row.display_name,
      team: row.team_name,
      league: row.league_code,
      yellow: row.yellow_cards || 0,
      red: row.red_cards || 0,
    }));
}

export async function fetchTopRed(seasonYear) {
  // Starsza baza może jeszcze nie mieć widoku — odczytaj wtedy statystyki bezpośrednio.
  const { data, error } = await publicSupabase
    .from('v_top_red_cards')
    .select('player_id, display_name, team_name, league_code, red_cards, yellow_cards')
    .eq('season_year', seasonYear)
    .order('red_cards', { ascending: false });

  if (error) {
    console.warn('v_top_red_cards niedostępny:', error.message);
    const { data: fallbackData, error: fallbackError } = await publicSupabase
      .from('player_season_stats')
      .select(`
        player_id,
        red_cards,
        yellow_cards,
        players ( display_name ),
        teams ( name ),
        leagues ( code ),
        seasons!inner ( year )
      `)
      .eq('seasons.year', seasonYear)
      .gt('red_cards', 0)
      .order('red_cards', { ascending: false })
      .order('yellow_cards', { ascending: false });

    if (fallbackError) {
      console.warn('Fallback top red cards failed:', fallbackError.message);
      throw fallbackError;
    }

    return (fallbackData || []).map(row => ({
      playerId: row.player_id,
      name: row.players?.display_name || '',
      team: row.teams?.name || '',
      league: row.leagues?.code || '',
      red: row.red_cards || 0,
      yellow: row.yellow_cards || 0,
    }));
  }

  return (data || [])
    .filter(row => Number(row.red_cards || 0) > 0)
    .map(row => ({
      playerId: row.player_id,
      name: row.display_name,
      team: row.team_name,
      league: row.league_code,
      red: row.red_cards || 0,
      yellow: row.yellow_cards || 0,
    }));
}

// ============================================================
// TREŚCI (news, polls, free agents, tournaments)
// ============================================================

export async function fetchNews() {
  const { data, error } = await publicSupabase
    .from('news')
    .select('id, published_at, category, title, body, suspended_players, related_match_id')
    .eq('is_published', true)
    .order('published_at', { ascending: false })
    .limit(30);

  if (error) {
    console.warn('Błąd pobierania newsów:', error.message);
    return [];
  }

  return (data || []).map(row => ({
    id: row.id,
    date: row.published_at ? row.published_at.slice(0, 10) : '',
    category: row.category || 'komunikat',
    title: row.title || '',
    body: row.body || '',
    suspended: row.suspended_players || [],
    fixtureId: row.related_match_id,
  }));
}

export async function fetchPolls() {
  const { data: polls, error } = await publicSupabase
    .from('polls')
    .select('id, title, status, end_date, poll_options(option_text, vote_count, display_order)')
    .eq('is_published', true)
    .order('end_date', { ascending: false });

  if (error) {
    console.warn('Błąd pobierania ankiet:', error.message);
    return [];
  }

  return (polls || []).map(poll => {
    const options = (poll.poll_options || [])
      .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

    // Format daty i godziny zakończenia
    let endDate = null;
    let endTime = null;
    if (poll.end_date) {
      const d = new Date(poll.end_date);
      endDate = d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
      endTime = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    }

    return {
      id: poll.id,
      question: poll.title,
      title: poll.title,
      options: options.map(o => o.option_text),
      votes: options.map(o => o.vote_count || 0),
      active: poll.status === 'active',
      status: poll.status || 'active',
      endDate,
      endTime,
    };
  });
}

const SPONSOR_PROFILE_MARKER = '[MLPN_SPONSOR_PROFILE]';

function parseSponsorDescription(rawDescription = '') {
  const raw = String(rawDescription || '');
  if (!raw.startsWith(SPONSOR_PROFILE_MARKER)) {
    return { description: raw, meta: {} };
  }

  const json = raw.slice(SPONSOR_PROFILE_MARKER.length).trim();
  try {
    const meta = JSON.parse(json);
    return {
      description: meta.description || '',
      meta: meta && typeof meta === 'object' ? meta : {},
    };
  } catch {
    return { description: raw, meta: {} };
  }
}

export function normalizeSponsorRow(row = {}) {
  const { description, meta } = parseSponsorDescription(row.description);
  const rowCategory = row.category || '';
  const metaCategory = meta.category || '';

  return {
    id: row.id,
    name: row.name || '',
    logoUrl: row.logo_url || '',
    websiteUrl: row.website_url || '',
    description,
    shortDescription: row.short_description || meta.shortDescription || '',
    category: rowCategory && rowCategory !== 'sponsor' ? rowCategory : metaCategory || rowCategory || 'sponsor',
    displayOrder: Number(row.display_order || 0),
    isActive: row.is_active !== false,
    profileSlug: row.profile_slug || meta.profileSlug || '',
    facebookUrl: row.facebook_url || meta.facebookUrl || '',
    instagramUrl: row.instagram_url || meta.instagramUrl || '',
    contactEmail: row.contact_email || meta.contactEmail || '',
    phone: row.phone || meta.phone || '',
    ctaLabel: row.cta_label || meta.ctaLabel || '',
  };
}

export async function fetchSponsors({ onlyActive = true } = {}) {
  let query = publicSupabase
    .from('sponsors')
    .select('*')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  if (onlyActive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;

  if (error) {
    console.warn('Blad pobierania sponsorow:', error.message);
    return [];
  }

  return (data || []).map(normalizeSponsorRow).filter((sponsor) => sponsor.name);
}

export async function fetchActiveTyperConfig(seasonYear, round) {
  if (!seasonYear || !round) return null;

  try {
    const { data: season, error: seasonError } = await publicSupabase
      .from('seasons')
      .select('id')
      .eq('year', seasonYear)
      .single();

    if (seasonError || !season?.id) return null;

    const { data, error } = await publicSupabase
      .from('typer_round_configs')
      .select(`
        id,
        title,
        description,
        round,
        is_active,
        typer_round_config_matches (
          match_id,
          display_order
        )
      `)
      .eq('season_id', season.id)
      .eq('round', round)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) {
      // Jeśli tabela jeszcze nie istnieje na danym środowisku, frontend ma działać po staremu.
      return null;
    }

    const rows = (data.typer_round_config_matches || [])
      .slice()
      .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

    return {
      id: data.id,
      title: data.title || null,
      description: data.description || null,
      round: data.round,
      matchIds: rows.map((r) => r.match_id).filter(Boolean),
    };
  } catch (err) {
    console.warn('Błąd pobierania konfiguracji typera:', err?.message || err);
    return null;
  }
}

function sortGalleryPhotos(rows) {
  return (rows || [])
    .slice()
    .sort((a, b) => {
      const orderDiff = (a.display_order || 0) - (b.display_order || 0);
      if (orderDiff !== 0) return orderDiff;
      return String(a.created_at || "").localeCompare(String(b.created_at || ""));
    })
    .map((photo) => ({
      id: photo.id,
      url: photo.photo_url || '',
      caption: photo.caption || '',
      displayOrder: photo.display_order || 0,
      createdAt: photo.created_at || null,
    }))
    .filter((photo) => photo.url);
}

function normalizeGalleryAlbum(album) {
  const photos = sortGalleryPhotos(album?.gallery_photos || []);
  return {
    id: album?.id || null,
    matchId: album?.match_id || null,
    title: album?.title || '',
    description: album?.description || '',
    coverUrl: album?.cover_photo_url || photos[0]?.url || '',
    publishedAt: album?.published_at || album?.created_at || null,
    photoCount: photos.length,
    photos,
  };
}

function normalizeGallerySummaryAlbum(album) {
  const photoCount = Array.isArray(album?.gallery_photos) ? album.gallery_photos.length : 0;
  return {
    id: album?.id || null,
    matchId: album?.match_id || null,
    title: album?.title || '',
    description: album?.description || '',
    coverUrl: album?.cover_photo_url || '',
    publishedAt: album?.published_at || album?.created_at || null,
    photoCount,
    photos: [],
  };
}

export async function fetchSeasonMatchGalleries(seasonYear) {
  const { data: season, error: seasonError } = await publicSupabase
    .from('seasons')
    .select('id')
    .eq('year', seasonYear)
    .single();

  if (seasonError || !season?.id) return [];

  const { data, error } = await publicSupabase
    .from('gallery_albums')
    .select(`
      id,
      title,
      description,
      match_id,
      cover_photo_url,
      published_at,
      created_at,
      gallery_photos (
        id
      )
    `)
    .eq('season_id', season.id)
    .not('match_id', 'is', null)
    .order('published_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Błąd pobierania galerii meczowych:', error.message);
    return [];
  }

  return (data || [])
    .map(normalizeGallerySummaryAlbum)
    .filter((album) => album.matchId && album.photoCount > 0);
}

export async function fetchMatchGallery(matchId) {
  if (!matchId) return null;

  const { data, error } = await publicSupabase
    .from('gallery_albums')
    .select(`
      id,
      title,
      description,
      match_id,
      cover_photo_url,
      published_at,
      created_at,
      gallery_photos (
        id,
        photo_url,
        caption,
        display_order,
        created_at
      )
    `)
    .eq('match_id', matchId)
    .order('created_at', { ascending: true })
    .limit(1);

  if (error) throw error;

  const album = data?.[0];
  if (!album) return null;

  const normalized = normalizeGalleryAlbum(album);
  if (normalized.photoCount === 0) return null;
  return normalized;
}

export async function fetchFreeAgents() {
  const { data, error } = await publicSupabase
    .from('free_agents')
    .select('id, name, age, positions, region, experience, phone, email, instagram, facebook')
    .eq('is_active', true)
    .eq('is_approved', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Błąd pobierania wolnych zawodników:', error.message);
    return [];
  }

  return (data || []).map(row => ({
    id: row.id,
    name: row.name || '',
    age: row.age || null,
    positions: row.positions || [],
    region: row.region || '',
    experience: row.experience || '',
    phone: row.phone || '',
    email: row.email || '',
    instagram: row.instagram || '',
    facebook: row.facebook || '',
  }));
}

export async function fetchTournaments() {
  const { data: tournaments, error } = await publicSupabase
    .from('tournaments')
    .select('id, name, date_start, location, format, champion_team, runner_up_team, third_place_team, mvp_name, top_scorer_name, top_scorer_goals, best_gk_name')
    .order('date_start', { ascending: false });

  if (error || !tournaments?.length) return [];

  const ids = tournaments.map(t => t.id);

  const [
    { data: teams },
    { data: tMatches },
    { data: standings },
  ] = await Promise.all([
    publicSupabase.from('tournament_teams').select('tournament_id, group_letter, team_name').in('tournament_id', ids),
    publicSupabase.from('tournament_matches').select('tournament_id, stage, group_letter, home_team_name, away_team_name, home_goals, away_goals, winner_name, match_order').in('tournament_id', ids).order('match_order'),
    publicSupabase.from('tournament_group_standings').select('tournament_id, group_letter, team_name, played, won, drawn, lost, goals_for, goals_against, points, position').in('tournament_id', ids).order('position'),
  ]);

  return tournaments.map(t => {
    const tTeams = (teams || []).filter(tt => tt.tournament_id === t.id);
    const tM = (tMatches || []).filter(tm => tm.tournament_id === t.id);
    const tS = (standings || []).filter(ts => ts.tournament_id === t.id);

    const groups = {};
    for (const tt of tTeams) {
      const g = tt.group_letter || 'A';
      if (!groups[g]) groups[g] = [];
      groups[g].push(tt.team_name);
    }

    const groupTables = {};
    for (const gs of tS) {
      const g = gs.group_letter;
      if (!groupTables[g]) groupTables[g] = [];
      groupTables[g].push({
        team: gs.team_name,
        played: gs.played || 0,
        win: gs.won || 0,
        draw: gs.drawn || 0,
        loss: gs.lost || 0,
        gf: gs.goals_for || 0,
        ga: gs.goals_against || 0,
        pts: gs.points || 0,
      });
    }

    const groupMatches = tM.filter(m => m.stage === 'group').map(m => ({
      group: m.group_letter,
      home: m.home_team_name,
      away: m.away_team_name,
      homeGoals: m.home_goals,
      awayGoals: m.away_goals,
    }));

    const playoffs = tM.filter(m => m.stage !== 'group').map(m => ({
      stage: m.stage,
      home: m.home_team_name,
      away: m.away_team_name,
      homeGoals: m.home_goals,
      awayGoals: m.away_goals,
      winner: m.winner_name,
    }));

    return {
      id: t.id,
      name: t.name,
      date: t.date_start,
      location: t.location,
      format: t.format,
      groups,
      groupMatches,
      groupTables,
      playoffs,
      champion: t.champion_team,
      runnerUp: t.runner_up_team,
      thirdPlace: t.third_place_team,
      mvp: t.mvp_name ? { name: t.mvp_name } : null,
      topScorer: t.top_scorer_name ? { name: t.top_scorer_name, goals: t.top_scorer_goals } : null,
      bestGK: t.best_gk_name ? { name: t.best_gk_name } : null,
    };
  });
}

// ============================================================
// DANE SZCZEGÓŁOWE (on-demand)
// ============================================================

export async function fetchMatchDetails(matchId) {
  const [{ data: events }, { data: lineups }] = await Promise.all([
    publicSupabase
      .from('match_events')
      .select('*, players!match_events_player_id_fkey(display_name), assist:players!match_events_assist_player_id_fkey(display_name), teams(name)')
      .eq('match_id', matchId)
      .order('event_order'),
    publicSupabase
      .from('match_lineups')
      .select('*, players(display_name, position), teams(name)')
      .eq('match_id', matchId),
  ]);

  const transformedEvents = (events || []).map(e => ({
    id: e.id,
    type: e.event_type === 'YELLOW_CARD' ? 'YELLOW' :
          e.event_type === 'RED_CARD' ? 'RED' :
          e.event_type === 'OWN_GOAL' ? 'GOAL' :
          e.event_type,
    teamId: e.team_id,
    team: e.teams?.name || '',
    playerId: e.player_id,
    playerName: e.players?.display_name || '',
    assistId: e.assist_player_id,
    assistName: e.assist?.display_name || null,
    penalty: e.is_penalty || false,
    ownGoal: e.is_own_goal || e.event_type === 'OWN_GOAL',
    note: e.notes || '',
    minute: e.minute,
    order: e.event_order || 0,
  }));

  const transformedLineups = (lineups || []).map(l => ({
    id: l.player_id,
    name: l.players?.display_name || '',
    pos: l.position_played || l.players?.position || '',
    number: l.shirt_number,
    teamId: l.team_id,
    team: l.teams?.name || '',
  }));

  return { events: transformedEvents, lineups: transformedLineups };
}

// ============================================================
// SEASON SUMMARY (champion, promoted, relegated)
// ============================================================

export async function fetchSeasonSummary(seasonYear) {
  if (IS_SIMULATION && Number(seasonYear) >= Number(SIMULATION_DATE.slice(0, 4))) return null;
  const { data: season } = await publicSupabase
    .from('seasons')
    .select('id, status')
    .eq('year', seasonYear)
    .single();

  if (!season || season.status !== 'completed') return null;

  const { data: seasonTeams } = await publicSupabase
    .from('season_teams')
    .select('team_id, teams(name), leagues!inner(code), final_position, promoted, relegated, champion')
    .eq('season_id', season.id);

  if (!seasonTeams?.length) return null;

  const summary = {};
  for (const st of seasonTeams) {
    const code = st.leagues.code;
    if (!summary[code]) {
      summary[code] = { champion: null, promoted: [], relegated: [] };
    }
    if (st.champion) summary[code].champion = st.teams.name;
    if (st.promoted) summary[code].promoted.push(st.teams.name);
    if (st.relegated) summary[code].relegated.push(st.teams.name);
  }

  return summary;
}

// ============================================================
// PROFIL DRUŻYNY
// ============================================================

export async function fetchTeamProfile(teamName) {
  const { data } = await publicSupabase
    .from('teams')
    .select('id, name, abbreviation, logo_url, founded_year, home_venue, district, description, team_photo_url')
    .eq('name', teamName)
    .single();
  return data;
}

export async function fetchTeamRoster(teamName, seasonYear) {
  const { data } = await publicSupabase
    .from('v_team_roster')
    .select('player_id, display_name, position, shirt_number, is_captain, birth_year, goals, assists, yellow_cards, red_cards, appearances')
    .eq('team_name', teamName)
    .eq('season_year', seasonYear)
    .is('left_date', null)
    .order('position')
    .order('display_name');

  return (data || []).map(p => ({
    id: p.player_id,
    name: p.display_name,
    pos: p.position || '',
    number: p.shirt_number,
    isCaptain: p.is_captain,
    birthYear: p.birth_year,
    goals: p.goals,
    assists: p.assists,
    yellowCards: p.yellow_cards,
    redCards: p.red_cards,
    appearances: p.appearances,
  }));
}

export async function fetchTeamHistory(teamName) {
  const { data } = await publicSupabase
    .from('season_teams')
    .select('final_position, champion, promoted, relegated, seasons(year), leagues(code, name), teams!inner(name)')
    .eq('teams.name', teamName);

  if (!data) return [];

  return data
    .map(st => ({
      season: st.seasons?.year,
      league: st.leagues?.name || '',
      leagueCode: st.leagues?.code || '',
      position: st.final_position,
      champion: st.champion,
      promoted: st.promoted,
      relegated: st.relegated,
    }))
    .sort((a, b) => (b.season || 0) - (a.season || 0));
}

// ============================================================
// KATALOGI PUBLICZNE (lista druzyn / lista zawodnikow)
// ============================================================

export async function fetchTeamsDirectory() {
  const { data, error } = await publicSupabase
    .from('teams')
    .select('id, name, abbreviation, logo_url, district, is_active')
    .order('is_active', { ascending: false })
    .order('name', { ascending: true });

  if (error) throw error;

  return (data || []).map((t) => ({
    id: t.id,
    name: t.name || '',
    abbreviation: t.abbreviation || '',
    logoUrl: t.logo_url || '',
    district: t.district || '',
    isActive: t.is_active !== false,
  }));
}

export async function fetchPlayersDirectory() {
  const [players, seasonStats, rosterRows] = await Promise.all([
    fetchAllPublicRows((from, to) =>
      publicSupabase
        .from('players')
        .select('id, first_name, last_name, display_name, position, birth_year, city, is_active')
        .order('last_name', { ascending: true })
        .order('first_name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPublicRows((from, to) =>
      publicSupabase
        .from('player_season_stats')
        .select('id, player_id, goals, assists, yellow_cards, red_cards, appearances')
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPublicRows((from, to) =>
      publicSupabase
        .from('team_players')
        .select('id, player_id, left_date, seasons(year), teams(name), leagues(code, name)')
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ]);

  const totalsByPlayer = {};
  for (const row of seasonStats || []) {
    const pid = row.player_id;
    if (!pid) continue;
    if (!totalsByPlayer[pid]) {
      totalsByPlayer[pid] = {
        appearances: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }
    totalsByPlayer[pid].appearances += row.appearances || 0;
    totalsByPlayer[pid].goals += row.goals || 0;
    totalsByPlayer[pid].assists += row.assists || 0;
    totalsByPlayer[pid].yellowCards += row.yellow_cards || 0;
    totalsByPlayer[pid].redCards += row.red_cards || 0;
  }

  const latestTeamByPlayer = {};
  for (const row of rosterRows || []) {
    const playerId = row.player_id;
    if (!playerId || !row.teams?.name) continue;

    const candidate = {
      team: row.teams.name || '',
      league: row.leagues?.name || '',
      leagueCode: row.leagues?.code || '',
      season: row.seasons?.year || 0,
      isCurrent: !row.left_date,
    };

    const current = latestTeamByPlayer[playerId];
    if (!current) {
      latestTeamByPlayer[playerId] = candidate;
      continue;
    }

    if ((candidate.season || 0) > (current.season || 0)) {
      latestTeamByPlayer[playerId] = candidate;
      continue;
    }

    if ((candidate.season || 0) === (current.season || 0) && candidate.isCurrent && !current.isCurrent) {
      latestTeamByPlayer[playerId] = candidate;
    }
  }

  return (players || []).map((p) => {
    const displayName =
      p.display_name?.trim() ||
      [p.first_name, p.last_name].filter(Boolean).join(' ').trim() ||
      'Bez nazwy';
    const latestTeam = latestTeamByPlayer[p.id] || null;
    return {
      id: p.id,
      name: displayName,
      firstName: p.first_name || '',
      lastName: p.last_name || '',
      position: p.position || '',
      birthYear: p.birth_year || null,
      city: p.city || '',
      isActive: p.is_active !== false,
      currentTeam: latestTeam?.team || '',
      currentLeague: latestTeam?.league || '',
      currentLeagueCode: latestTeam?.leagueCode || '',
      currentSeason: latestTeam?.season || null,
      totals: totalsByPlayer[p.id] || {
        appearances: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      },
    };
  });
}

// ============================================================
// PROFIL GRACZA
// ============================================================

export async function fetchPlayerProfile(playerId) {
  const [{ data: player }, { data: career }, { data: rosterRows }, recordedAppearances] = await Promise.all([
    publicSupabase
      .from('players')
      .select('id, first_name, last_name, display_name, position, birth_year, preferred_foot, photo_url, city, is_active')
      .eq('id', playerId)
      .single(),
    publicSupabase
      .from('player_season_stats')
      .select('season_id, league_id, team_id, goals, assists, yellow_cards, red_cards, appearances, seasons(year), leagues(code, name), teams(name)')
      .eq('player_id', playerId),
    publicSupabase
      .from('team_players')
      .select('season_id, league_id, team_id, seasons(year), leagues(code, name), teams(name)')
      .eq('player_id', playerId),
    fetchPlayerAppearances(playerId, RECORDED_STATS_SEASON),
  ]);

  const seasonLeagueKey = (row) => `${row.season_id ?? row.seasonId ?? ''}|${row.league_id ?? row.leagueId ?? ''}`;

  const careerFromStats = (career || []).map(c => ({
    seasonId: c.season_id,
    leagueId: c.league_id,
    teamId: c.team_id,
    season: c.seasons?.year,
    team: c.teams?.name || '',
    league: c.leagues?.name || '',
    leagueCode: c.leagues?.code || '',
    goals: c.goals || 0,
    assists: c.assists || 0,
    yellowCards: c.yellow_cards || 0,
    redCards: c.red_cards || 0,
    appearances: c.appearances || 0,
  }));

  const existingSeasonLeagues = new Set(careerFromStats.map(seasonLeagueKey));
  const seenSupplemental = new Set();

  const supplementalCareer = (rosterRows || [])
    .filter(r => {
      const key = seasonLeagueKey(r);
      if (existingSeasonLeagues.has(key)) return false;
      const dedupe = `${key}|${r.team_id || ''}`;
      if (seenSupplemental.has(dedupe)) return false;
      seenSupplemental.add(dedupe);
      return true;
    })
    .map(r => ({
      seasonId: r.season_id,
      leagueId: r.league_id,
      teamId: r.team_id,
      season: r.seasons?.year,
      team: r.teams?.name || '',
      league: r.leagues?.name || '',
      leagueCode: r.leagues?.code || '',
      goals: 0,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
      appearances: 0,
    }));

  const leagueOrder = { '1st': 1, '2nd': 2, '3rd': 3 };

  const careerRows = reconcilePlayerCareer([...careerFromStats, ...supplementalCareer], recordedAppearances)
    .sort((a, b) => {
      const seasonDiff = (b.season || 0) - (a.season || 0);
      if (seasonDiff !== 0) return seasonDiff;

      const appearancesDiff = (b.appearances || 0) - (a.appearances || 0);
      if (appearancesDiff !== 0) return appearancesDiff;

      const leagueDiff = (leagueOrder[a.leagueCode] || 99) - (leagueOrder[b.leagueCode] || 99);
      if (leagueDiff !== 0) return leagueDiff;

      return (a.team || '').localeCompare(b.team || '', 'pl');
    })
    .map(({ seasonId, leagueId, teamId, ...row }) => row);

  return { player, career: careerRows, appearancesBySeason: { [RECORDED_STATS_SEASON]: recordedAppearances } };
}
