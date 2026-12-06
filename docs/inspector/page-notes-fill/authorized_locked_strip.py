"""User authorized 2026-12-06: remove only element bindings from 7 locked logic notes; a56, marks, lock unchanged."""
import json
from fill import api,meta
IDS=['10590','6856','6866','10589','6858','6859','6861']
def is_el(b): return b.get('scope')=='element' or str(b.get('key','')).startswith(('el|','source|'))
for i in IDS:
 n=api('/jet-cct/manual_notes/'+i);m=meta(n);before=len(m.get('inspectorBindings',[]))
 m['inspectorBindings']=[b for b in m.get('inspectorBindings',[]) if not is_el(b)]
 api('/jet-cct/manual_notes/'+i,'POST',{'a59':json.dumps(m,ensure_ascii=False)})
 s=api('/jet-cct/manual_notes/'+i);sm=meta(s)
 assert s['a56']==n['a56'] and s.get('a66')==n.get('a66') and sm.get('inspectorMarks')==meta(n).get('inspectorMarks') and not any(is_el(b) for b in sm['inspectorBindings'])
 print(i,before,'->',len(sm['inspectorBindings']))
