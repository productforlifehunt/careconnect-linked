import { wordpressCCTFetch } from "@/features/shared/wordpress-client";
import { T } from "@/integrations/wp-schema";

/** Resolve the saved URL only. No title/number/order fallback and no page-load creation. */
export async function fetchContentAnchor(url: string): Promise<number> {
  const rows = await wordpressCCTFetch<Array<{ _ID?: number; id?: number; a55?: string }>>(
    T.challengedContent.slug, { params: { a55: url, _limit: 2 } },
  );
  const matches = rows.filter((row) => row.a55 === url);
  const id = matches[0]?._ID ?? matches[0]?.id;
  if (matches.length !== 1 || !id) throw new Error(`Content URL must match one CCT217 a55 record: ${url}`);
  return Number(id);
}