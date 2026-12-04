import { expect, it } from 'vitest';
import { searchNoteCatalogue } from './note-catalogue';

const notes = [
  { key: 'cct|10828', id: '10828', title: 'CCT327 Location bubble', text: '位置气泡数据及 REL290 通知接收者', version: '2', updatedAt: '' },
  { key: 'cct|10856', id: '10856', title: 'REL290 receivers', text: '关联通知接收者', updatedAt: '' },
];

it('matches partial titles without case sensitivity', () => {
  expect(searchNoteCatalogue(notes, { title: 'locat', body: '', version: '' }).map(note => note.id)).toEqual(['10828']);
});
it('matches complete body text and multiple keywords across fields', () => {
  expect(searchNoteCatalogue(notes, { title: 'bubble', body: '接收者', version: '' }).map(note => note.id)).toEqual(['10828']);
});
it('matches partial IDs and normalizes full-width input', () => {
  expect(searchNoteCatalogue(notes, { title: '＃１０８５', body: '', version: '' }).map(note => note.id)).toEqual(['10856']);
});
it('does not restrict the searchable catalogue to the visible page', () => {
  const rows = Array.from({ length: 210 }, (_, index) => ({ ...notes[0], key: `cct|${index}`, id: String(index), title: `数据 ${index}`, text: index === 209 ? '最后一条独有关键词' : '', updatedAt: '' }));
  expect(searchNoteCatalogue(rows, { title: '', body: '独有关键词', version: '' }).map(note => note.id)).toEqual(['209']);
});it('title search ignores body text', () => {
  expect(searchNoteCatalogue(notes, { title: '接收者', body: '', version: '' })).toEqual([]);
});
it('body search ignores titles', () => {
  expect(searchNoteCatalogue(notes, { title: '', body: 'bubble', version: '' })).toEqual([]);
});
it('version filter combines and uses two decimals', () => {
  expect(searchNoteCatalogue(notes, { title: 'cct', body: '', version: '2' }).map(n => n.id)).toEqual(['10828']);
  expect(searchNoteCatalogue(notes, { title: '', body: '', version: 'unversioned' }).map(n => n.id)).toEqual(['10856']);
});
