import type { Profile } from "@/types/care-connector";

const hasRate = (rate: number | null | undefined) => typeof rate === "number" && Number.isFinite(rate) && rate > 0;

/** Public visibility needs a64 location, one a65 mode, one a68 service and any one of the four rates (a66/a67/a69/a70). */
export function canActivateProvider(profile: Partial<Profile>): boolean {
  return Boolean(profile.location?.trim()
    && profile.service_location_slugs?.length
    && profile.service_type_slugs?.length
    && [profile.care_provider_hourly_rate_in_person, profile.care_provider_hourly_rate_remote,
      profile.care_provider_rate_remote_checkin, profile.care_provider_rate_remote_medicine].some(hasRate));
}

export function providerActivationMessage(zh: boolean): string {
  return zh ? "请先填写所在地，并在「服务类型与价格」里至少选一种服务方式、一种服务类型、填一项价格，再开启公开接单。"
    : "Add your location, and in \"Service types and rates\" pick at least one delivery mode, one service type and one rate, before accepting bookings publicly.";
}
