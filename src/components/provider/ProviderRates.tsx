import type { Profile } from "@/types/care-connector";

/** The four CCT258 rates (a66/a67/a69/a70) are independent, so each is shown on its own line. */
export function providerRateLines(p: Partial<Profile>, zh: boolean) {
  return [
    [p.care_provider_hourly_rate_in_person, zh ? "上门" : "In-person", zh ? "/小时" : "/hr"],
    [p.care_provider_hourly_rate_remote, zh ? "远程" : "Remote", zh ? "/小时" : "/hr"],
    [p.care_provider_rate_remote_checkin, zh ? "远程签到" : "Remote check-in", zh ? "/次" : "/each"],
    [p.care_provider_rate_remote_medicine, zh ? "远程用药提醒" : "Remote medication", zh ? "/次" : "/each"],
  ].filter(([v]) => typeof v === "number" && Number.isFinite(v) && v > 0) as [number, string, string][];
}

export default function ProviderRates({ provider, zh, className = "" }: { provider: Partial<Profile>; zh: boolean; className?: string }) {
  const lines = providerRateLines(provider, zh);
  if (!lines.length) return <span className="text-sm font-medium text-muted-foreground">{zh ? "价格待询" : "Rate on request"}</span>;
  return (
    <div className={`space-y-0.5 text-sm ${className}`}>
      {lines.map(([rate, label, unit]) => (
        <div key={label}><span className="text-muted-foreground">{label} </span><span className="font-semibold text-foreground">{zh ? "¥" : "$"}{rate}</span><span className="text-muted-foreground">{unit}</span></div>
      ))}
    </div>
  );
}
