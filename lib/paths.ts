/**
 * Static-export base path. Next.js rewrites `_next/*` automatically, but files
 * we reference by hand (seed JSON, manifest, icons, service worker) need this.
 */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim();

export function assetPath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${BASE_PATH}${normalized}`;
}
