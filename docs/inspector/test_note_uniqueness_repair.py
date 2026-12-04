import importlib.util
import json
import re
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    'note_repair', Path(__file__).with_name('repair-note-uniqueness-2026-12-04.py')
)
if spec is None or spec.loader is None:
    raise RuntimeError('Repair module is missing')
repair = importlib.util.module_from_spec(spec)
spec.loader.exec_module(repair)


class RepairRules(unittest.TestCase):
    def test_reference_number_adjacent_to_chinese_is_replaced(self):
        mapping = {'11400': '11332'}
        result = re.sub(
            r'#(\d+)(?!\d)',
            lambda match: '#' + mapping.get(match[1], match[1]),
            'Today #11400今日卡，其他 #114001 保留',
        )
        self.assertEqual(result, 'Today #11332今日卡，其他 #114001 保留')

    def test_protected_coloured_text_keeps_utf16_coordinates_after_reference_change(self):
        text = '⚽️旧引用 #11400\n红色原文'
        start = repair.ulen(text.split('红色原文')[0])
        note = {
            '_ID': '100', 'a56': text,
            'a59': json.dumps({'inspectorMarks': [{'a': start, 'b': start + 4, 'c': 0}]}),
        }
        repair.rewrite(note, text.replace('#11400', '#11332'))
        mark = repair.meta(note)['inspectorMarks'][0]
        self.assertEqual(mark['c'], 0)
        self.assertEqual(repair.uslice(note['a56'], mark['a'], mark['b']), '红色原文')

    def test_unauthorized_protected_text_cannot_be_removed(self):
        note = {'_ID': '100', 'a56': '红色原文',
                'a59': json.dumps({'inspectorMarks': [{'a': 0, 'b': 4, 'c': 0}]})}
        with self.assertRaises(AssertionError):
            repair.rewrite(note, '不同正文')

    def test_authorized_yellow_reference_keeps_colour_after_number_replacement(self):
        text = '详见关联笔记：新手引导 #11380'
        note = {'_ID': '11562', 'a56': text,
                'a59': json.dumps({'inspectorMarks': [{'a': 0, 'b': len(text), 'c': 1}]})}
        repair.rewrite(note, text.replace('#11380', '#11353'))
        marks = repair.meta(note)['inspectorMarks']
        self.assertEqual(len(marks), 1)
        self.assertEqual(marks[0]['c'], 1)
        self.assertEqual(repair.uslice(note['a56'], marks[0]['a'], marks[0]['b']),
                         '详见关联笔记：新手引导 #11353')


if __name__ == '__main__':
    unittest.main()