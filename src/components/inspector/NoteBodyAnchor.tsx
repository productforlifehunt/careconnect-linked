import { FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { scrollToNoteBody } from "@/features/inspector/note-body-anchor";

export function NoteBodyAnchor({ target, onOpen }: { target: string; onOpen: () => void }) {
  return (
    <a
      href={`#${target}`}
      className={buttonVariants({ variant: "outline", size: "sm" })}
      onClick={(event) => { event.preventDefault(); onOpen(); scrollToNoteBody(target); }}
    >
      <FileText className="mr-1 h-3 w-3" />浏览正文
    </a>
  );
}
