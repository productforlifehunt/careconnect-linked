export async function runServerAction(name: string, data: unknown, request: Request): Promise<unknown> {
  switch (name) {
    case "saveOwnPayout":
      return (await import("@/features/providers/payout.server")).saveOwnPayout(data, request);
    case "editOwnReview":
      return (await import("@/features/reviews/edit.server")).editOwnReview(data, request);
    case "familyVoiceAction":
      return (await import("@/lib/family-voice.functions.server")).familyVoiceAction(data, request);
    case "getInterviewOverview":
      return (await import("@/lib/interview-overview.functions.server")).getInterviewOverview(data, request);
    case "explainReadWrite":
      return (await import("@/lib/inspector-ai.functions.server")).explainReadWrite(data, request);
    case "checkNoteConflicts":
      return (await import("@/lib/inspector-ai.functions.server")).checkNoteConflicts(data, request);
    case "analyzeSiteNote":
      return (await import("@/lib/inspector-ai.functions.server")).analyzeSiteNote(data, request);
    case "chatAboutCorrection":
      return (await import("@/lib/inspector-ai.functions.server")).chatAboutCorrection(data, request);
    case "loadInspectorNotes":
      return (await import("@/lib/inspector-notes.functions.server")).loadInspectorNotes(data, request);
    case "listInspectorPositionNotes":
      return (await import("@/lib/inspector-notes.functions.server")).listInspectorPositionNotes(data, request);
    case "unlinkInspectorPositionNote":
      return (await import("@/lib/inspector-notes.functions.server")).unlinkInspectorPositionNote(data, request);
    case "deleteInspectorNote":
      return (await import("@/lib/inspector-notes.functions.server")).deleteInspectorNote(data, request);
    case "reorderInspectorPositionNotes":
      return (await import("@/lib/inspector-notes.functions.server")).reorderInspectorPositionNotes(data, request);
    case "setInspectorNoteUniqueness":
      return (await import("@/lib/inspector-notes.functions.server")).setInspectorNoteUniqueness(data, request);
    case "setInspectorNoteAppScope":
      return (await import("@/lib/inspector-notes.functions.server")).setInspectorNoteAppScope(data, request);
    case "setInspectorNoteCategory":
      return (await import("@/lib/inspector-notes.functions.server")).setInspectorNoteCategory(data, request);
    case "createInspectorCatalogueNote":
      return (await import("@/lib/inspector-notes.functions.server")).createInspectorCatalogueNote(data, request);
    case "listInspectorCategoryNotes":
      return (await import("@/lib/inspector-notes.functions.server")).listInspectorCategoryNotes(data, request);
    case "loadAllInspectorNotes":
      return (await import("@/lib/inspector-notes.functions.server")).loadAllInspectorNotes(data, request);
    case "searchInspectorNotes":
      return (await import("@/lib/inspector-notes.functions.server")).searchInspectorNotes(data, request);
    case "listInspectorNoteVersions":
      return (await import("@/lib/inspector-notes.functions.server")).listInspectorNoteVersions(data, request);
    case "saveInspectorNote":
      return (await import("@/lib/inspector-notes.functions.server")).saveInspectorNote(data, request);
    case "updateBoundInspectorNote":
      return (await import("@/lib/inspector-notes.functions.server")).updateBoundInspectorNote(data, request);
    case "selectInspectorNote":
      return (await import("@/lib/inspector-notes.functions.server")).selectInspectorNote(data, request);
    case "submitNoteCorrection":
      return (await import("@/lib/inspector-notes.functions.server")).submitNoteCorrection(data, request);
    case "duplicateInspectorNoteVersion":
      return (await import("@/lib/inspector-notes.functions.server")).duplicateInspectorNoteVersion(data, request);
    case "reorderInspectorRelatedNotes":
      return (await import("@/lib/inspector-notes.functions.server")).reorderInspectorRelatedNotes(data, request);
    case "readInspectorNoteById":
      return (await import("@/lib/inspector-notes.functions.server")).readInspectorNoteById(data, request);
    case "listRelatedNotes":
      return (await import("@/lib/inspector-notes.functions.server")).listRelatedNotes(data, request);
    case "linkRelatedNote":
      return (await import("@/lib/inspector-notes.functions.server")).linkRelatedNote(data, request);
    case "unlinkRelatedNote":
      return (await import("@/lib/inspector-notes.functions.server")).unlinkRelatedNote(data, request);
    case "updateRelatedNote":
      return (await import("@/lib/inspector-notes.functions.server")).updateRelatedNote(data, request);
    default:
      throw new Response("Unknown server action", { status: 404 });
  }
}
