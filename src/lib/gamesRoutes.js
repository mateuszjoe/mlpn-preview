import { withAppBasePath } from './appPaths';

export function normalizeGameRoute(value) {
  return ['typer', 'fantasy', 'quiz'].includes(value) ? value : 'home';
}

export function gamePath(value, season) {
  const route = normalizeGameRoute(value);
  return withAppBasePath(`/gry${route === 'home' ? '' : `/${route}`}${season ? `?sezon=${encodeURIComponent(season)}` : ''}`);
}

