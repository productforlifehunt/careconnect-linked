"""Convert old '本页页面/元素笔记' lists in our page notes into 动态/静态读写元素N references + REL325 b58 links. API content writes only."""
import sys,re,json,collections,difflib,time,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes(True)
ours=set(json.load(open('audit-ours.json')))&set(R)
lk=lambda i:str(R[i].get('a66')).lower()=='true'
def plain(t): return re.sub(r'<[^>]+>','',t or '')
def clean(t,i): return re.sub(r'\s*#'+i+r'\s*$','',(t or '').strip())
def u(t):b=t.encode('utf-16-le');return [b[k:k+2] for k in range(0,len(b),2)]
new={};links={}
for p in sorted(ours,key=int):
  if R[p].get('a67')!='a60':continue
  b=R[p]['a56'];ls=[l.strip() for l in b.replace('\r\n','\n').split('\n')]
  if not any(re.match(r'^\d+\.\s.*#\d+$',l) for l in ls):continue
  desc=None;see=[];els=[]
  for l in ls:
    if not l or l=='本页页面/元素笔记：':continue
    m=re.match(r'^(?:动态|静态)读写元素\d+：.*见\s*#(\d+)$',l) or re.match(r'^\d+\.\s.*#(\d+)$',l)
    if m:
      t=m.group(1)
      if t==p or t not in R:continue
      c=R[t].get('a67')
      if c in('a57','a61'):
        if t not in els:els.append(t)
      elif c in('a55','a59'):
        s=f'详见关联笔记：{clean(R[t]["a55"],t)} #{t}'
        if not any(x.endswith('#'+t) for x in see):see.append(s)
      else: print('skip cat',p,t,c)
      continue
    if l.startswith('详见关联笔记'):
      if l not in see:see.append(l);continue
      continue
    if desc is None:desc=l;continue
    print('UNEXPECTED',p,l[:80])
  k={'a57':0,'a61':0};refs=[]
  for t in els:
    c=R[t]['a67'];k[c]+=1
    refs.append(f'{"动态" if c=="a57" else "静态"}读写元素{k[c]}：{clean(R[t]["a55"],t)} 见 #{t}')
  body='\n\n'.join([desc]+(['\n'.join(see)] if see else [])+refs)+'\n'
  new[p]={'a56':body};links[p]=els
  mk=meta(R[p]).get('inspectorMarks')
  if mk:
    ops=difflib.SequenceMatcher(None,u(b),u(body),autojunk=False).get_opcodes()
    def mp(x):
      for tg,a1,a2,b1,b2 in ops:
        if a1<=x<a2 or (x==a2 and tg=='equal'):return b1+(x-a1 if tg=='equal' else min(x-a1,b2-b1))
      return len(u(body))
    def fit(x):
      if x.get('c')==-1:return x
      seg=b.encode('utf-16-le')[2*x['a']:2*x['b']].decode('utf-16-le').strip()
      j=body.find(seg)
      if seg and j>=0:
        a=len(body[:j].encode('utf-16-le'))//2;return dict(x,a=a,b=a+len(seg.encode('utf-16-le'))//2)
      print('NOFIND',p,repr(seg[:50]));return dict(x,a=mp(x['a']),b=mp(x['b']))
    m=meta(R[p]);m['inspectorMarks']=[fit(x) for x in mk];new[p]['a59']=json.dumps(m,ensure_ascii=False)
    for x,y in zip(mk,m['inspectorMarks']):
      if x.get('c')!=-1:
        ob=b.encode('utf-16-le')[2*x['a']:2*x['b']].decode('utf-16-le').strip();nb=body.encode('utf-16-le')[2*y['a']:2*y['b']].decode('utf-16-le')
        if ob!=nb:print('MARK DIFF',p,repr(ob[:40]),repr(nb[:40]))
print('pages',len(new),'locked',[p for p in new if lk(p)],'refs',sum(len(v) for v in links.values()))
print(new['11472']['a56'][:600])
if '--go' not in sys.argv:sys.exit()
json.dump({p:{f:R[p].get(f) for f in('a56','a59')} for p in new},open('pagefix-before-2026-12-06.json','w'),ensure_ascii=False)
def w(p):
  if lk(p):return p,'locked'
  for t in range(5):
    try:
      api(f'/jet-cct/manual_notes/{p}','POST',new[p]);g=api(f'/jet-cct/manual_notes/{p}');break
    except Exception: time.sleep(5)
  else:return p,'fail'
  have={str(c['child_object_id']) for c in api(f'/jet-rel/325/children/{p}')}
  for i in links[p]:
    if i not in have: api('/jet-rel/325','POST',{'parent_id':int(p),'child_id':int(i),'context':'child','store_items_type':'update','meta':{'a55':['b58']}})
  ok=(g.get('a56') or '').replace('\r\n','\n')==new[p]['a56']
  return p,'ok' if ok else 'mismatch'
with cf.ThreadPoolExecutor(4) as ex: res=list(ex.map(w,new))
print(collections.Counter(r for _,r in res),[x for x in res if x[1]!='ok'])
