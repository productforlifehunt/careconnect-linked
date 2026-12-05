import sys,re,json,difflib,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import api,meta
N=json.load(open('/tmp/dyn-final.json'))
kind=lambda i:('静态' if '类别：静态读写元素' in (N.get(i,{}).get('a56') or '') else '动态')
B=re.compile(r'(?<![动静]态)读写元素')
def u(x):b=x.encode('utf-16-le');return [b[k:k+2] for k in range(0,len(b),2)]
def fixtext(i,t):
 out=[]
 for l in t.split('\n'):
  r=re.findall(r'#(\d+)',l);k=kind(r[-1]) if r and r[-1] in N and N[r[-1]].get('a67')=='a57' else (kind(i) if N[i].get('a67')=='a57' else '动态')
  out.append(B.sub(k+'读写元素',l))
 return '\n'.join(out)
res={}
for i,n in N.items():
 ch={}
 for f in('a55','a56'):
  t=n.get(f) or '';t2=fixtext(i,t)
  if t2!=t:ch[f]=t2
 if 'a56' in ch and meta(n).get('inspectorMarks'):
  m=meta(n);t,t2=n['a56'],ch['a56'];ops=difflib.SequenceMatcher(None,u(t),u(t2),autojunk=False).get_opcodes()
  def mp(x):
   for tg,a1,a2,b1,b2 in ops:
    if a1<=x<a2 or (x==a2 and tg=='equal'):return b1+(x-a1 if tg=='equal' else 0)
   return len(u(t2))
  m['inspectorMarks']=[dict(x,a=mp(x['a']),b=mp(x['b'])) if x.get('c')!=-1 else x for x in m['inspectorMarks']]
  ch['a59']=json.dumps(m,ensure_ascii=False)
 if ch:res[i]=ch
print(len(res))
def w(i):
 api(f'/jet-cct/manual_notes/{i}','POST',res[i]);g=api(f'/jet-cct/manual_notes/{i}')
 return all(g.get(f)==v for f,v in res[i].items() if f!='a59') and not B.search(re.sub('<[^>]+>','',(g.get('a55') or '')+(g.get('a56') or '')))
with cf.ThreadPoolExecutor(3) as ex: ok=dict(zip(res,ex.map(w,res)))
print(sum(ok.values()),'/',len(ok),[i for i,v in ok.items() if not v])
