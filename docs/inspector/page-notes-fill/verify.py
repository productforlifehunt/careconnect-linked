"""Every page of this project's apps has exactly one 页面 (a60) note; references exist."""
import json,re,sys,collections,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from fill import notes,meta,api,K,CARE,S,PAGES,HUBKEYS
CAREP=["/","/accompanied","/accompanied/:id","/ai-companion","/articles","/articles/:id","/auth","/awared","/awared/:id","/bookings","/calendar","/care-circle","/care-circle/:id","/cared-ones","/cared-ones/:id"]+[f"/cared-ones/:id/{c}" for c in ["medicine","checkin","check-in","tips","tasks","plan","notes","emergency","location","documents","info-card","family-voice"]]+["/cared","/cared/:id","/caregiver-setting","/caregiver/:id","/cart","/community","/community/:id","/coped","/coped/:id","/dashboard","/delete-after-read","/facilities/:id/edit","/facilities/new","/facility/:id","/favorite-caregiver","/find","/how-it-works","/inbox","/join/:id","/onboarding","/order-confirmation","/reset-password","/resources","/safed","/safed/:id","/search","/search-care-facility","/search-caregiver","/search-local-caregiver","/search-remote-caregiver","/settings","/share/card/:id","/share/note","/tasks","/trust-safety","/xianyu-listings","/*"]
SAFE=["/","/onboarding","/map","/places","/circle","/circle/:id","/assistant","/inbox","/me","/auth","/join/:id","*"]
ESM=["/","/screening","/log","/log/hourly","/log/daily","/entries","/help","/me"]
ALL=K(CAREP,CARE)+K(SAFE,['notchsafety'])+K(ESM,['esm_survey'])+K(['/'],['researcher','consent','sick','progress'])+K(S['modules']+S['lessons']+S['sections'],CARE)+HUBKEYS
R=notes(True);keys=collections.defaultdict(list)
for n in R.values():
 if n.get('a67')!='a60':continue
 for b in meta(n).get('inspectorBindings',[]): keys[b['key']].append(n['_ID'])
bad=[(k,keys[k]) for k in ALL if len(set(keys[k]))!=1]
print('page keys',len(ALL),'with exactly one page note',len(ALL)-len(bad))
for k,v in bad: print('BAD',k,v)
distinct=sorted({keys[k][0] for k in ALL if len(set(keys[k]))==1},key=int)
print('distinct page notes',len(distinct))
missing=[]
for i in distinct:
 for ref in re.findall(r'#(\d+)',R[i].get('a56') or ''):
  if ref not in R: missing.append((i,ref))
print('dangling refs',missing[:20],len(missing))
