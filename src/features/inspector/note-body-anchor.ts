/** Scroll to a note body after the list has opened it. */
export function scrollToNoteBody(id: string) {
  let tries = 0;
  const go = () => {
    const el = document.getElementById(id);
    const body = el?.querySelector<HTMLElement>('textarea, [role="textbox"]');
    if (body) { body.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (tries++ < 20) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}

/** Asks the related-notes list below to open and scroll to one related note. */
export const OPEN_RELATED_NOTE = "inspector-open-related-note";
export function openRelatedNote(id: string, ownerId?: string): boolean {
  const detail: { id: string; ownerId?: string; handled?: boolean } = { id, ...(ownerId ? { ownerId } : {}) };
  window.dispatchEvent(new CustomEvent(OPEN_RELATED_NOTE, { detail }));
  return !!detail.handled;
}
