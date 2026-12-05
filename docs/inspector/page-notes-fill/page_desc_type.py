"""Every page note of this project's apps sits in its page's 页面说明注释 (a63=b55), first in order. Only a63/a64/a59 binding tabOrder change."""
import json,sys,os,collections,concurrent.futures as cf
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from fill import notes,meta,api
import verify  # builds ALL and keys (read only)
R=notes(True);ALL=set(verify.ALL)
ids=sorted({i for k in ALL for i in verify.keys[k]},key=int)
log=[]
def fix(i):
 n=R[i];m=meta(n);ch=False
 for b in m.get('inspectorBindings',[]):
  if b['key'] in ALL and b.get('tabOrder')!=0: b['tabOrder']=0;ch=True
 body={'a63':'b55','a64':'0'}
 if ch: body['a59']=json.dumps(m,ensure_ascii=False)
 if n.get('a63')=='b55' and str(n.get('a64'))=='0' and not ch: return (i,'unchanged')
 api(f'/jet-cct/manual_notes/{i}','POST',body)
 s=api(f'/jet-cct/manual_notes/{i}')
 s=s[0] if isinstance(s,list) else s
 sm=meta(s)
 ok=s.get('a63')=='b55' and str(s.get('a64'))=='0' and all(b.get('tabOrder')==0 for b in sm.get('inspectorBindings',[]) if b['key'] in ALL) and s.get('a56')==n.get('a56') and len(sm.get('inspectorMarks',[]))==len(m.get('inspectorMarks',[]))
 return (i,f"{n.get('a63')}->b55 ok={ok}")
with cf.ThreadPoolExecutor(8) as ex: log=list(ex.map(fix,ids))
json.dump(log,open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'page-desc-type-2026-12-05.json'),'w'),ensure_ascii=False,indent=1)
print(len(ids),collections.Counter(x[1] for x in log))
