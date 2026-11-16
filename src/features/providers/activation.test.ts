import { describe, expect, it } from "vitest";
import { canActivateProvider } from "./activation";

const ready = { location: "Shanghai", service_location_slugs: ["remote"], service_type_slugs: ["remote-checkin"], care_provider_rate_remote_checkin: 20 };
describe("provider activation required fields", () => {
  it("accepts location, one mode, one service and any one rate", () => expect(canActivateProvider(ready)).toBe(true));
  it("requires location (a64)", () => expect(canActivateProvider({ ...ready, location: " " })).toBe(false));
  it("requires a delivery mode (a65)", () => expect(canActivateProvider({ ...ready, service_location_slugs: [] })).toBe(false));
  it("requires a service type (a68)", () => expect(canActivateProvider({ ...ready, service_type_slugs: [] })).toBe(false));
  it("requires one positive finite rate of a66/a67/a69/a70", () => {
    expect(canActivateProvider({ ...ready, care_provider_rate_remote_checkin: null })).toBe(false);
    expect(canActivateProvider({ ...ready, care_provider_rate_remote_checkin: 0 })).toBe(false);
    expect(canActivateProvider({ ...ready, care_provider_rate_remote_checkin: null, care_provider_hourly_rate_in_person: 50 })).toBe(true);
  });
  it("does not require phone or biography", () => expect(canActivateProvider({ ...ready, bio: "", phone: "" })).toBe(true));
});
