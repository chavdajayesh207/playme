/**
 * Restricts the pre-seeded offline test/demo catalog (static tracks, genres,
 * and legacy untagged local tracks) to the designated testing account(s).
 * New users and other accounts start with a clean Offline Play library and
 * build their own playlists/library from scratch.
 */
export const TEST_CATALOG_EMAILS = ['chavdajayesh207@gmail.com'];

export function canAccessTestOfflineCatalog(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return TEST_CATALOG_EMAILS.some((e) => e.toLowerCase() === normalized);
}
