import sys,re,json,time,collections,concurrent.futures as cf
sys.path.insert(0,'.')
from fill import notes,api
import stub_bodies as s
R=notes()
for r in ['6858','3848','3810','9004']: print(r,R[r]['a67'],R[r]['a55'])
new={i:'\n'.join(v)+'\n' for i,v in s.B.items()}
if '--go' not in sys.argv: print(new['3848']);sys.exit()
json.dump({i:R[i]['a56'] for i in new},open('stub-before-2026-12-06.json','w'),ensure_ascii=False)
def w(i):
  for t in range(5):
    try:
      api(f'/jet-cct/manual_notes/{i}','POST',{'a56':new[i]});g=api(f'/jet-cct/manual_notes/{i}');break
    except Exception: time.sleep(5)
  else: return i,'fail'
  have={str(c['child_object_id']) for c in api(f'/jet-rel/325/children/{i}')}
  for r in sorted(set(re.findall(r'#(\d+)',new[i]))-{i}):
    if r not in have: api('/jet-rel/325','POST',{'parent_id':int(i),'child_id':int(r),'context':'child','store_items_type':'update','meta':{'a55':['b57']}})
  return i,'ok' if (g['a56'] or '').replace('\r\n','\n')==new[i] else 'mismatch'
with cf.ThreadPoolExecutor(4) as ex: res=list(ex.map(w,new))
print(collections.Counter(r for _,r in res),[x for x in res if x[1]!='ok'])
