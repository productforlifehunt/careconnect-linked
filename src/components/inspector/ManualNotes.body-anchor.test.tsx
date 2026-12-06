import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/lib/inspector-ai.functions', () => ({ explainReadWrite: vi.fn() }));
vi.mock('@/lib/inspector-notes.functions', () => ({
  loadInspectorNotes: mocks.load, listInspectorPositionNotes: vi.fn(),
  saveInspectorNote: vi.fn(), selectInspectorNote: vi.fn(), duplicateInspectorNoteVersion: vi.fn(),
  unlinkInspectorPositionNote: vi.fn(), deleteInspectorNote: vi.fn(),
  reorderInspectorPositionNotes: vi.fn(), updateBoundInspectorNote: vi.fn(),
}));
vi.mock('@/services/wp-auth', () => ({ getWPToken: () => 'test-session' }));
vi.mock('@/features/inspector/notes-cache', () => ({ inspectorNotesCache: { put: vi.fn(), reset: vi.fn() } }));
vi.mock('./RelatedNotes', () => ({ RelatedNotes: () => null }));
vi.mock('./NoteCategorySelect', () => ({ NoteCategorySelect: () => null, NoteCategoryFilter: () => null, NoteAppScopeSelect: () => null }));
vi.mock('./NoteUniquenessSelect', () => ({ NoteUniquenessSelect: () => null }));
vi.mock('./NoteTextarea', () => ({ NoteTextarea: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea aria-label={props['aria-label']} value={props.value} onChange={props.onChange} /> }));
import { ManualNotes } from './ManualNotes';

afterEach(() => { cleanup(); vi.restoreAllMocks(); Reflect.deleteProperty(Element.prototype, 'scrollIntoView'); });

it('browses the selected page note body instead of an earlier hidden site editor', async () => {
  mocks.load.mockImplementation(({ data }: { data: { key: string; keys: string[] } }) => {
    const key = data.key || data.keys[0];
    const notes = (key?.startsWith('site|') ? ['201'] : ['301', '302']).map(id => ({
      key, id, title: `Note ${id}`, text: `Body ${id}`, noteType: 'b55', updatedAt: '2026-12-06',
    }));
    return Promise.resolve({ notes, positionNotes: notes });
  });
  const scrolled: Element[] = [];
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: function (this: Element) { scrolled.push(this); } });
  render(<><div hidden><ManualNotes noteKey="site|body-jump-regression" scope="site" page="/" label="Site" /></div><section aria-label="Visible page"><ManualNotes noteKey="page|/body-jump-regression" scope="page" page="/body-jump-regression" label="Page" /></section></>);
  const page = screen.getByRole('region', { name: 'Visible page' });
  await within(page).findByRole('button', { name: '2. #302 · Note 302' });
  const browse = within(page).getAllByRole('link', { name: '浏览正文' });
  const second = browse[1];
  if (!second) throw new Error('Second note is missing');
  fireEvent.click(second);
  await waitFor(() => expect(scrolled).toHaveLength(1));
  const target = scrolled[0];
  expect(target && page.contains(target)).toBe(true);
  expect(within(page).getByRole('textbox', { name: '注释内容' })).toHaveValue('Body 302');
  expect(target).toBe(within(page).getByRole('textbox', { name: '注释内容' }));
  // Clicking the already-selected note must still navigate to its body.
  fireEvent.click(second);
  await waitFor(() => expect(scrolled).toHaveLength(2));
  expect(scrolled[1]).toBe(target);
});