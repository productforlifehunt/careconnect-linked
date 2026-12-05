"""Set CCT324 a67=a61 (静态读写元素) for our App's static element notes; copy their related-list order to the new static panel. API writes only."""
import sys,re,json,collections,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import notes,meta,api
def plain(t): return re.sub(r'<[^>]+>','',t or '')
R=notes(True)
ours=[i for i in json.load(open('audit-ours.json')) if i in R]
def kind(n):
 m=re.match(r'\s*类别：(动态|静态)读写元素',plain(n.get('a56')))
 return m and m.group(1)
st=[i for i in ours if kind(R[i])=='静态']
dy=[i for i in ours if kind(R[i])=='动态']
print('static',len(st),collections.Counter(R[i].get('a67') for i in st),'dynamic',len(dy),collections.Counter(R[i].get('a67') for i in dy))
print('static titles with 动态',[i for i in st if '动态读写元素' in plain(R[i].get('a55'))][:20])
print('dynamic titles with 静态',[i for i in dy if '静态读写元素' in plain(R[i].get('a55'))][:20])
if len(sys.argv)<2: sys.exit()
json.dump({i:{'a67':R[i].get('a67'),'a59':R[i].get('a59')} for i in st},open('static-cat-before-2026-12-05.json','w'),ensure_ascii=False)
def one(i):
 m=meta(R[i]);o=m.get('inspectorRelatedOrder') or {}
 add={k[:-len('b58-elements')]+'b58-static':v for k,v in o.items() if k.endswith('|b58-elements')}
 body={'a67':'a61'}
 if add: m['inspectorRelatedOrder']={**o,**add};body['a59']=json.dumps(m,ensure_ascii=False)
 for t in range(4):
  try:
   api(f'/jet-cct/manual_notes/{i}','POST',body);g=api(f'/jet-cct/manual_notes/{i}')
   if g.get('a67')=='a61':return i,'ok'
  except Exception as e: err=str(e)
 return i,'fail'
with cf.ThreadPoolExecutor(6) as ex: res=list(ex.map(one,[i for i in st if R[i].get('a67')!='a61']))
print(collections.Counter(r for _,r in res),[i for i,r in res if r!='ok'])
