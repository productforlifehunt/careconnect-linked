import { APP_PROFILE_F } from "./app-profile-fields";

/** CCT151's current-app row stores a single Media URL in a99. */
export function appAvatarUrl(row: Record<string, unknown> | null | undefined): string | null {
  const value = row?.[APP_PROFILE_F.AVATAR];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}