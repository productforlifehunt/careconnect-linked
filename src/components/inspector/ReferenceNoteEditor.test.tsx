import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReferenceNoteEditor } from './ReferenceNoteEditor';
const api = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('@/lib/inspector-notes.functions', () => ({ updateRelatedNote: api.update }));
vi.mock('./NoteTextarea', () => ({ NoteTextarea: ({ value, onChange }: { value: string; onChange: React.ChangeEventHandler<HTMLTextAreaElement> }) => <textarea aria-label="body" value={value} onChange={onChange} /> }));
vi.mock('./RelatedNotes', () => ({ RelatedNotes: () => null }));
vi.mock('./NoteCategorySelect', () => ({ NoteCategorySelect: () => null, NoteAppScopeSelect: () => null }));
vi.mock('./NoteUniquenessSelect', () => ({ NoteUniquenessSelect: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
it('saves the popup target ID, edited title/body and unchanged review, version, todo and lock fields', async () => {
  api.update.mockResolvedValue({ notes: [] });
  const onSaved = vi.fn();
  const note = { id: '11781', title: '待处理任务角标', text: '原正文', version: '2.00', aiLocked: true, todo: true, verified: true, relationVerified: true, relationDetails: '核对详情', marks: [{ a: 0, b: 3, c: 0 }] };
  const result = render(<ReferenceNoteEditor note={note} depth={0} onSaved={onSaved} />);
  fireEvent.change(result.getByLabelText('引用笔记 #11781 标题'), { target: { value: '更新标题' } });
  fireEvent.change(result.getByLabelText('body'), { target: { value: '更新正文' } });
  fireEvent.click(result.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith({ data: { id: '11781', otherId: '11781', title: '更新标题', text: '更新正文', marks: note.marks, version: '2.00', todo: true, aiLocked: true, verified: true, relationVerified: true, relationDetails: '核对详情' } }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ ...note, title: '更新标题', text: '更新正文' }));
});
it('does not report saved when the note write fails', async () => {
  api.update.mockResolvedValue({ error: '保存失败' });
  const onSaved = vi.fn(); const result = render(<ReferenceNoteEditor note={{ id: '11781', title: '角标', text: '正文' }} depth={0} onSaved={onSaved} />);
  fireEvent.click(result.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(result.getByRole('status')).toHaveTextContent('保存失败'));
  expect(onSaved).not.toHaveBeenCalled();
});