"""Move element details out of page notes into the element notes; colors move with the text. API content writes only."""
import sys,json,re,time
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes(True)
U=lambda s:len(s.encode('utf-16-le'))//2
def paras(b): return [p for p in re.split(r'\r?\n\r?\n',b)]
# page: (new desc or None, {paragraph prefix: target id or None to drop})
PLAN={
'1':('社区页展示当前App的社区讨论帖子，可发帖、赞踩和评论。',{'社区页动态读写元素':None,'创建：':'10412','隔离：':'4832','帖子卡：':'4832','赞踩：':'4841','评论：':'4893','依据：':None}),
'6197':('文章页展示当前App的社区文章，可发布、赞踩，并编辑或删除本人文章。',{'文章页动态读写元素':None,'创建：':'10478','隔离：':'2273','文章卡显示':'2273','文章赞踩':'2375','依据：':None}),
'6385':(None,{'计划存在 CCT187':'10569','REL190 将被护理者':'10569','《推送接收》':'10655','每次签到写入 CCT161':'10394','选择 AI 后':None,'《提醒对象显示':None,'页面内容内不再显示':None}),
'6135':('觉察页展示认知篇文章列表，可搜索和按分类筛选。',{'觉察页 · 页面':None,'本页 /awared':'SPLIT6135'}),
'6137':('护理页展示护理篇文章列表，可搜索和按分类筛选。',{'护理页 · 页面':None,'本页 /cared':'SPLIT6137'}),
}
SPLIT={'SPLIT6135':{'显示：':'6181','点击：':'6181','输入：':'6175'},'SPLIT6137':{'显示：':'6519','点击：':'6519','输入：':'6257'}}
adds={};newpage={}
def segmarks(n,s,e):
  out=[]
  for x in meta(n).get('inspectorMarks') or []:
    if x.get('c')==-1:continue
    a,b=max(x['a'],s),min(x['b'],e)
    if a<b: out.append(dict(x,a=a-s,b=b-s))
  return out
for p,(desc,rules) in PLAN.items():
  b=R[p]['a56'];keep=[];off=0;moved=set()
  pieces=re.split(r'(\r?\n\r?\n)',b)
  pos=0
  for k,piece in enumerate(pieces):
    s=pos;pos+=U(piece)
    if k%2:continue
    hit=[v for pre,v in rules.items() if piece.strip().startswith(pre)]
    if not hit: keep.append(piece);continue
    t=hit[0]
    if t is None: continue
    if t.startswith('SPLIT'):
      lp=0
      for line in re.split(r'(\r?\n)',piece):
        ls=s+lp;lp+=U(line)
        tt=[v for pre,v in SPLIT[t].items() if line.startswith(pre)]
        if tt: adds.setdefault(tt[0],[]).append((line,segmarks(R[p],ls,ls+U(line))))
      continue
    adds.setdefault(t,[]).append((piece,segmarks(R[p],s,s+U(piece))))
  if desc: keep=[desc]+keep
  body='\n\n'.join(x.strip('\r\n') for x in keep)+'\n'
  # remap kept marks by locating text
  mk=[]
  for x in meta(R[p]).get('inspectorMarks') or []:
    seg=b.encode('utf-16-le')[2*x['a']:2*x['b']].decode('utf-16-le').strip()
    j=body.find(seg)
    if seg and j>=0: mk.append(dict(x,a=U(body[:j]),b=U(body[:j])+U(seg)))
  m=meta(R[p]);m['inspectorMarks']=mk;newpage[p]={'a56':body,'a59':json.dumps(m,ensure_ascii=False)}
newel={}
for t,items in adds.items():
  b=(R[t]['a56'] or '').replace('\r\n','\n').rstrip('\n');mk=list(meta(R[t]).get('inspectorMarks') or [])
  if (R[t]['a56'] or '')!=b: # CR removal shifts marks: relocate
    old=R[t]['a56'];mk2=[]
    for x in mk:
      if x.get('c')==-1: mk2.append(x);continue
      seg=old.encode('utf-16-le')[2*x['a']:2*x['b']].decode('utf-16-le');j=b.find(seg.replace('\r\n','\n'))
      if j>=0: mk2.append(dict(x,a=U(b[:j]),b=U(b[:j])+U(seg.replace('\r\n','\n'))))
    mk=mk2
  for text,ms in items:
    text=text.replace('\r\n','\n').strip('\n');b+='\n\n';o=U(b)
    # marks were computed on CRLF text; recompute by locating marked substrings
    for x in ms: mk.append(dict(x,a=o+x['a'],b=o+x['b']))
    b+=text
  m=meta(R[t]);m['inspectorMarks']=mk;newel[t]={'a56':b+'\n','a59':json.dumps(m,ensure_ascii=False)}
crlf=any('\r\n' in t for its in adds.values() for t,_ in its)
print('targets',{t:len(v) for t,v in adds.items()},'crlf in moved',crlf)
for p in newpage: print('---',p,newpage[p]['a56'][:300])
if '--go' in sys.argv:
  json.dump({i:{f:R[i].get(f) for f in('a56','a59')} for i in list(newpage)+list(newel)},open('movedetail-before-2026-12-06.json','w'),ensure_ascii=False)
  for i,v in list(newel.items())+list(newpage.items()):
    api(f'/jet-cct/manual_notes/{i}','POST',v);g=api(f'/jet-cct/manual_notes/{i}')
    print(i,(g['a56'] or '').replace('\r\n','\n')==v['a56'])
