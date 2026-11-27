import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { listRecordings, displayName, type Recording } from "@/features/interviews/transcribe";
import { compareResearchTitles } from "@/features/interviews/research-order";

/** Uses the presenter's saved titles, not a separately maintained participant list. */
export default function ParticipantOverview() {
  const [items, setItems] = useState<Recording[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listRecordings().then((records) => {
      if (active) setItems([...records].sort((a, b) =>
        compareResearchTitles(a.meta.title || displayName(a.path), b.meta.title || displayName(b.path)) || a.path.localeCompare(b.path),
      ));
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="mt-5" data-testid="progress-participant-overview">
      <h4 className="font-semibold">Participants and care networks</h4>
      <p className="mt-2 text-sm text-muted-foreground">P = Participant; CN = Care Network; A = Primary Caregiver; B = Secondary Caregiver belonging to the Care Network; C = Occasional Caregiver.</p>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : items === null ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Loading participants…</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No interview records.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((record) => (
            <li key={record.path} className="py-3">
              <a className="break-words text-sm leading-relaxed text-primary underline underline-offset-4" href={`/?__site=researcher&rec=${encodeURIComponent(record.path)}`}>
                {record.meta.title || displayName(record.path)}
              </a>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" asChild className="mt-3">
        <a href="/?__site=researcher&rec=1790784395705_69.wav">Open interview presenter</a>
      </Button>
    </div>
  );
}