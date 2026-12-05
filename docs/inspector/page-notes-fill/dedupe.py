"""Merge duplicate 动态读写元素 notes (same file:line:tag) used by our page notes; fix page refs."""
import re,sys,json,collections
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes()
a=json.load(open('audit2.json'));els=a['els']
def locs(n):
 out=set()
 for b in meta(n).get('inspectorBindings',[]):
  k=str(b.get('key',''))
  if k.startswith('source|'):
   p=k.split('|');out.add((p[1],p[2],p[3].lower()))
  elif k.startswith('el|'):
   m=re.search(r'((?:pages|components)/[\w/.-]+\.tsx):(\d+)\|(\w+)',k)
   if m: out.add((m.group(1),m.group(2),m.group(3).lower()))
 return out
par={i:{i} for i in els}
def f(x):
 while par[x]!={x} and min(par[x])!=x: x=min(par[x])
 return x
g=collections.defaultdict(set)
for i in els:
 for l in locs(R[i]): g[l].add(i)
# union-find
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
lk=lambda i:str(R[i].get('a66')).lower()=='true'
print('groups',len(G),'notes',sum(map(len,G)),'locked groups',sum(any(map(lk,v)) for v in G))
json.dump(G,open('dup-groups.json','w'))
for v in G[:8]: print([(i,R[i]['a55'][:22],len(R[i].get('a56') or ''),lk(i)) for i in v])
