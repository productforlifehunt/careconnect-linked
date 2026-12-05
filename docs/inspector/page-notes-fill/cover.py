import re,sys,json,collections
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes(True)
pk={}
for i,n in R.items():
 if n.get('a67')=='a60':
  for b in meta(n).get('inspectorBindings',[]):
   m=re.match(r'page\|([^?]*)\?__site=(challenged|carecnc)$',b['key'])
   if m: pk[m.group(1)]=i
norm=lambda p:re.sub(r'/\d+(?=/|$)','/:id',p)
miss=collections.defaultdict(set)
for i,n in R.items():
 if n.get('a67')!='a57':continue
 for b in meta(n).get('inspectorBindings',[]):
  m=re.match(r'el\|(/[^|]*)\|',b['key'])
  if not m:continue
  p=pk.get(norm(m.group(1).split('?')[0]))
  if p and '#'+i not in (R[p].get('a56') or ''): miss[p].add(i)
print('pages with missing',len(miss),sum(map(len,miss.values())))
for p,v in miss.items(): print(p,R[p]['a55'][:25],len(v),[R[i]['a55'][:18] for i in list(v)[:4]])
json.dump({k:sorted(v,key=int) for k,v in miss.items()},open('cover-miss.json','w'))
whole=[(i,R[i]['a55']) for i in json.load(open('audit-ours.json')) if i in R and R[i].get('a67')!='a60' and '整页' in (R[i].get('a55') or '')]
print('整页 titles',whole)
