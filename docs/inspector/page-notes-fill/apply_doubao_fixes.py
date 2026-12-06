"""2026-12-06 Doubao checklist: API data fixes inside our App scope only; locked notes untouched."""
import json,re,concurrent.futures as cf
from fill import api,meta
from hierarchy_rules import locked,append_references
R=json.load(open('/tmp/fix/before.json'));S=set(json.load(open('docs/inspector/page-notes-fill/audit-ours.json')))
from hierarchy_rules import app_scope
S=app_scope(R,'/dev-server/src',S)
def is_el(b): return b.get('scope')=='element' or str(b.get('key','')).startswith(('el|','source|'))
jobs={}
for i in S:
 n=R[i];m=meta(n)
 if n.get('a67') in('a55','a59') and not locked(n) and any(is_el(b) for b in m.get('inspectorBindings',[])):
  m['inspectorBindings']=[b for b in m['inspectorBindings'] if not is_el(b)];jobs[i]={'a59':json.dumps(m,ensure_ascii=False)}
 if n.get('a67')=='a57' and not n.get('a63') and not locked(n): jobs.setdefault(i,{})['a63']='b55'
NEW='仪表板 · 被护理者总结卡片'
jobs['4974']={'a55':NEW}
p=R['12040'];body=p['a56'].replace(R['4974']['a55'],NEW)
extra=append_references(dict(p,a56=body),{'10566'},R)
jobs['12040']={'a56':(extra or {'a56':body})['a56']}
def go(it):
 i,pl=it;api('/jet-cct/manual_notes/'+i,'POST',pl);s=api('/jet-cct/manual_notes/'+i)
 for k,v in pl.items():
  got=s.get(k);assert (json.loads(got) if k=='a59' else (got or '').replace('\r\n','\n'))==(json.loads(v) if k=='a59' else v.replace('\r\n','\n')),(i,k)
 return i
with cf.ThreadPoolExecutor(8) as ex: done=list(ex.map(go,jobs.items()))
api('/jet-rel/325','POST',{'parent_id':12040,'child_id':10566,'context':'child','store_items_type':'update','meta':{'a55':['b58']}})
api('/jet-cct/manual_notes/12059','DELETE')
try: api('/jet-cct/manual_notes/12059');gone=False
except RuntimeError: gone=True
print('written',len(done),'12059 deleted',gone)
