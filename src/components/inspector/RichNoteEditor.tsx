import * as React from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { clipboardHtml, noteColorTokens, wordColorHtml } from '@/features/inspector/rich-note';
import type { Mark } from '@/features/inspector/note-marks';

export type RichNoteHandle = { paint: (color: number) => void; jump: (start: number, end: number) => void };
type Props = {
  document: JSONContent; disabled?: boolean | undefined; readOnly?: boolean | undefined; label: string; rows: number;
  paste?: { html: string; start: number; end: number } | undefined;
  onChange: (text: string, marks: Mark[]) => void;
};

export default React.forwardRef<RichNoteHandle, Props>(function RichNoteEditor({ document, disabled, readOnly, label, rows, paste, onChange }, ref) {
  const change = React.useRef(onChange); change.current = onChange;
  const [caret, setCaret] = React.useState(1);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit, TextStyleKit, TableKit.configure({ table: { resizable: false } }), TextAlign.configure({ types: ['heading', 'paragraph'] })],
    content: document,
    editable: !disabled && !readOnly,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', class: 'note-rich-content' },
      transformPastedHTML: clipboardHtml,
    },
    onUpdate: ({ editor: e }) => {
      const text = e.getText({ blockSeparator: '\n' });
      const marks: Mark[] = [{ a: 0, b: 0, c: -1, document: e.getJSON() }];
      let offset = 0;
      e.state.doc.descendants(node => {
        if (!node.isText || !node.text) return;
        const start = text.indexOf(node.text, offset);
        if (start < 0) return;
        const color = node.marks.find(mark => mark.type.name === 'textStyle')?.attrs['color'];
        const c = noteColorTokens.findIndex(token => color === `hsl(var(${token}))`);
        if (c >= 0) marks.push({ a: start, b: start + node.text.length, c });
        offset = start + node.text.length;
      });
      change.current(text, marks);
    },
    onSelectionUpdate: ({ editor: e }) => setCaret(e.state.doc.textBetween(0, e.state.selection.from, '\n').split('\n').length),
  });
  React.useEffect(() => { editor?.setEditable(!disabled && !readOnly, false); }, [disabled, readOnly, editor]);
  React.useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(document)) editor.commands.setContent(document, { emitUpdate: false });
  }, [document, editor]);
  const pasted = React.useRef(false);
  React.useEffect(() => {
    if (!editor || !paste || pasted.current) return;
    pasted.current = true;
    // Plain paragraphs add one ProseMirror boundary per preceding newline.
    const text = editor.getText({ blockSeparator: '\n' });
    const position = (offset: number) => offset + text.slice(0, offset).split('\n').length;
    editor.chain().focus().insertContentAt({ from: position(paste.start), to: position(paste.end) }, clipboardHtml(paste.html)).run();
  }, [editor, paste]);
  React.useImperativeHandle(ref, () => ({
    paint(color) {
      if (!editor || disabled || editor.state.selection.empty) return;
      const token = noteColorTokens[color];
      if (token) editor.chain().focus().setColor(`hsl(var(${token}))`).run();
      else editor.chain().focus().unsetColor().run();
    },
    jump(start, end) {
      if (!editor) return;
      const positions: number[] = [];
      let offset = 0;
      const text = editor.getText({ blockSeparator: '\n' });
      editor.state.doc.descendants((node, pos) => {
        if (!node.isText || !node.text) return;
        const start = text.indexOf(node.text, offset);
        if (start < 0) return;
        for (let i = 0; i < node.text.length; i++) positions[start + i] = pos + i;
        offset = start + node.text.length;
      });
      const from = positions[start]; const to = positions[end - 1];
      if (from !== undefined && to !== undefined) editor.chain().focus().setTextSelection({ from, to: to + 1 }).scrollIntoView().run();
    },
  }), [editor, disabled]);
  // The editor has already filled the clipboard; only its color values are rewritten for Word.
  const wordColors = (event: React.ClipboardEvent) => {
    const html = event.clipboardData.getData('text/html');
    if (html) event.clipboardData.setData('text/html', wordColorHtml(html));
  };
  return <>
    <div className="note-rich-editor resize-y overflow-hidden rounded-md border border-input bg-background text-sm text-foreground" style={{ height: `${Math.max(rows, 4) * 2.1875 + 1}rem` }}
      onCopy={wordColors} onCut={wordColors}>
      <EditorContent editor={editor} className="h-full" />
    </div>
    <div className="flex items-center justify-between gap-2">
    <button type="button" disabled={disabled || !editor} className="rounded border border-input px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50" onClick={() => { if (!editor) return; const { from, to } = editor.state.selection; editor.chain().focus().selectAll().unsetFontFamily().unsetFontSize().setTextSelection({ from, to }).run(); }}>统一字体字号（Inter · 14px）</button>
    <p className="text-right text-xs text-muted-foreground">光标第 {caret} 行 · 共 {editor?.getText({ blockSeparator: '\n' }).split('\n').length || 0} 行</p>
    </div>
  </>;
});