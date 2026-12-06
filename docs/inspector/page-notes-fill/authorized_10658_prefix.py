"""Only the category prefix authorized for locked note #10658 on 2026-12-06."""
import json
from pathlib import Path
from fill import api
from authorized_hierarchy_followup import write
from hierarchy_rules import add_category_prefix, metadata, text_slice


def authorized_payload(note):
    if str(note.get('_ID')) != '10658' or note.get('a67') != 'a57':
        raise ValueError('Authorization only covers dynamic note #10658')
    # Ignore the lock only to compute this exact insertion; never write the lock.
    return add_category_prefix(dict(note, a66='false'))


def run():
    before = api('/jet-cct/manual_notes/10658')
    payload = authorized_payload(before)
    saved = write('10658', before, payload) if payload else before
    prefix = '类别：动态读写元素。\n'
    assert saved['a56'].startswith(prefix)
    if payload:
        assert saved['a56'][len(prefix):] == before['a56']
        for old, new in zip(metadata(before).get('inspectorMarks', []), metadata(saved).get('inspectorMarks', [])):
            assert old.get('c') == new.get('c')
            assert text_slice(before['a56'], old['a'], old['b']) == text_slice(saved['a56'], new['a'], new['b'])
    assert all((saved.get(key) or '') == (value or '') for key, value in before.items() if key not in ('a56', 'a59', 'cct_modified'))
    result = {'note_id': '10658', 'changed': bool(payload), 'original_body_preserved': True, 'colors_preserved': True, 'locked': saved.get('a66'), 'bindings_preserved': metadata(saved).get('inspectorBindings') == metadata(before).get('inspectorBindings')}
    Path(__file__).with_name('authorized-10658-prefix-2026-12-06.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    run()