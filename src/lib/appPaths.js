// Keep links inside the project Pages site, including opening a new tab.
export function getAppBasePath(publicUrl = process.env.PUBLIC_URL || '') {
  if (!publicUrl || publicUrl === '.') return '';
  try {
    const path = new URL(publicUrl, 'https://example.com').pathname.replace(/\/+$/, '');
    return path === '/' ? '' : path;
  } catch { return ''; }
}

export function withAppBasePath(value, publicUrl = process.env.PUBLIC_URL || '') {
  if (typeof value !== 'string' || !value || value.startsWith('//')) return value;
  const base = getAppBasePath(publicUrl);
  let path = value;
  // Book records link to these public MLPN pages; review them in the copy.
  if (process.env.REACT_APP_REVIEW_PREVIEW === 'true' && /^https?:\/\/([^/]+)\//i.test(path)) {
    const url = new URL(path);
    if (['mlpn.pl', 'www.mlpn.pl'].includes(url.hostname) && /^\/(?:[123]-liga|mecz|druzyna|zawodnik|sponsor|gry|info)(?:\/|$)/.test(url.pathname)) {
      path = `${url.pathname}${url.search}${url.hash}`;
    }
  }
  if (!path.startsWith('/') || !base) return path;
  if (path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}?`) || path.startsWith(`${base}#`)) return path;
  return `${base}${path}`;
}

export function stripAppBasePath(pathname, publicUrl = process.env.PUBLIC_URL || '') {
  const base = getAppBasePath(publicUrl);
  const path = pathname || '/';
  if (base && path === base) return '/';
  return base && path.startsWith(`${base}/`) ? path.slice(base.length) : path;
}
