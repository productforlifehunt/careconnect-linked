import { render, fireEvent } from "@testing-library/react";
import { test, expect, vi } from "vitest";
import { NoteTextarea } from "./NoteTextarea";

test("颜色落在选中的字上，即使原文含 \\r\\n 换行", () => {
  const painted = vi.fn();
  const r = render(<NoteTextarea aria-label="n" markKey="k" marks={[]} onMarksChange={painted} value={"a\r\nb\r\ncdef"} onChange={() => {}} />);
  const ta = r.getByLabelText("n") as HTMLTextAreaElement;
  ta.setSelectionRange(4, 6); // "cd" in the textarea's folded value "a\nb\ncdef"
  fireEvent.click(r.getByText("警灯红"));
  expect(painted).toHaveBeenLastCalledWith([{ a: 6, b: 8, c: 0 }]);
});
