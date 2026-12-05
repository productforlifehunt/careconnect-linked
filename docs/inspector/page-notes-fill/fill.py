"""Give every page of this project's apps exactly one 页面 (a67=a60) note. API content writes only; no schema change."""
import os,json,re,sys,collections,requests
D=os.path.dirname(os.path.abspath(__file__))
B='https://app.challenged-dementia.com/afresh/wp-json'
A=(os.environ['WP_ADMIN_USER'],os.environ['WP_ADMIN_APP_PASSWORD']);H={'User-Agent':'curl/8'}
def api(p,m='GET',j=None,params=None):
 r=requests.request(m,B+p,auth=A,headers=H,json=j,params=params,timeout=300)
 if r.status_code>=400: raise RuntimeError(f'{m} {p} {r.status_code} {r.text[:300]}')
 return r.json()
def meta(n):
 a=n.get('a59')
 if isinstance(a,str):
  try:return json.loads(a)
  except:return {}
 return a or {}
CACHE='/tmp/pnfill-notes.json'
def notes(refresh=False):
 if refresh or not os.path.exists(CACHE):
  json.dump(api('/jet-cct/manual_notes',params={'per_page':200,'page':1}),open(CACHE,'w'),ensure_ascii=False)
 return {n['_ID']:n for n in json.load(open(CACHE))}
SRC='/dev-server/src/'
def resolve(spec,frm):
 if spec.startswith('@/'): base=SRC+spec[2:]
 elif spec.startswith('.'): base=os.path.normpath(os.path.join(os.path.dirname(frm),spec))
 else: return None
 for ext in ['','.tsx','.ts','/index.tsx','/index.ts']:
  if os.path.isfile(base+ext): return base+ext
def closure(start):
 seen=set();st=[SRC+start]
 while st:
  f=st.pop()
  if f in seen:continue
  seen.add(f)
  for m in re.finditer(r'''(?:from|import\()\s*["']([^"']+)["']''',open(f).read()):
   r=resolve(m.group(1),f)
   if not r:continue
   rel=r[len(SRC):]
   if not rel.endswith('.tsx') or not rel.startswith(('pages/','components/')) or rel.startswith(('components/ui/','components/layout/')):continue
   st.append(r)
 return {f[len(SRC):] for f in seen}
CARE=('challenged','carecnc')
def K(paths,sites): return [f"page|{p}?__site={s}" for p in paths for s in sites]
S=json.load(open(os.path.join(D,'slug-paths.json')))
PAGES=[
 dict(name='控制面板页',keys=K(['/dashboard'],CARE),file='pages/Dashboard.tsx',app='b57',desc='控制面板页是登录后的个人首页，汇总被护理者、今日日程、今日智能简报和个人状态。'),
 dict(name='课程模块页',keys=K(S['modules'],CARE),file='pages/Resources.tsx',lines=(391,475),app='b57',desc='课程模块页展示资源中心一个模块的课程列表和学习进度。'),
 dict(name='课程页',keys=K(S['lessons']+S['sections'],CARE),file='pages/Resources.tsx',lines=(476,829),app='b57',desc='课程页展示资源中心一节课程的正文、要点和小测验；打开章节网址时只显示该章节。'),
 dict(name='闲鱼展示页',keys=K(['/xianyu-listings'],CARE),file='pages/XianyuListings.tsx',app='b57',desc='闲鱼展示页并排展示闲鱼商品截图原图和英文翻译图。'),
 dict(name='问卷首页',keys=K(['/'],['esm_survey']),file='pages/esm/EsmToday.tsx',app='b55',desc='问卷首页展示失智症护理者的一周研究说明、今天的记录入口和资料设置入口。'),
 dict(name='初始问卷页',keys=K(['/screening'],['esm_survey']),file='pages/esm/EsmScreening.tsx',app='b55',desc='初始问卷页供参与者填写并提交初始问卷。'),
 dict(name='记录入口页',keys=K(['/log'],['esm_survey']),file='pages/esm/EsmLogEntry.tsx',app='b55',desc='记录入口页供参与者选择记录每小时照护事件或每日照护总结。'),
 dict(name='每小时记录页',keys=K(['/log/hourly'],['esm_survey']),file='pages/esm/EsmHourlyLog.tsx',app='b55',desc='每小时记录页供参与者填写并保存一条每小时照护事件。'),
 dict(name='每日记录页',keys=K(['/log/daily'],['esm_survey']),file='pages/esm/EsmDailyLog.tsx',app='b55',desc='每日记录页供参与者填写并完成当天的每日照护总结。'),
 dict(name='我的记录页',keys=K(['/entries'],['esm_survey']),file='pages/esm/EsmEntries.tsx',app='b55',desc='我的记录页展示本设备已保存的问卷记录，可上传和导出。'),
 dict(name='问卷帮助页',keys=K(['/help'],['esm_survey']),file='pages/esm/EsmHelp.tsx',app='b55',desc='问卷帮助页说明每小时照护事件、每日照护总结和语音回答的用法。'),
 dict(name='问卷个人页',keys=K(['/me'],['esm_survey']),file='pages/esm/EsmMe.tsx',app='b55',desc='问卷个人页供参与者设置个人资料、护理者身份和提醒。'),
 dict(name='研究员页',keys=K(['/'],['researcher']),file='pages/researcher/ResearcherApp.tsx',app='b55',desc='研究员页供研究员登录后查看研究参与者、问卷答卷和访谈资料。'),
 dict(name='知情同意页',keys=K(['/'],['consent']),file='pages/consent/ConsentApp.tsx',app='b55',desc='知情同意页展示研究知情同意书，并在本机记录确认。'),
 dict(name='病假通知页',keys=K(['/'],['sick']),file='pages/sick/SickApp.tsx',app='b55',desc='病假通知页只显示一张病假通知图片。'),
 dict(name='导师汇报页',keys=K(['/'],['progress']),file='pages/progress/ProgressApp.tsx',app='b55',desc='导师汇报页展示研究进度、待办事项和问题。'),
]
CONVERT={'1':'社区页','11481':'文章详情页','11483':'阅后即焚页','11478':'订单确认页','11475':'重设密码页'}
HUBKEYS=K(S['hub'],CARE)
def element_index(R):
 el=collections.defaultdict(set)
 for n in R.values():
  if n.get('a67') not in ('a57','a58'):continue
  for b in meta(n).get('inspectorBindings',[]):
   k=str(b.get('key',''))
   if k.startswith('source|'):
    p=k.split('|');el[p[1]].add((n['_ID'],int(p[2]) if p[2].isdigit() else -1))
   elif k.startswith('el|'):
    m=re.search(r'\|((?:pages|components)/[\w/.-]+\.tsx):(\d+)',k)
    if m: el[m.group(1)].add((n['_ID'],int(m.group(2))))
    else:
     for mm in re.finditer(r'@?((?:pages|components)/[\w/-]+?)/[\w.]+/',k): el[mm.group(1)+'.tsx'].add((n['_ID'],-1))
 return el
def plan(R):
 el=element_index(R)
 for p in PAGES:
  files=[p['file']] if 'lines' in p else sorted(closure(p['file']),key=lambda f:(f!=p['file'],f))
  ids=[]
  for f in files:
   for i,l in sorted(el.get(f,()),key=lambda x:x[1]):
    if 'lines' in p and not (p['lines'][0]<=l<=p['lines'][1]):continue
    if i not in ids: ids.append(i)
  ks=set(p['keys'])
  p['logic']=sorted({n['_ID'] for n in R.values() if n.get('a67') in ('a55','a59') and ks & {b.get('key') for b in meta(n).get('inspectorBindings',[])}},key=int)
  p['elements']=ids;p['files']=files
 return PAGES
def clean(t): return re.sub(r'\s*#\d+\s*$','',t or '').strip()
def body(p,R):
 out=[p['desc'],'']
 if p['logic']:
  out+= [f"详见关联笔记：{clean(R[i]['a55'])} #{i}" for i in p['logic']]+['']
 out+=[f"读写元素{j}：{clean(R[i]['a55'])} 见 #{i}\n" for j,i in enumerate(p['elements'],1)]
 return '\n'.join(out).rstrip()+'\n'
if __name__=='__main__' and sys.argv[1:]==['plan']:
 R=notes(True)
 for p in plan(R): print(p['name'],'keys',len(p['keys']),'files',len(p['files']),'el',len(p['elements']),'logic',p['logic'])
def finalize(R):
 for p in plan(R):
  els=[];extra=[]
  for i in p['elements']:
   t=R[i]['a55']
   if t.startswith('重复记录'):continue
   if '功能逻辑' in t: extra.append(i);continue
   els.append(i)
  p['elements']=els;p['logic']=sorted(set(p['logic'])|set(extra),key=int)
 return PAGES
LOG=os.path.join(D,'result-2026-12-05.json')
def binding(k,i):
 path=k[5:];label=path.split('?')[0]
 return {'key':k,'id':str(i),'scope':'page','page':path,'label':label}
def link(par,ch,t):
 api('/jet-rel/325','POST',{'parent_id':int(par),'child_id':int(ch),'context':'child','store_items_type':'update','meta':{'a55':[t]}})
def apply(only_pages=False):
 R=notes(True);P=finalize(R);log=json.load(open(LOG)) if os.path.exists(LOG) else {'created':[]}
 import concurrent.futures as cf
 for p in P:
  ex_=[n['_ID'] for n in R.values() if n.get('a67')=='a60' and (n.get('a55')=='-'+p['name'] or (n.get('a55') or '').startswith(f"-{p['name']}（{p['name']} 页面）"))]
  if ex_: i=sorted(ex_,key=int)[0]
  else:
   r=api('/jet-cct/manual_notes','POST',{'a55':'-'+p['name'],'a56':'','a57':p['app'],'a58':'b56','a60':'b56','a63':'b56','a65':'false','a66':'false','a67':'a60','cct_status':'publish'})
   i=str(r.get('item_id') or r.get('_ID') or r.get('id'));assert i.isdigit(),r
  doc={'inspectorBindings':[binding(k,i) for k in p['keys']],'inspectorMarks':[]}
  api(f'/jet-cct/manual_notes/{i}','POST',{'a55':f"-{p['name']}（{p['name']} 页面） #{i}",'a56':body(p,R),'a59':json.dumps(doc,ensure_ascii=False),'a64':i})
  have={str(c['child_object_id']) for c in api(f'/jet-rel/325/children/{i}')}
  pairs=[(c,'b57') for c in p['logic'] if c not in have]+[(c,'b58') for c in p['elements'] if c not in have]
  with cf.ThreadPoolExecutor(8) as ex: list(ex.map(lambda x:link(i,*x),pairs))
  log['created']=[c for c in log['created'] if c['name']!=p['name']]+[{'id':i,'name':p['name'],'keys':len(p['keys']),'logic':p['logic'],'elements':p['elements']}]
  json.dump(log,open(LOG,'w'),ensure_ascii=False,indent=1)
  print('done',i,p['name'],'new links',len(pairs),flush=True)
 if only_pages: return
 log['converted']=[]
 for i,name in CONVERT.items():
  api(f'/jet-cct/manual_notes/{i}','POST',{'a55':f"-{name}（{name} 页面） #{i}",'a67':'a60'})
  log['converted'].append({'id':i,'old':R[i]['a55'],'new':f"-{name}（{name} 页面） #{i}"})
 # hub article slug pages belong to 学习内容详情页 #11482
 m1=meta(R['11481']);m2=meta(R['11482'])
 hub=set(HUBKEYS)
 moved=[b['key'] for b in m1['inspectorBindings'] if b['key'] in hub]
 m1['inspectorBindings']=[b for b in m1['inspectorBindings'] if b['key'] not in hub]
 have={b['key'] for b in m2['inspectorBindings']}
 m2['inspectorBindings']+= [binding(k,'11482') for k in HUBKEYS if k not in have]
 api('/jet-cct/manual_notes/11481','POST',{'a59':json.dumps(m1,ensure_ascii=False)})
 api('/jet-cct/manual_notes/11482','POST',{'a59':json.dumps(m2,ensure_ascii=False)})
 log['moved']={'from11481':moved,'added11482':[k for k in HUBKEYS if k not in have]}
 dash=[c['id'] for c in log['created'] if c['name']=='控制面板页'][0]
 t=R['5026']['a56']
 if '#6413' in t: api('/jet-cct/manual_notes/5026','POST',{'a56':t.replace('#6413《控制面板 · 页面》',f'#{dash}《控制面板页》')})
 log['fix5026']=dash
 json.dump(log,open(LOG,'w'),ensure_ascii=False,indent=1)
if __name__=='__main__' and sys.argv[1:]==['preview']:
 R=notes();P=finalize(R)
 for k in ['11482','11481','1','5026']: print(k,'locked=',R[k].get('a66'),R[k]['a55'])
 print(R['5026']['a56'])
 for p in P: print('=====',p['name'],len(p['keys']));print(body(p,R)[:700])
if __name__=='__main__' and sys.argv[1:]==['apply']: apply()
if __name__=='__main__' and sys.argv[1:]==['pages']: apply(True)
