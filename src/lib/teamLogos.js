import { withAppBasePath } from './appPaths';
const PU = process.env.PUBLIC_URL || "";

export const logoByTeam = {
  // I liga
  Starszaki: `${PU}/starszaki.png`,
  Rebelianci: `${PU}/Rebelianci.png`,
  "Al Mar Wołomin": `${PU}/almar wolomin.png`,
  "Oldrembham Forest": `${PU}/oldrembham forest.png`,
  "Elo Melo": `${PU}/elo melo.png`,
  Legioholicy: `${PU}/legioholicy.png`,
  Fanatycy: `${PU}/fanatycy.png`,
  "Sportowe Zakapiory": `${PU}/Sportowe Zakapiory.png`,
  "Tiger Wołomin": `${PU}/tiger wolomin.png`,
  "Tęcza Pustelnik": `${PU}/tecza pustelnik.png`,

  // II liga
  "FC Zieloni": `${PU}/fc zieloni.png`,
  "1 Warszawska Brygada Pancerna": `${PU}/1 Warszawska Brygada Pancerna.png`,
  "Tidy Team": `${PU}/tidy team.png`,
  Gosuansa: `${PU}/gosuansa.png`,
  Lider: `${PU}/lider.png`,
  Detox: `${PU}/detox.png`,
  PJM: `${PU}/pjm.png`,
  "Joga Finito": `${PU}/joga finito.png`,
  "SC Halinów": `${PU}/sc halinow.png`,
  Nankatsu: `${PU}/nankatsu.png`,

  // III liga
  "STM FC": `${PU}/STM FC.png`,
  Faludża: `${PU}/faludza.png`,
  "FC Faworyt": `${PU}/fc faworyt.png`,
  "Alchemia Futbolu": `${PU}/alchemia futbolu.png`,
  "Chaos Team": `${PU}/chaos team.png`,
  "FC KSS": `${PU}/fc kss.png`,
  "AL-Komat": `${PU}/Al-Komat.png`,
  "Hard Impet Team": `${PU}/hard impet team.png`,
  Huragan: `${PU}/huragan.png`,
  "ES Chobot Meat": `${PU}/ES CHOBOT MEAT.png`,
  "FC Restart": `${PU}/team-logos/fc-restart.png`,
  "Huragan Poręby Nowe": `${PU}/team-logos/huragan-poreby-nowe.webp`,
  "RKS Pendrachy": `${PU}/team-logos/rks-pendrachy.png`,
  "RKS Pendrachy II": `${PU}/team-logos/rks-pendrachy-ii.png`,
  "RMB Bulls": `${PU}/team-logos/rmb-bulls.png`,
  "Sami Swoi FC": `${PU}/team-logos/sami-swoi-fc.png`,
  "SDK Warszawa": `${PU}/team-logos/sdk-warszawa.png`,
  "TPS Azbest Wołomin": `${PU}/team-logos/tps-azbest-wolomin.png`,
};

function normalizeTeamLogoKey(value) {
  return String(value || "")
    .replace(/[łŁ]/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const localLogoByNormalizedTeam = Object.fromEntries(
  Object.entries(logoByTeam).map(([team, logoUrl]) => [normalizeTeamLogoKey(team), logoUrl])
);

export function getLocalTeamLogo(team) {
  return logoByTeam[team] || localLogoByNormalizedTeam[normalizeTeamLogoKey(team)] || "";
}

function isSupabaseStorageUrl(value) {
  return /supabase\.co\/storage\/v1\/object\//i.test(String(value || ""));
}

export function resolvePreferredTeamLogo(team, logoUrl) {
  const localLogo = getLocalTeamLogo(team);
  if (localLogo && (!logoUrl || isSupabaseStorageUrl(logoUrl))) return localLogo;
  return withAppBasePath(logoUrl || localLogo || "");
}

