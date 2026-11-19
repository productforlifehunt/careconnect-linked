import { useCallback, useState } from "react";
import { invokeAI, parseAIJson } from "@/lib/ai";
import { buildBriefingRequest, resolveBriefingFacts } from "@/lib/ai-dynamic-knowledge";

export type Briefing = {
  alerts?: Array<{ level?: string | undefined; text?: string | undefined }> | undefined;
  summary?: string | undefined;
  suggestions?: Array<{ title?: string | undefined; detail?: string | undefined }> | undefined;
};

/** Reads today's care facts and asks the AI for a briefing; the card only renders. */
export function useAIBriefing(isCN: boolean) {
  const [data, setData] = useState<Briefing | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const facts = await resolveBriefingFacts({ isChinese: isCN });
      const reply = await invokeAI(buildBriefingRequest(facts, isCN), {
        language: isCN ? "zh" : "en",
      });
      const parsed = parseAIJson<Briefing>(reply);
      if (parsed) setData(parsed);
      else setData({ summary: reply });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isCN]);

  return { data, loading, failed, run };
}
