"""Move old line-based element keys to stable slot keys using scanned pages. Only exact, unique matches; locked notes skipped."""
import json,glob,sys,collections,concurrent.futures as cf
from fill import api,meta
from hierarchy_rules import locked,app_scope
R={n['_ID']:n for n in api('/jet-cct/manual_notes',params={'per_page':200,'page':1})}
S=app_scope(R,'/dev-server/src',json.load(open('docs/inspector/page-notes-fill/audit-ours.json')))
byfp=collections.defaultdict(list)  # (file,tag,digest)->[(path,key,line)]
byline={}
for f in glob.glob('/dev-server/.lovable-tmp/slots/*.json'):
 d=json.load(open(f));path=d['path'];cnt=collections.Counter(x['fp'] for x in d['rows'])
 for x in d['rows']:
  parts=x['fp'].split(':')
  if len(parts)!=5 or parts[4]!='1' or cnt[x['fp']]!=1: continue
  file,line,_,dig,_=parts
  byfp[(file,x['tag'],dig)].append((path,x['key'],int(line),x['text']))
  byline[(path,f'{file}:{line}',x['tag'])]=(x['key'],dig,int(line),x['text'])
plan={};skipped_locked=set();ambiguous=0
for i in S:
 n=R[i]
 if n.get('a67') not in('a57','a61'):continue
 bs=meta(n).get('inspectorBindings',[]);new=[];old=set()
 for b in bs:
  k=b.get('key','')
  if k.startswith('source|') and b.get('source'):
   s=b['source'];hits={(p,key) for p,key,_,_ in byfp.get((s['file'],s['tag'],s['digest']),[])}
   if len(hits)==1:
    p,key=hits.pop();new.append({'key':key,'id':i,'scope':'element','page':p,'label':b.get('label',''),'source':s,'locked':True});old.add(k)
   elif len(hits)>1: ambiguous+=1
  elif k.startswith('el|') and '.tsx:' in k:
   _,p,fl,tag=k.split('|')[:4]
   h=byline.get((p,fl,tag.split('@')[0]))
   if h:
    key,dig,line,_=h;f=fl.split(':')[0]
    new.append({'key':key,'id':i,'scope':'element','page':p,'label':b.get('label',''),'source':{'file':f,'line':line,'endLine':line,'tag':tag,'digest':dig},'locked':True});old.add(k)
 if new:
  if locked(n): skipped_locked.add(i);continue
  have={b['key'] for b in bs}
  keep=[b for b in bs if b['key'] not in old]
  keep+= [b for b in {x['key']:x for x in new}.values() if b['key'] not in have]
  plan[i]=keep
# R1: a slot key may belong to one element note only
owner=collections.defaultdict(set)
for i,bs in plan.items():
 for b in bs:
  if b.get('scope')=='element' and '|visible-slot|' in b['key']: owner[b['key']].add(i)
for i in S:
 if i in plan or R[i].get('a67') not in('a57','a61'):continue
 for b in meta(R[i]).get('inspectorBindings',[]):
  if b['key'] in owner: owner[b['key']].add(i)
conflict={k:sorted(v) for k,v in owner.items() if len(v)>1}
bad={i for v in conflict.values() for i in v}
plan={i:v for i,v in plan.items() if i not in bad}
print('notes to migrate',len(plan),'locked skipped',sorted(skipped_locked),'ambiguous',ambiguous,'conflict keys',len(conflict))
json.dump({'conflict':conflict,'locked':sorted(skipped_locked)},open('docs/inspector/page-notes-fill/slot-migrate-report.json','w'),ensure_ascii=False,indent=1)
if '--apply' in sys.argv:
 def go(it):
  i,bs=it;m=meta(R[i]);m['inspectorBindings']=bs
  api('/jet-cct/manual_notes/'+i,'POST',{'a59':json.dumps(m,ensure_ascii=False)})
  s=api('/jet-cct/manual_notes/'+i);assert meta(s)['inspectorBindings']==bs and s['a56']==R[i]['a56'];return i
 with cf.ThreadPoolExecutor(8) as ex: print('written',len(list(ex.map(go,plan.items()))))
