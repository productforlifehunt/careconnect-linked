/** Scroll to a note body after the list has opened it. */
export function scrollToNoteBody(id: string) {
  let tries = 0;
  const go = () => {
    const el = document.getElementById(id);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (tries++ < 20) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}
