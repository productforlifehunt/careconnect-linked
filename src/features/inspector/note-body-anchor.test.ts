import { afterEach, expect, it, vi } from 'vitest';
import { scrollToNoteBody } from './note-body-anchor';

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); });

it.each(['textarea', 'div[role="textbox"]'])('scrolls to the %s body, not its colour toolbar', (selector) => {
  const anchor = document.createElement('div');
  anchor.id = 'body-target';
  const toolbar = document.createElement('div');
  const editor = document.createElement(selector.startsWith('div') ? 'div' : 'textarea');
  if (selector.startsWith('div')) editor.setAttribute('role', 'textbox');
  const scroll = vi.fn();
  editor.scrollIntoView = scroll;
  anchor.append(toolbar, editor);
  document.body.append(anchor);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
  scrollToNoteBody('body-target');
  expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
});