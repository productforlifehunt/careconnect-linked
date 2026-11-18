/** Read state and favourites for ChallengeD content, kept in the browser by content URL. */
const READ_KEY = "challenged_content_read";
const FAV_KEY = "challenged_content_favorites";

function load(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); }
}
function save(key: string, set: Set<string>) {
  localStorage.setItem(key, JSON.stringify([...set]));
}
export function markContentRead(url: string) { const s = load(READ_KEY); s.add(url); save(READ_KEY, s); }
export function isContentFavorite(url: string) { return load(FAV_KEY).has(url); }
export function setContentFavorite(url: string, on: boolean) {
  const s = load(FAV_KEY); if (on) s.add(url); else s.delete(url); save(FAV_KEY, s);
}
