"""Two specifically authorized corrections; keep locked state and unrelated colors."""
import json
from pathlib import Path
from fill import api
from hierarchy_rules import metadata, utf16


def replace_span(note, start, end, replacement):
    text = note['a56']
    left, right = utf16(text[:start]), utf16(text[:end])
    delta = utf16(replacement) - (right - left)
    meta = metadata(note)
    marks = []
    for mark in meta.get('inspectorMarks', []):
        if mark.get('c') == -1:
            raise ValueError('Rich document requires separate review')
        a, b = mark['a'], mark['b']
        if a < left:
            marks.append(dict(mark, b=min(b, left)))
        if b > right:
            marks.append(dict(mark, a=max(a, right) + delta, b=b + delta))
    meta['inspectorMarks'] = marks
    return {'a56': text[:start] + replacement + text[end:], 'a59': json.dumps(meta, ensure_ascii=False)}


def write(note_id, old, payload):
    fresh = api('/jet-cct/manual_notes/' + note_id)
    for field in ('a55', 'a56', 'a59', 'a66', 'a67'):
        if fresh.get(field) != old.get(field):
            raise ValueError('Concurrent edit; no write: #' + note_id)
    api('/jet-cct/manual_notes/' + note_id, 'POST', payload)
    saved = api('/jet-cct/manual_notes/' + note_id)
    assert saved.get('a66') == old.get('a66')
    assert saved.get('a55') == old.get('a55')
    assert saved.get('a67') == old.get('a67')
    assert metadata(saved).get('inspectorBindings') == metadata(old).get('inspectorBindings')
    for field, expected in payload.items():
        if field == 'a59':
            assert metadata(saved) == metadata({'a59': expected})
        else:
            assert saved[field].replace('\r\n', '\n') == expected.replace('\r\n', '\n')
    return saved


def run():
    backup = Path('/tmp/hierarchy-followup/authorized-before.json')
    rows = {note_id: api('/jet-cct/manual_notes/' + note_id) for note_id in ('6331', '6866', '11082')}
    backup.parent.mkdir(exist_ok=True)
    backup.write_text(json.dumps(rows, ensure_ascii=False))
    results = []
    note = rows['6331']
    text = note['a56']
    if '《来源与共用》' in text:
        start = text.index('《来源与共用》')
        end = text.index('动态读写元素5：', start)
        payload = replace_span(note, start, end, '')
        updated = dict(note, **payload)
        payload = replace_span(updated, 0, 0, '新手引导页供ChallengeD、CareCNC和Notch Safety用户填写初始设置。\n\n')
        write('6331', note, payload)
        results.append({'id': '6331', 'result': 'incorrect foreign-app source removed; other references retained'})
    note = rows['6866']
    text = note['a56']
    fragment = '紧急应答后将请求通知标为已读[CCT185 a59=「Yes」(b55)]。'
    if fragment in text:
        start = text.index(fragment)
        end = start + len(fragment)
        target = rows['11082']
        target_text = target['a56'] + '\n\n'
        base = utf16(target_text)
        left, right = utf16(text[:start]), utf16(text[:end])
        target_meta = metadata(target)
        for mark in metadata(note).get('inspectorMarks', []):
            lo, hi = max(left, mark['a']), min(right, mark['b'])
            if lo < hi:
                target_meta.setdefault('inspectorMarks', []).append(dict(mark, a=base + lo - left, b=base + hi - left))
        write('11082', target, {'a56': target_text + fragment + '\n', 'a59': json.dumps(target_meta, ensure_ascii=False)})
        write('6866', note, replace_span(note, start, end, '紧急应答操作详见笔记#11082。'))
        results.append({'id': '6866', 'target': '11082', 'result': 'exact read-mark detail moved; lock remains true'})
    Path('docs/inspector/page-notes-fill/authorized-hierarchy-2026-12-06.json').write_text(json.dumps(results, ensure_ascii=False, indent=2))
    print(json.dumps(results, ensure_ascii=False))


if __name__ == '__main__':
    run()