/** Shared English/Chinese content identity; preview hosts and UI language are not identities. */
export const CONTENT_ORIGIN = "https://careconnect-linked.lovable.app";

export const HUB_PATHS = {
  aware: "/awared", care: "/cared", cope: "/coped", safe: "/safed", accompany: "/accompanied",
} as const;

export function sectionKey(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function resourcePath(module: string, lesson?: string, section?: string): string {
  return `/resources/${module}${lesson ? `/${lesson}` : ""}${section ? `/${section}` : ""}`;
}

export function contentUrl(path: string): string {
  return `${CONTENT_ORIGIN}${path}?__site=challenged`;
}