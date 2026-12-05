import sys,re,json,collections,concurrent.futures as cf
sys.path.insert(0,'.')
import dynstat as D
from dynstat import R,ours,plain,api
D.DYN=re.compile(D.DYN.pattern+r'|WPUser\.|user_display_name|当前登录用户',re.I)
EL={i:D.isdyn(R[i].get('a56')) for i in ours if R[i].get('a67')=='a57'}
K=lambda d:'动态读写元素' if d else '静态读写元素'
new={}  # id -> {a55,a56}
LAB=re.compile(r'(?:动态|静态)读写元素(\d+)')
# B page notes
pos={}
REF=re.compile(r'(?:动态|静态)?读写元素\d+：(.*?见 #(\d+))')
for i in ours:
 if R[i].get('a67')!='a60':continue
 cnt={True:0,False:0};t=R[i].get('a56') or ''
 def f(m):
  k=m.group(2);d=EL.get(k,True);cnt[d]+=1;pos.setdefault(k,(d,cnt[d]));n=pos[k][1] if pos[k][0]==d else cnt[d];return f'{K(d)}{cnt[d]}：'+LAB.sub(lambda q:f'{K(d)}{n}',m.group(1))
 t2=REF.sub(f,t)
 if t2!=t:new[i]={'a56':t2}
# A element notes
LAB=re.compile(r'(?:动态|静态)读写元素(\d+)')
for i,d in EL.items():
 ch={}
 for fld in('a55','a56'):
  t=R[i].get(fld) or ''
  t2=LAB.sub(lambda m:f'{K(d)}{pos[i][1] if i in pos else m.group(1)}',t)
  if t2!=t:ch[fld]=t2
 if not LAB.search(plain(R[i].get('a55'))+plain(R[i].get('a56'))):
  ch['a56']=f'<p>类别：{K(d)}。</p>'+(R[i].get('a56') or '') if (R[i].get('a56') or '').lstrip().startswith('<') else f'类别：{K(d)}。\n'+(R[i].get('a56') or '')
 if ch:new[i]=ch
# C logic notes
SYM=re.compile(r'^(?:<[^>]+>)*\s*(?:\[\]|=-|=|-|\+|\*|#|【|🏀|⚽)')
for i in ours:
 if R[i].get('a67') not in('a55','a59'):continue
 t=R[i].get('a56') or '';L=t.split('\n');kind={}
 for j,l in enumerate(L):
  m=re.search(r'^(?:<[^>]+>)*\s*=(?!-).*?（动态读写元素(\d+)）',l)
  if not m:continue
  blk=[l]
  for l2 in L[j+1:]:
   if SYM.match(l2) and re.search(r'（(页面|动态读写元素|通知推送|其他)',l2):break
   blk.append(l2)
  ids=re.findall(r'#(\d+)',blk[0])
  d=EL[ids[0]] if ids and ids[0] in EL else D.isdyn('\n'.join(blk))
  kind.setdefault(m.group(1),d)
 if not kind or all(kind.values()):continue
 # renumber per kind, separately per Care/Notch block by order of first appearance
 mp={};cnt={True:0,False:0}
 for n,d in kind.items(): cnt[d]+=1;mp[n]=(d,cnt[d])
 t2=re.sub(r'动态读写元素(\d+)',lambda m:f'{K(mp[m.group(1)][0])}{mp[m.group(1)][1]}' if m.group(1) in mp else m.group(0),t)
 if t2!=t:new[i]={'a56':t2}
c=collections.Counter(R[i]['a67'] for i in new);print('changes',len(new),c,'static logic',sum(1 for i in new if R[i]['a67'] in('a55','a59')))
locked=[i for i in new if D.lk(i)];print('locked',locked)
import difflib
from fill import meta
def u(t):b=t.encode('utf-16-le');return [b[k:k+2] for k in range(0,len(b),2)]
def remap(i):
 if 'a56' not in new[i]:return
 m=meta(R[i]);mk=m.get('inspectorMarks')
 if not mk:return
 sm=difflib.SequenceMatcher(None,u(R[i].get('a56') or ''),u(new[i]['a56']),autojunk=False)
 ops=sm.get_opcodes()
 def mp(x):
  for tg,a1,a2,b1,b2 in ops:
   if a1<=x<a2 or (x==a2 and tg=='equal'):return b1+(x-a1 if tg=='equal' else min(x-a1,b2-b1))
  return len(u(new[i]['a56']))
 m['inspectorMarks']=[dict(x,a=mp(x['a']),b=mp(x['b'])) if x.get('c')!=-1 else x for x in mk]
 new[i]['a59']=json.dumps(m,ensure_ascii=False)
for i in list(new):remap(i)
print('marks remapped',sum('a59' in v for v in new.values()))
if '--go' in sys.argv:
 json.dump({i:{f:R[i].get(f) for f in('a55','a56','a59')} for i in new},open('dynstat-before-rerun.json','w'),ensure_ascii=False)
 def w(i):
  import time
  for t in range(5):
   try:
    api(f'/jet-cct/manual_notes/{i}','POST',new[i]);g=api(f'/jet-cct/manual_notes/{i}');break
   except Exception as e: time.sleep(5)
  else: return False
  return all((g.get(f) or '')==v for f,v in new[i].items() if f!='a59') and ('a59' not in new[i] or meta(g).get('inspectorMarks')==json.loads(new[i]['a59'])['inspectorMarks'])
 with cf.ThreadPoolExecutor(4) as ex: ok=dict(zip(new,ex.map(w,new)))
 print('readback ok',sum(ok.values()),'/',len(ok),[i for i,v in ok.items() if not v][:20])
