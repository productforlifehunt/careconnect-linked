import json
import tempfile
import unittest
from pathlib import Path
from hierarchy_rules import add_category_prefix, append_references, app_scope, audit, metadata, text_slice


class HierarchyRulesTest(unittest.TestCase):
    def test_dynamic_and_static_use_exact_stored_categories(self):
        self.assertEqual(add_category_prefix({'a67': 'a57', 'a56': '读取CCT187'})['a56'], '类别：动态读写元素。\n读取CCT187')
        self.assertEqual(add_category_prefix({'a67': 'a61', 'a56': '固定标题'})['a56'], '类别：静态读写元素。\n固定标题')

    def test_locked_note_is_never_changed_by_batch_request(self):
        self.assertIsNone(add_category_prefix({'a67': 'a57', 'a56': '原文', 'a66': 'true'}))

    def test_10658_authorization_adds_only_dynamic_prefix_and_keeps_lock(self):
        from authorized_10658_prefix import authorized_payload
        note = {'_ID': '10658', 'a67': 'a57', 'a56': '原文😀红字', 'a66': 'true', 'a59': json.dumps({'inspectorMarks': [{'a': 4, 'b': 6, 'c': 0}], 'inspectorBindings': [{'key': 'site|challenged-all', 'locked': True}]})}
        result = authorized_payload(note)
        self.assertEqual(result['a56'], '类别：动态读写元素。\n原文😀红字')
        self.assertNotIn('a66', result)
        self.assertEqual(metadata(result)['inspectorBindings'], metadata(note)['inspectorBindings'])
        mark = metadata(result)['inspectorMarks'][0]
        self.assertEqual(text_slice(result['a56'], mark['a'], mark['b']), '红字')
        with self.assertRaises(ValueError):
            authorized_payload(dict(note, _ID='10659'))

    def test_existing_colored_words_survive_prefix_with_utf16_offsets(self):
        before = {'a67': 'a57', 'a56': '😀红字', 'a59': json.dumps({'inspectorMarks': [{'a': 2, 'b': 4, 'c': 0}]})}
        after = add_category_prefix(before)
        mark = metadata(after)['inspectorMarks'][0]
        self.assertEqual(text_slice(after['a56'], mark['a'], mark['b']), '红字')

    def test_page_has_unique_reference_per_element_and_independent_numbering(self):
        notes = {'1': {'a67': 'a57', 'a55': '姓名 #1'}, '2': {'a67': 'a61', 'a55': '固定标题 #2'}}
        result = append_references({'a56': '动态读写元素1：姓名 见 #1'}, ['1', '1', '2'], notes)['a56']
        self.assertEqual(result.count('见 #1'), 1)
        self.assertIn('静态读写元素1：固定标题 见 #2', result)

    def test_deleted_reference_is_rejected_not_guessed(self):
        with self.assertRaises(ValueError):
            append_references({'a56': ''}, ['6413'], {})

    def test_foreign_app_only_source_binding_is_excluded(self):
        with tempfile.TemporaryDirectory() as root:
            Path(root, 'shared.tsx').write_text('')
            notes = {'1': {'a59': json.dumps({'inspectorBindings': [{'key': 'site|afresh-all'}, {'key': 'source|shared.tsx|1|div'}]})}, '2': {'a59': json.dumps({'inspectorBindings': [{'key': 'source|shared.tsx|1|div'}]})}}
            self.assertEqual(app_scope(notes, root), {'2'})

    def test_audit_detects_duplicate_page_and_element_positions(self):
        notes = {str(i): {'a67': category, 'a56': '', 'a59': json.dumps({'inspectorBindings': [{'key': key}]})} for i, category, key in [(1, 'a60', 'page|/dashboard?__site=challenged'), (2, 'a60', 'page|/dashboard?__site=challenged'), (3, 'a57', 'source|card.tsx|1|div'), (4, 'a61', 'source|card.tsx|1|div')]}
        result = audit(notes, set(notes), {})
        self.assertEqual(result['duplicate_page_positions']['page|/dashboard?__site=challenged'], ['1', '2'])
        self.assertEqual(result['duplicate_element_positions']['source|card.tsx|1|div'], ['3', '4'])

    def test_hex_colors_are_not_deleted_note_references(self):
        result = audit({'1': {'a56': '颜色 #0EA5E9，引用 #6413'}}, {'1'}, {})
        self.assertEqual(result['missing_ids'], [['1', '6413']])


if __name__ == '__main__':
    unittest.main()