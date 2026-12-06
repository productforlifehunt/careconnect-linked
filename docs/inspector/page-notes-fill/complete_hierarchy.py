"""Audit and repair existing /afresh note content; no schema changes or new notes.

Run without --apply to inspect a plan. Backups remain private under /tmp.
The protected-note exceptions are deliberately not authorized here.
"""
import concurrent.futures as cf
import copy
import json
import os
import re
import sys
import time
from pathlib import Path
from fill import api, notes
from hierarchy_rules import ELEMENT_CATEGORIES, add_category_prefix, app_scope, append_references, audit, element_references, locked, metadata, text_slice, title_without_id, utf16

WORK = Path('/tmp/note-audit')
WORK.mkdir(exist_ok=True)


def run():
    original = notes(True)
    current = copy.deepcopy(original)
    relations = api('/jet-rel/325')
    previously_verified = set(json.loads(Path(__file__).with_name('audit-ours.json').read_text()))
    scope = app_scope(current, '/dev-server/src', previously_verified)
    before = audit(current, scope, relations)
    (WORK / 'before.json').write_text(json.dumps(original, ensure_ascii=False))
    (WORK / 'relations-before.json').write_text(json.dumps(relations, ensure_ascii=False))
    fields = {}
    links = set()
    moved = []

    def save(note_id, payload):
        if locked(current[note_id]):
            raise ValueError(f'Locked #{note_id}')
        current[note_id].update(payload)
        fields.setdefault(note_id, {}).update(payload)

    def link(parent, child, kind):
        if child not in current:
            raise ValueError(f'Missing #{child}')
        links.add((parent, child, kind))

    def move(source, start, end, target, *, replace_target=False):
        """Move exact text and intersecting colors, retaining the section header/call."""
        source_note = current[source]
        target_note = current[target]
        if locked(source_note) or locked(target_note):
            raise ValueError('Locked movement')
        body = source_note['a56']
        fragment = body[start:end]
        replacement = f'详见关联笔记：{title_without_id(target_note)} #{target}\n'
        source_meta = metadata(source_note)
        target_meta = metadata(target_note)
        if replace_target and target_meta.get('inspectorMarks'):
            raise ValueError('Cannot replace colored target')
        prefix = f'类别：{ELEMENT_CATEGORIES[target_note["a67"]]}读写元素。\n'
        target_body = prefix if replace_target else target_note['a56'] + '\n\n'
        base = utf16(target_body)
        left, right, replacement_len = utf16(body[:start]), utf16(body[:end]), utf16(replacement)
        keep_marks = []
        target_marks = [] if replace_target else list(target_meta.get('inspectorMarks', []))
        for mark in source_meta.get('inspectorMarks', []):
            if mark.get('c') == -1:
                raise ValueError('Rich source requires individual review')
            a, b = mark['a'], mark['b']
            if a < left:
                bound = min(b, left)
                if a < bound:
                    keep_marks.append(dict(mark, a=a, b=bound))
            if b > right:
                keep_marks.append(dict(mark, a=max(a, right) + replacement_len - (right - left), b=b + replacement_len - (right - left)))
            lo, hi = max(a, left), min(b, right)
            if lo < hi:
                target_marks.append(dict(mark, a=base + lo - left, b=base + hi - left))
        source_meta['inspectorMarks'] = keep_marks
        target_meta['inspectorMarks'] = target_marks
        save(target, {'a56': target_body + fragment, 'a59': json.dumps(target_meta, ensure_ascii=False)})
        save(source, {'a56': body[:start] + replacement + body[end:], 'a59': json.dumps(source_meta, ensure_ascii=False)})
        link(source, target, 'b58')
        link(target, source, 'b57')
        moved.append({'from': source, 'to': target, 'characters': len(fragment)})

    # The original merged IDs have documented, not guessed, canonical successors.
    rules = current['10770']['a56']
    replacements = [
        ('《4》具体描述这个功能的全部操作、逻辑，以及和数据有关的显示，作为页面显示元素、显示逻辑和非显示逻辑的核对标准。', '《4》按页面和元素的操作顺序引用其唯一笔记；具体显示、读取、写入和数据调用写在对应动态或静态读写元素笔记里，通知推送和其他仍写所属逻辑。'),
        ('在某个页面、tab或部件里出现的显示、操作、保存和计算，一律写进该页面段落，不放其他。', '页面、tab或部件里的显示、操作、保存和计算，写进对应元素笔记；页面笔记和总功能逻辑笔记只引用，不放其他也不重复写。'),
        ('4）每段写法', '4）动态和静态读写元素笔记的每段写法'),
        ('《4》回答“用户在每个页面和部件看到什么、怎么操作、每一步读写什么、最后显示什么”。以页面和界面部件为单位组织全部操作链，不能把《3》的表清单、数据分层或几条公式改写一遍当作《4》。公式只是对应页面某个显示或操作中的一项，不能替代页面、列表、表单和保存流程。', '《4》按页面和部件组织完整操作链，引用页面及元素的唯一笔记；显示项、输入项、每一步读写和结果存放在对应元素笔记里，不能把《3》的表清单、数据分层或公式改写成《4》。'),
        ('十三、每个页面与tab必须写到哪些项目', '十三、页面与tab涉及的元素笔记必须写到哪些项目'),
        ('十四、所有出现的元素都要就地标注数据', '十四、所有元素都在自己的元素笔记里逐项标注数据'),
        ('新笔记正文是该条目原文整段搬入，文字和颜色不改；首尾🏀/⚽成对标记留在原笔记，不搬入新笔记。', '元素笔记接收该元素详情原文及原颜色；页面笔记只写一句页面说明和元素引用，不接收详情；首尾🏀/⚽成对标记留在原逻辑笔记。'),
        ('面板或卡片中某一块没有对应的单项总功能逻辑时，把该块写进所属复合总功能逻辑笔记，并关联到该页整页关联注释。', '面板或卡片某一块的详情写进该块的唯一元素笔记；所属复合总功能逻辑只写组合方式并引用，关联到该页整页关联注释。'),
        ('<每个显示项>[<逐项读取来源>]\n<操作按钮>[<实际动作>]：打开<弹窗名称>（动态读写元素1）。', '详见关联笔记：<页面笔记完整标题> #<页面笔记编号>'),
        ('<逐项显示与操作链，顺序同界面。>', '详见关联笔记：<页面tab笔记完整标题> #<页面tab笔记编号>'),
    ]
    for old, new in replacements:
        if old not in rules:
            raise ValueError('Latest #10770 differs; review it before editing')
        rules = rules.replace(old, new)
    save('10770', {'a56': rules})

    body = current['11635']['a56']
    body = body.replace('详见关联笔记：仪表板 · 查看全部按钮 #4999', '详见关联笔记：控制面板 · 查看全部按钮 #6132')
    body = body.replace('详见关联笔记：仪表板 · 布局组件标签 #4987', '详见关联笔记：控制面板 · 待办与消息统计卡片 #6424')
    save('11635', {'a56': body})
    link('11635', '6132', 'b58')
    link('11635', '6424', 'b58')

    # Four dashboard combinations: original details move to actual panel notes.
    for source, target, replace in [('11585', '3848', True), ('11586', '3810', True), ('11587', '10944', False), ('11588', '6424', True)]:
        body = current[source]['a56']
        start = body.index('《4》')
        start = body.index('\n', start) + 1
        move(source, start, len(body), target, replace_target=replace)

    # Each exact original section belongs to a matching existing element.
    sections = {
        '11635': [('=Care系列页首与主体：', '4138'), ('=移动底栏：', '6097'), ('=NotchSafety 外壳：', '6100'), ('=通用导航链接：', '32')],
        '11636': [('-研究方法对照页：', '5117')],
        '11638': [('-未找到页面：', '1966'), ('=加载占位：', '1513'), ('=页面错误提示：', '13')],
        '11641': [('=订单交付界面：', '4958'), ('=异步图文问答：', '4952'), ('=护理方案文档：', '3957')],
        '11644': [('=品牌标志：', '7'), ('=语言菜单：', '30')],
    }
    for source, entries in sections.items():
        for heading, target in entries:
            body = current[source]['a56']
            start = body.index('\n', body.index(heading)) + 1
            end = body.index('调用 ', start)
            move(source, start, end, target)

    # Individual fields of the two static information pages stay in their own notes.
    for source, selections in {
        '11639': [('页面标题[', '5672'), ('页面说明[', '5674'), ('保障标题[', '5681'), ('保障正文[', '5681'), ('保障标记[', '5681'), ('统计项目[', '5678'), ('联系邮箱[', '5693'), ('联系电话按钮[', '5693')],
        '11640': [('标题[', '1241'), ('步骤标题[', '1283'), ('步骤说明[', '1283'), ('步骤序号[', '1283'), ('寻找护理者[', '1290'), ('创建账户[', '1291')],
    }.items():
        for line_start, target in selections:
            body = current[source]['a56']
            match = re.search(r'^' + re.escape(line_start) + r'.*\n', body, re.M)
            if not match:
                raise ValueError(f'Missing explicit source line {source} {line_start}')
            move(source, match.start(), match.end(), target)

    # The discovery-page update already exists verbatim in the element note #7777.
    # Transfer only its colors, not a second copy of its text.
    source = '6500'
    body = current[source]['a56']
    start = body.index('【2026-11-11 地点功能更新】')
    end = body.index('动态读写元素18：', start)
    fragment = body[start:end].rstrip()
    target = '7777'
    target_body = current[target]['a56']
    if fragment not in target_body:
        raise ValueError('Discovery detail no longer matches its existing canonical element')
    base = utf16(target_body[:target_body.index(fragment)])
    left, right = utf16(body[:start]), utf16(body[:end])
    source_meta = metadata(current[source])
    target_meta = metadata(current[target])
    keep = []
    for mark in source_meta.get('inspectorMarks', []):
        a, b = mark['a'], mark['b']
        if a < left:
            keep.append(dict(mark, b=min(b, left)))
        if b > right:
            keep.append(dict(mark, a=max(a, right) - (right - left), b=b - (right - left)))
        lo, hi = max(a, left), min(b, right)
        if lo < hi:
            target_meta.setdefault('inspectorMarks', []).append(dict(mark, a=base + lo - left, b=base + hi - left))
    source_meta['inspectorMarks'] = keep
    save(target, {'a59': json.dumps(target_meta, ensure_ascii=False)})
    save(source, {'a56': body[:start] + body[end:], 'a59': json.dumps(source_meta, ensure_ascii=False)})
    link(source, target, 'b58')
    moved.append({'from': source, 'to': target, 'characters': len(fragment), 'already_present': True})

    # Add missing exact category prefixes without guessing dynamic/static semantics.
    skipped = []
    for note_id in sorted(scope, key=int):
        note = current[note_id]
        if note.get('a67') not in ELEMENT_CATEGORIES:
            continue
        try:
            payload = add_category_prefix(note)
            if payload:
                save(note_id, payload)
            elif locked(note) and not note['a56'].startswith('类别：'):
                skipped.append({'id': note_id, 'reason': 'locked category prefix'})
        except ValueError as error:
            skipped.append({'id': note_id, 'reason': str(error)})

    # Include every existing in-scope element relation, without changing its type.
    for page in before['pages']:
        note = current[page]
        want = {str(row['child_object_id']) for row in relations.get(page, []) if str(row['child_object_id']) in scope and current[str(row['child_object_id'])].get('a67') in ELEMENT_CATEGORIES and 'b58' in str(row.get('meta'))}
        want |= {child for parent, child, kind in links if parent == page and kind == 'b58' and current[child].get('a67') in ELEMENT_CATEGORIES}
        payload = append_references(note, want, current)
        if payload:
            save(page, payload)

    # Remove identical uncolored reference lines from composite notes only.
    for note_id in scope:
        note = current[note_id]
        if note.get('a67') not in ('a55', 'a59') or locked(note) or metadata(note).get('inspectorMarks'):
            continue
        seen = set()
        output = []
        for line in note['a56'].splitlines(keepends=True):
            if line.startswith('详见关联笔记：'):
                if line.strip() in seen:
                    continue
                seen.add(line.strip())
            output.append(line)
        body = ''.join(output)
        if body != note['a56']:
            save(note_id, {'a56': body})

    plan = {'scope': sorted(scope, key=int), 'before': before, 'writes': len(fields), 'links': len(links), 'moved': moved, 'skipped': skipped}
    (WORK / 'plan.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2))
    (WORK / 'payloads.json').write_text(json.dumps(fields, ensure_ascii=False))
    print(json.dumps({key: value for key, value in plan.items() if key not in ('scope', 'before')}, ensure_ascii=False), flush=True)
    if '--apply' not in sys.argv:
        return

    # Re-read immediately before every write; preserve concurrent manual changes.
    def write(item):
        note_id, payload = item
        latest = api('/jet-cct/manual_notes/' + note_id)
        for field in ('a55', 'a56', 'a59', 'a66', 'a67'):
            if latest.get(field) != original[note_id].get(field):
                return {'id': note_id, 'status': 'concurrent change, untouched'}
        api('/jet-cct/manual_notes/' + note_id, 'POST', payload)
        saved = api('/jet-cct/manual_notes/' + note_id)
        for field, expected in payload.items():
            if field == 'a59':
                if metadata(saved) != metadata({'a59': expected}):
                    return {'id': note_id, 'status': 'metadata mismatch'}
            elif (saved.get(field) or '').replace('\r\n', '\n') != expected.replace('\r\n', '\n'):
                return {'id': note_id, 'status': 'text mismatch'}
        return {'id': note_id, 'status': 'verified'}

    with cf.ThreadPoolExecutor(max_workers=8) as executor:
        results = []
        for index, result in enumerate(executor.map(write, fields.items()), 1):
            results.append(result)
            if index % 100 == 0:
                print('readback', index, '/', len(fields), flush=True)
            (WORK / 'write-results.json').write_text(json.dumps(results, ensure_ascii=False))
    failures = [result for result in results if result['status'] != 'verified']
    if failures:
        raise RuntimeError(f'Write failures: {failures}')
    relation_results = []
    for parent, child, kind in sorted(links):
        rows = api('/jet-rel/325/children/' + parent)
        row = next((row for row in rows if str(row['child_object_id']) == child), None)
        kinds = set(re.findall(r'b5[678]', str((row or {}).get('meta'))))
        if kind not in kinds:
            api('/jet-rel/325', 'POST', {'parent_id': int(parent), 'child_id': int(child), 'context': 'child', 'store_items_type': 'update', 'meta': {'a55': sorted(kinds | {kind})}})
        relation_results.append([parent, child, kind])
    after_notes = notes(True)
    after_relations = api('/jet-rel/325')
    after = audit(after_notes, app_scope(after_notes, '/dev-server/src', previously_verified), after_relations)
    summary = {'before': before, 'after': after, 'writes': results, 'relations': relation_results, 'moved': moved, 'skipped': skipped, 'visual_checks': [], 'draftbit_verified': False}
    Path('docs/inspector/page-notes-fill/hierarchy-audit-2026-12-06.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2))
    print('FINAL', json.dumps({key: len(value) if isinstance(value, (dict, list)) else value for key, value in after.items()}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    run()