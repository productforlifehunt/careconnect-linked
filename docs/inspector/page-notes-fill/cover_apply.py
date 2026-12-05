import re,sys,json
sys.path.insert(0,'.')
from fill import notes,meta,api
R=notes();miss=json.load(open('cover-miss.json'))
lk=lambda i:str(R[i].get('a66')).lower()=='true'
clean=lambda t:re.sub(r'\s*#\d+\s*$','',t or '').strip()
log={'added':{},'skippedLocked':{},'renamed':[],'logic':[]}
for p,v in miss.items():
 v=[i for i in v if not clean(R[i]['a55']).startswith('重复记录') and '功能逻辑' not in R[i]['a55']]
 if not v:continue
 if lk(p): log['skippedLocked'][p]=v;continue
 t=(R[p].get('a56') or '').rstrip('\n')
 t=re.sub(r'^本页没有可见的读写元素。\s*','',t)
 n=len(re.findall(r'^读写元素\d+：',t,re.M))
 add='\n\n'.join(f'读写元素{n+j}：{clean(R[i]["a55"])} 见 #{i}' for j,i in enumerate(v,1))
 api(f'/jet-cct/manual_notes/{p}','POST',{'a56':(t+'\n\n' if t else '')+add+'\n'})
 have={str(c['child_object_id']) for c in api(f'/jet-rel/325/children/{p}')}
 for i in v:
  if i not in have: api('/jet-rel/325','POST',{'parent_id':int(p),'child_id':int(i),'context':'child','store_items_type':'update','meta':{'a55':['b58']}})
 log['added'][p]=v
ours=json.load(open('audit-ours.json'))
for i in ours:
 if i in R and R[i].get('a67')=='a57' and '整页' in R[i]['a55'] and not lk(i):
  nt=R[i]['a55'].replace('整页读写元素','主体内容').replace('整页详情','主体详情').replace('整页','主体')
  api(f'/jet-cct/manual_notes/{i}','POST',{'a55':nt});log['renamed'].append([i,R[i]['a55'],nt])
for l,o,pg in [('11640','运作原理页 · 页面 #1244','运作方式页 · 页面 #6207'),('11639','信任安全页 · 页面 #5685','信任与安全页 · 页面 #6365')]:
 t=R[l]['a56']
 if o in t and not lk(l): api(f'/jet-cct/manual_notes/{l}','POST',{'a56':t.replace(o,pg)});log['logic'].append(l)
 elif o in t: log['logic'].append(l+' LOCKED skipped')
json.dump(log,open('cover-log-2026-12-05.json','w'),ensure_ascii=False,indent=1)
print({k:len(v) for k,v in log.items()},log['skippedLocked'].keys(),log['logic'])
