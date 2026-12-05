import json,re,sys,os,collections,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import notes,meta,api
OUR={'challenged','carecnc','notchsafety','esm_survey','researcher','consent','sick','progress'}
R=notes(True)
def sites(n):
 s=set()
 for b in meta(n).get('inspectorBindings',[]):
  s|=set(re.findall(r'__site=([\w-]+)',str(b.get('key',''))+str(b.get('page',''))))
 return s
ours={i for i,n in R.items() if sites(n)&OUR}
cat=collections.Counter(R[i].get('a67') for i in ours);print('ours',len(ours),cat)
pages={i for i in ours if R[i].get('a67')=='a60'}
logic=[i for i in ours if R[i].get('a67') in('a58','a59')]
print('pages',len(pages),'logic',len(logic))
with cf.ThreadPoolExecutor(16) as ex:
 ch=dict(zip(logic+sorted(pages),ex.map(lambda i:api(f'/jet-rel/325/children/{i}'),logic+sorted(pages))))
json.dump(ch,open('/tmp/audit-ch.json','w'))
out={'logic_bad':[],'page_inline':[],'page_bad_ref':[],'dup_el':[]}
for i in logic:
 kids=[str(c['child_object_id']) for c in ch[i]]
 for k in kids+re.findall(r'#(\d+)',R[i].get('a56') or ''):
  if k not in R: out['logic_bad'].append((i,k,'missing'));continue
  n=R[k]
  if n.get('a67')=='a60' and k not in pages: out['logic_bad'].append((i,k,'otherapp page'))
  if n.get('a67')!='a60' and re.search(r'页面）|整页|页面$',n.get('a55') or ''): out['logic_bad'].append((i,k,'page-like non-a60 '+n['a55'][:30]))
 pk=[k for k in kids if k in pages]
 if len(pk)!=len(set(pk)): out['logic_bad'].append((i,'dup page link'))
for i in pages:
 for ln in (R[i].get('a56') or '').splitlines():
  s=re.sub(r'<[^>]+>','',ln).strip()
  if not s:continue
  if re.match(r'(读写元素\d+：.* 见 #\d+|详见关联笔记：.*#\d+)$',s):continue
  if re.match(r'读写元素\d+',s): out['page_inline'].append((i,s[:80]))
 for m in re.finditer(r'读写元素\d+：.*?见 #(\d+)',R[i].get('a56') or ''):
  k=m.group(1)
  if k not in R or R[k].get('a67') not in('a57',): out['page_bad_ref'].append((i,k,R.get(k,{}).get('a67'),(R.get(k,{}).get('a55') or '')[:30]))
by=collections.defaultdict(set)
for i in ours:
 if R[i].get('a67')!='a57':continue
 for b in meta(R[i]).get('inspectorBindings',[]):
  if b.get('scope')=='page' or str(b.get('key','')).startswith('page|'):continue
  by[b['key']].add(i)
out['dup_el']=[(k,sorted(v,key=int)) for k,v in by.items() if len(v)>1]
t=collections.defaultdict(set)
for i in ours:
 if R[i].get('a67')=='a57': t[re.sub(r'\s*#\d+\s*$','',R[i].get('a55') or '')].add(i)
out['dup_title']=[(k,sorted(v,key=int)) for k,v in t.items() if len(v)>1]
for k,v in out.items(): print(k,len(v)); [print('  ',x) for x in v[:15]]
json.dump(out,open('audit-out.json','w'),ensure_ascii=False,indent=1)
