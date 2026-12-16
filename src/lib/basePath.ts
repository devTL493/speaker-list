// The folder the app is served from: "/" on Lovable hosting, "/<repository>/" on GitHub Pages.
const BASE = import.meta.env.BASE_URL || "/";

// For the router: the base without a trailing slash ("" when served from the root).
export const routerBasename = BASE.replace(/\/+$/, "");

// Turns an in-app path such as "/event/123" into one that works under the base folder.
export function appPath(path: string): string {
  return `${routerBasename}${path.startsWith("/") ? path : `/${path}`}`;
}

// Full shareable address for an in-app path.
export function appUrl(path: string): string {
  return `${window.location.origin}${appPath(path)}`;
}
