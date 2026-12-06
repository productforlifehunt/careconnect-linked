"""Content-only note hierarchy helpers; never infer fields, categories or relations."""
import json
import os
import re

OUR_SITES = {'challenged', 'carecnc', 'notchsafety', 'esm_survey', 'researcher', 'consent', 'sick', 'progress'}
ELEMENT_CATEGORIES = {'a57': '动态', 'a61': '静态'}


def metadata(note):
    value = note.get('a59') or {}
    return json.loads(value) if isinstance(value, str) else value


def locked(note):
    return str(note.get('a66') or '').lower() in ('true', '1')


def utf16(text):
    return len(text.encode('utf-16-le')) // 2


def text_slice(text, start, end):
    return text.encode('utf-16-le')[2 * start:2 * end].decode('utf-16-le')


def app_scope(notes, source_root, previously_verified=()):
    result = set()
    for note_id, note in notes.items():
        explicit = False
        foreign = False
        current_source = False
        for binding in metadata(note).get('inspectorBindings', []):
            key = binding.get('key') or ''
            sites = set(re.findall(r'__site=([\w-]+)', key))
            explicit |= bool(sites & OUR_SITES) or key == 'site|challenged-all'
            foreign |= bool(sites - OUR_SITES) or key == 'site|afresh-all'
            file = (binding.get('source') or {}).get('file') or ''
            if key.startswith('source|'):
                file = key.split('|')[1]
            if file:
                current_source |= os.path.isfile(os.path.join(source_root, file))
        if explicit or ((current_source or note_id in previously_verified) and not foreign):
            result.add(note_id)
    return result


def title_without_id(note):
    return re.sub(r'\s*#\d+\s*$', '', note.get('a55') or '').strip()


def element_references(text):
    return [(kind, note_id) for kind, note_id in re.findall(r'(动态|静态)读写元素\d+：.*?见\s*#(\d+)', text)]


def reference_line(note_id, notes, ordinal):
    note = notes[note_id]
    kind = ELEMENT_CATEGORIES[note['a67']]
    return f'{kind}读写元素{ordinal}：{title_without_id(note)} 见 #{note_id}'


def add_category_prefix(note):
    """Prepend the stored category, retaining every existing character and color."""
    kind = ELEMENT_CATEGORIES.get(note.get('a67'))
    if not kind or locked(note):
        return None
    body = note.get('a56') or ''
    prefix = f'类别：{kind}读写元素。\n'
    if body.startswith(prefix.rstrip('\n')):
        return None
    if body.startswith('类别：'):
        raise ValueError('Conflicting existing category prefix; requires individual review')
    meta = metadata(note)
    if any(mark.get('c') == -1 for mark in meta.get('inspectorMarks', [])):
        raise ValueError('Rich document requires individual review')
    shift = utf16(prefix)
    meta['inspectorMarks'] = [dict(mark, a=mark['a'] + shift, b=mark['b'] + shift) for mark in meta.get('inspectorMarks', [])]
    return {'a56': prefix + body, 'a59': json.dumps(meta, ensure_ascii=False)}


def append_references(note, ids, notes):
    """Only append proven element IDs; never renumber or rewrite existing colored lines."""
    if locked(note):
        return None
    body = note.get('a56') or ''
    references = element_references(body)
    have = {note_id for _, note_id in references}
    counts = {kind: max([int(x) for x in re.findall(kind + r'读写元素(\d+)：', body)] or [0]) for kind in ELEMENT_CATEGORIES.values()}
    lines = []
    for note_id in sorted(set(ids) - have, key=int):
        if note_id not in notes or notes[note_id].get('a67') not in ELEMENT_CATEGORIES:
            raise ValueError(f'Invalid element reference #{note_id}')
        kind = ELEMENT_CATEGORIES[notes[note_id]['a67']]
        counts[kind] += 1
        lines.append(reference_line(note_id, notes, counts[kind]))
    return {'a56': body + '\n\n' + '\n\n'.join(lines) + '\n'} if lines else None


def audit(notes, scope, relations):
    report = {'notes': len(scope), 'pages': [], 'missing_ids': [], 'missing_prefix': [], 'page_missing_references': {}, 'wrong_reference_categories': [], 'duplicate_element_positions': {}, 'duplicate_page_positions': {}, 'reverse_references': []}
    elements = {}
    pages = {}
    for note_id in sorted(scope, key=int):
        note = notes[note_id]
        body = note.get('a56') or ''
        category = note.get('a67')
        for target in set(re.findall(r'#(\d+)\b', body)):
            if target not in notes:
                report['missing_ids'].append([note_id, target])
        if category in ELEMENT_CATEGORIES:
            if not body.startswith(f'类别：{ELEMENT_CATEGORIES[category]}读写元素。'):
                report['missing_prefix'].append(note_id)
            if re.search(r'本项.*规则见笔记.*不重复展开', body):
                report['reverse_references'].append(note_id)
        for binding in metadata(note).get('inspectorBindings', []):
            key = binding.get('key') or ''
            if category in ELEMENT_CATEGORIES and key.startswith(('source|', 'el|')):
                elements.setdefault(key, set()).add(note_id)
            if category == 'a60' and key.startswith('page|'):
                pages.setdefault(key, set()).add(note_id)
        if category != 'a60':
            continue
        report['pages'].append(note_id)
        have = {target for _, target in element_references(body)}
        want = {str(row['child_object_id']) for row in relations.get(note_id, []) if str(row['child_object_id']) in scope and notes[str(row['child_object_id'])].get('a67') in ELEMENT_CATEGORIES and 'b58' in str(row.get('meta'))}
        if want - have:
            report['page_missing_references'][note_id] = sorted(want - have, key=int)
        for kind, target in element_references(body):
            if target not in notes or ELEMENT_CATEGORIES.get(notes[target].get('a67')) != kind:
                report['wrong_reference_categories'].append([note_id, kind, target])
    report['page_addresses'] = len(pages)
    report['duplicate_element_positions'] = {key: sorted(ids, key=int) for key, ids in elements.items() if len(ids) > 1}
    report['duplicate_page_positions'] = {key: sorted(ids, key=int) for key, ids in pages.items() if len(ids) > 1}
    return report