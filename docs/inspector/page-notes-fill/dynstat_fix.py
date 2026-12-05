import sys,re,json,difflib,time,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import api,meta
ours=json.load(open('audit-ours.json'))
def u(x):b=x.encode('utf-16-le');return [b[k:k+2] for k in range(0,len(b),2)]
def get(i):
 for t in range(5):
  try:return api(f'/jet-cct/manual_notes/{i}')
  except Exception as e:
   if '404' in str(e):return None
   time.sleep(5)
DUP=re.compile(r'^((?:<p>)?类别：[动静]态读写元素。(?:</p>|\n))(?:(?:<p>)?类别：[动静]态读写元素。(?:</p>|\n))+')
BARE=re.compile(r'整页读写元素')
def fix(i):
 n=get(i)
 if not n:return None
 ch={}
 t=n.get('a56') or '';t2=DUP.sub(r'\1',t);t2=BARE.sub('主体内容',t2)
 a=n.get('a55') or '';a2=BARE.sub('主体内容',a)
 if a2!=a:ch['a55']=a2
 if t2!=t:
  ch['a56']=t2;m=meta(n)
  if m.get('inspectorMarks'):
   ops=difflib.SequenceMatcher(None,u(t),u(t2),autojunk=False).get_opcodes()
   def mp(x):
    for tg,a1,a2_,b1,b2 in ops:
     if a1<=x<a2_ or (x==a2_ and tg=='equal'):return b1+(x-a1 if tg=='equal' else 0)
    return len(u(t2))
   m['inspectorMarks']=[dict(x,a=mp(x['a']),b=mp(x['b'])) if x.get('c')!=-1 else x for x in m['inspectorMarks']]
   ch['a59']=json.dumps(m,ensure_ascii=False)
 if not ch:return 'same'
 for k in range(5):
  try:api(f'/jet-cct/manual_notes/{i}','POST',ch);break
  except Exception:time.sleep(5)
 g=get(i);return 'ok' if all((g.get(f) or '')==v for f,v in ch.items() if f!='a59') else 'BAD'
with cf.ThreadPoolExecutor(4) as ex: r=dict(zip(ours,ex.map(fix,ours)))
import collections;print(collections.Counter(r.values()),[i for i,v in r.items() if v=='BAD'])
# final audit via single GETs
with cf.ThreadPoolExecutor(6) as ex: N=dict(zip(ours,ex.map(get,ours)))
bare=[];dup=[];nolab=[]
for i,n in N.items():
 if not n:continue
 p=re.sub('<[^>]+>','',(n.get('a55') or '')+'\n'+(n.get('a56') or ''))
 if re.search(r'(?<![动静]态)读写元素',p):bare.append(i)
 if len(re.findall(r'类别：[动静]态读写元素。',p))>1:dup.append(i)
 if n.get('a67')=='a57' and not re.search(r'[动静]态读写元素',p):nolab.append(i)
print('bare',len(bare),bare[:20],'dup',len(dup),'nolab',len(nolab))
json.dump({i:n for i,n in N.items() if n},open('/tmp/dyn-final.json','w'),ensure_ascii=False)
