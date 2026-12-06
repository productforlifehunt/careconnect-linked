import * as React from 'react';
import { fireEvent, render, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NoteReferences } from './NoteReferences';

const api = vi.hoisted(() => ({ list: vi.fn(), link: vi.fn(), read: vi.fn(), anchor: vi.fn() }));
vi.mock('@/lib/inspector-notes.functions', () => ({ listRelatedNotes: api.list, linkRelatedNote: api.link, readInspectorNoteById: api.read }));
vi.mock('@/features/inspector/note-body-anchor', () => ({ openRelatedNote: api.anchor }));
vi.mock('./NoteTextarea', () => ({ NoteTextarea: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  api.list.mockResolvedValue({ notes: [] });
  api.anchor.mockReturnValue(true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ top: 20, bottom: 40, height: 20 }) });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

function show() {
  const root = document.createElement('div');
  const input = document.createElement('textarea');
  const mirror = document.createElement('div');
  mirror.dataset['referenceMirror'] = '';
  mirror.textContent = '#11788(姓名输入框)';
  root.append(input, mirror); document.body.append(root);
  vi.spyOn(input, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 200 } as DOMRect);
  return render(<NoteReferences text={mirror.textContent} noteId="6331" editorRoot={{ current: root }} onOpen={vi.fn()} />);
}

it('links a missing citation only on the explicit click through b57, then stops duplicate writes', async () => {
  api.link.mockImplementation(async () => {
    const notes = [{ id: '11788', relationTypes: ['b57'] }];
    api.list.mockResolvedValue({ notes });
    return { notes };
  });
  const result = show();
  const button = await result.findByRole('button', { name: '点击关联' });
  fireEvent.click(result.getByRole('button', { name: '查看关联笔记' }));
  expect(api.anchor).not.toHaveBeenCalled();
  expect(api.link).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(api.link).toHaveBeenCalledWith({ data: { id: '6331', otherId: '11788', relationType: 'b57' } }));
  await waitFor(() => expect(result.queryByRole('button', { name: '点击关联' })).toBeNull());
  const linked = result.getByRole('button', { name: '查看关联笔记' });
  fireEvent.click(linked);
  expect(api.link).toHaveBeenCalledTimes(1);
  expect(api.anchor).toHaveBeenCalledWith('11788', '6331');
});

it('a failed association stays missing and can be retried without claiming success', async () => {
  api.link.mockResolvedValue({ error: '关联失败' });
  const result = show();
  fireEvent.click(await result.findByRole('button', { name: '点击关联' }));
  await result.findByRole('alert');
  expect(api.anchor).not.toHaveBeenCalled();
  expect(result.getByRole('button', { name: '点击关联' })).not.toBeDisabled();
});

it('reads current relationships again on every reopening instead of retaining old membership', async () => {
  const first = show();
  await first.findByRole('button', { name: '点击关联' });
  first.unmount();
  api.list.mockResolvedValue({ notes: [{ id: '11788', relationTypes: ['b58'] }] });
  const second = show();
  await waitFor(() => expect(second.getByRole('button', { name: '查看关联笔记' })).not.toBeDisabled());
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(second.queryByRole('button', { name: '点击关联' })).toBeNull();
  expect(api.link).not.toHaveBeenCalled();
});

it('detects removal after a confirmed relationship refresh without writing automatically', async () => {
  api.list.mockResolvedValue({ notes: [{ id: '11788', relationTypes: ['b57'] }] });
  const result = show();
  await waitFor(() => expect(result.getByRole('button', { name: '查看关联笔记' })).not.toBeDisabled());
  api.list.mockResolvedValue({ notes: [] });
  window.dispatchEvent(new CustomEvent('inspector-note-corrected', { detail: { id: '6331' } }));
  await result.findByRole('button', { name: '点击关联' });
  expect(result.getByRole('button', { name: '查看关联笔记' })).toBeDisabled();
  expect(api.link).not.toHaveBeenCalled();
});

it('refreshes when an existing hidden panel is opened again', async () => {
  const result = show();
  await result.findByRole('button', { name: '点击关联' });
  const input = document.querySelector('textarea');
  const root = input?.parentElement;
  if (!root) throw new Error('Missing test editor');
  vi.spyOn(root, 'getClientRects').mockImplementation(() => document.body.hidden ? [] as unknown as DOMRectList : [{}] as unknown as DOMRectList);
  document.body.hidden = true;
  await new Promise(resolve => setTimeout(resolve, 0));
  api.list.mockResolvedValue({ notes: [{ id: '11788', relationTypes: ['b57'] }] });
  document.body.hidden = false;
  await waitFor(() => expect(result.getByRole('button', { name: '查看关联笔记' })).not.toBeDisabled());
  expect(api.list).toHaveBeenCalledTimes(2);
  expect(api.link).not.toHaveBeenCalled();
});