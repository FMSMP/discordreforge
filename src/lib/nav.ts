// Base path when hosted under a sub-path (GitHub Pages). '' in the normal setup.
const BASE = ((import.meta as any).env?.BASE_URL || '/').replace(/\/$/, '');

/** Turn an app-absolute path (/login) into a deployment-aware URL. */
export function appPath(p: string): string {
  return `${BASE}${p}`;
}

export function parseAppPath(pathname: string): { serverId: string | null; channelId: string | null; dmId: string | null; discover: boolean } {
  const m = pathname.match(/^\/channels\/([^/]+)(?:\/([^/]+))?/);
  const discover = pathname.startsWith('/servers/discover') || pathname.startsWith('/admin');
  if (!m) return { serverId: null, channelId: null, dmId: null, discover };
  const a = m[1], b = m[2] || null;
  if (a === '@me') return { serverId: null, channelId: null, dmId: b, discover: false };
  return { serverId: a, channelId: b, dmId: null, discover: false };
}
