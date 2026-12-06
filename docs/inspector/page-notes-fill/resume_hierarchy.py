"""Idempotent recovery after interrupted writes; read current notes, never old payloads."""
import concurrent.futures as cf
import json
import re
from pathlib import Path
from fill import api, notes
from hierarchy_rules import add_category_prefix, append_references, app_scope, audit, metadata


def run():
    current = notes(True)
    relations = api('/jet-rel/325')
    scope = app_scope(current, '/dev-server/src', json.loads(Path(__file__).with_name('audit-ours.json').read_text()))
    payloads = {}
    for note_id in scope:
        note = current[note_id]
        payload = add_category_prefix(note)
        if note.get('a67') == 'a60':
            want = {str(row['child_object_id']) for row in relations.get(note_id, []) if str(row['child_object_id']) in scope and current[str(row['child_object_id'])].get('a67') in ('a57', 'a61') and 'b58' in str(row.get('meta'))}
            payload = append_references(note, want, current)
        if payload:
            payloads[note_id] = payload
    Path('/tmp/hierarchy-followup/recovery-before.json').write_text(json.dumps({i: current[i] for i in payloads}, ensure_ascii=False))

    def save(item):
        note_id, payload = item
        fresh = api('/jet-cct/manual_notes/' + note_id)
        assert all(fresh.get(f) == current[note_id].get(f) for f in ('a55', 'a56', 'a59', 'a66', 'a67')), 'Concurrent edit #' + note_id
        api('/jet-cct/manual_notes/' + note_id, 'POST', payload)
        saved = api('/jet-cct/manual_notes/' + note_id)
        assert saved['a56'].replace('\r\n', '\n') == payload['a56'].replace('\r\n', '\n')
        assert saved.get('a66') == current[note_id].get('a66')
        assert saved.get('a67') == current[note_id].get('a67')
        assert metadata(saved).get('inspectorBindings') == metadata(current[note_id]).get('inspectorBindings')
        return note_id

    with cf.ThreadPoolExecutor(max_workers=8) as executor:
        verified = list(executor.map(save, payloads.items()))
    # Ensure every newly inserted explicit reference has a REL325 link, retaining other types.
    fresh = notes(True)
    needed = []
    for parent in scope:
        text = fresh[parent]['a56']
        for child in set(re.findall(r'^详见关联笔记：.*?#(\d+)\s*$', text, re.M)):
            if child not in scope or fresh[child].get('a67') not in ('a57', 'a61'):
                continue
            row = next((r for r in relations.get(parent, []) if str(r['child_object_id']) == child), None)
            types = set(re.findall(r'b5[678]', str((row or {}).get('meta'))))
            if 'b58' not in types:
                needed.append((parent, child, types | {'b58'}))
    def link(item):
        parent, child, types = item
        api('/jet-rel/325', 'POST', {'parent_id': int(parent), 'child_id': int(child), 'context': 'child', 'store_items_type': 'update', 'meta': {'a55': sorted(types)}})
        return [parent, child]
    with cf.ThreadPoolExecutor(max_workers=8) as executor:
        linked = list(executor.map(link, needed))
    final = audit(notes(True), scope, api('/jet-rel/325'))
    output = {'audit': final, 'recovery_verified': verified, 'links_verified': linked, 'visual_checks': [], 'draftbit_verified': False}
    Path('docs/inspector/page-notes-fill/hierarchy-audit-2026-12-06.json').write_text(json.dumps(output, ensure_ascii=False, indent=2))
    print('recovery', len(verified), 'links', len(linked), {k: len(v) if isinstance(v, (dict, list)) else v for k, v in final.items()}, flush=True)


if __name__ == '__main__':
    run()