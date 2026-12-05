import re,sys,json,collections,os
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes()
a=json.load(open('audit2.json'));els=a['els']
def locs(n):
 out=set()
 for b in meta(n).get('inspectorBindings',[]):
  k=str(b.get('key',''))
  if k.startswith('source|'):
   p=k.split('|');out.add((p[1],p[2],p[3].lower(),''))
  elif k.startswith('el|'):
   m=re.search(r'((?:pages|components)/[\w/.-]+\.tsx):(\d+)\|(\w+)(?:\|(.*))?$',k)
   if m: out.add((m.group(1),m.group(2),m.group(3).lower(),m.group(4) or ''))
 return out
g=collections.defaultdict(set)
for i in els:
 for l in locs(R[i]): g[l].add(i)
P={i:i for i in els}
def find(x):
 while P[x]!=x: P[x]=P[P[x]];x=P[x]
 return x
for v in g.values():
 v=list(v)
 for o in v[1:]: P[find(o)]=find(v[0])
G=collections.defaultdict(list)
for i in els: G[find(i)].append(i)
G=[sorted(v,key=int) for v in G.values() if len(v)>1]
stub=lambda i:bool(re.match(r'\s*本项显示、读取与写入规则见笔记#',R[i].get('a56') or ''))
plan=[]
for v in G:
 elk=[i for i in v if any(b['key'].startswith('el|') for b in meta(R[i])['inspectorBindings'])]
 cand=[i for i in (elk or v) if not stub(i)] or elk or v
 K=max(cand,key=lambda i:len(R[i].get('a56') or ''))
 plan.append((K,[i for i in v if i!=K]))
print(len(plan))
for K,L in plan: print(K,R[K]['a55'][:20],'<-',[(i,R[i]['a55'][:20]) for i in L])
if sys.argv[1:]!=['go']: sys.exit()
log=[]
ourn=set(json.load(open('audit-ours.json')))
for K,L in plan:
 mk=meta(R[K]);have={b['key'] for b in mk['inspectorBindings']}
 for l in L:
  for b in meta(R[l])['inspectorBindings']:
   if b['key'] not in have: b=dict(b,id=K);mk['inspectorBindings'].append(b);have.add(b['key'])
 api(f'/jet-cct/manual_notes/{K}','POST',{'a59':json.dumps(mk,ensure_ascii=False)})
 kp={p['parent_object_id'] for p in api(f'/jet-rel/325/parents/{K}')}
 for l in L:
  for p in api(f'/jet-rel/325/parents/{l}'):
   if p['parent_object_id'] not in kp:
    api('/jet-rel/325','POST',{'parent_id':int(p['parent_object_id']),'child_id':int(K),'context':'child','store_items_type':'update','meta':p['meta']});kp.add(p['parent_object_id'])
  for c in api(f'/jet-rel/325/children/{l}'):
   api('/jet-rel/325','POST',{'parent_id':int(K),'child_id':int(c['child_object_id']),'context':'child','store_items_type':'update','meta':c['meta']})
 log.append({'keep':K,'merged':L,'keepTitle':R[K]['a55'],'mergedTitles':[R[l]['a55'] for l in L],'mergedBodies':[R[l].get('a56') for l in L]})
json.dump(log,open('merge-log-2026-12-05.json','w'),ensure_ascii=False,indent=1)
mp={l:K for K,L in plan for l in L}
for i in ourn:
 t=R[i].get('a56') or ''
 n=re.sub(r'#(\d+)',lambda m:'#'+mp.get(m.group(1),m.group(1)),t)
 if R[i].get('a67')=='a60':
  seen=set();out=[];j=0
  for ln in n.split('\n'):
   m=re.match(r'读写元素\d+：(.*) 见 #(\d+)$',ln)
   if m:
    if m.group(2) in seen: continue
    seen.add(m.group(2));j+=1
    nm=re.sub(r'\s*#\d+\s*$','',R[m.group(2)]['a55']) if m.group(2) in R else m.group(1)
    ln=f'读写元素{j}：{nm} 见 #{m.group(2)}'
   out.append(ln)
  n=re.sub(r'\n{3,}','\n\n','\n'.join(out))
 if n!=t: api(f'/jet-cct/manual_notes/{i}','POST',{'a56':n});print('ref fix',i)
for l in mp: api(f'/jet-cct/manual_notes/{l}','DELETE');print('deleted',l)
