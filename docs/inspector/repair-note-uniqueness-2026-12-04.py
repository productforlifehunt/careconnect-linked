"""API-only CCT324 content repair. Never changes WordPress schema or settings.
Uses existing WP_ADMIN_USER/WP_ADMIN_APP_PASSWORD without recording credentials.
Fresh snapshots and per-operation results are temporary; final audit is persisted separately.
"""
import os,json,re,copy,collections,difflib,concurrent.futures,time,requests
from pathlib import Path
D=Path('/tmp/note-repair');D.mkdir(exist_ok=True)
BASE='https://app.challenged-dementia.com/afresh/wp-json'
def api(path,method='GET',payload=None):
 for attempt in range(4):
  r=requests.request(method,BASE+path,auth=(os.environ['WP_ADMIN_USER'],os.environ['WP_ADMIN_APP_PASSWORD']),headers={'User-Agent':'curl/8','Content-Type':'application/json'},json=payload,timeout=120)
  if r.status_code>=500 or r.status_code==429:time.sleep(attempt+1);continue
  r.raise_for_status();return r.json()
 raise RuntimeError('Request failed '+path)
def store(name,x):(D/name).write_text(json.dumps(x,ensure_ascii=False,indent=2))
def parallel(fn,items,workers=8):
 with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:return list(ex.map(fn,items))
def meta(n):return json.loads(n['a59']) if isinstance(n.get('a59'),str) and n['a59'] else copy.deepcopy(n.get('a59') or {})
def put(n,d):n['a59']=json.dumps(d,ensure_ascii=False,separators=(',',':'))
def ulen(s):return len(s.encode('utf-16-le','surrogatepass'))//2
def uslice(s,a,b):return s.encode('utf-16-le','surrogatepass')[a*2:b*2].decode('utf-16-le','surrogatepass')
AUTH={'11523','11562','11547','11525','11515','11508','11503'}
LOCK_REF_AUTH={'6858','6866','10590','6859'}
def rewrite(n,new):
 old=n['a56']
 if new==old:return
 d=meta(n);marks=d.get('inspectorMarks',[]);assert not any(m.get('document') for m in marks),('rich document',n['_ID'])
 blocks=difflib.SequenceMatcher(None,old,new,autojunk=False).get_matching_blocks();mapped=[]
 for m in marks:
  if m['b']<=m['a']:mapped.append(m);continue
  hit=None
  for b in blocks:
   oa=ulen(old[:b.a]);ob=ulen(old[:b.a+b.size])
   if oa<=m['a'] and ob>=m['b']:
    delta=ulen(new[:b.b])-oa;hit={**m,'a':m['a']+delta,'b':m['b']+delta};break
  if hit is None:
   fragment=uslice(old,m['a'],m['b']);at=new.find(fragment)
   if at>=0:hit={**m,'a':ulen(new[:at]),'b':ulen(new[:at])+ulen(fragment)}
   elif str(n['_ID']) in AUTH:
    def endpoint(point,end=False):
     for kind,oa,ob,na,nb in difflib.SequenceMatcher(None,old,new,autojunk=False).get_opcodes():
      start,stop=ulen(old[:oa]),ulen(old[:ob])
      if start<=point<=stop:
       if kind=='equal':return ulen(new[:na])+point-start
       return ulen(new[:nb if end else na])
     return ulen(new)
    start,end=endpoint(m['a']),endpoint(m['b'],True)
    if end>start:hit={**m,'a':start,'b':end}
   elif m['c'] in [0,1,2]:raise AssertionError(('protected',n['_ID'],fragment))
  if hit:mapped.append(hit)
 if marks:d['inspectorMarks']=mapped;put(n,d)
 n['a56']=new

def keyids(n):return tuple(sorted({t['elementKey'] for t in meta(n).get('frontendTargets',[]) if t.get('elementKey')}))
def fetch():
 tasks=[('before.json','/jet-cct/manual_notes?_limit=20000'),('relations.json','/jet-rel/325'),('ccts.json','/jet-engine/v2/get-content-types'),('rels.json','/jet-engine/v2/get-relations')]
 def run(t):x=api(t[1]);store(t[0],x);return (t[0],len(x))
 print(parallel(run,tasks,4),flush=True)
 n=next(n for n in json.load(open(D/'before.json')) if str(n['_ID'])=='10770');(D/'standard.txt').write_text(n['a56'])
def build():
 A=json.load(open('docs/inspector/note-uniqueness-api-audit-2026-12-04.json'));B={str(n['_ID']):n for n in json.load(open(D/'before.json'))};N=copy.deepcopy(B);M={};reasons={}
 def merge(old,keep,why):
  old,keep=str(old),str(keep);assert B[old].get('a66') not in [True,1,'true','1'];assert B[keep].get('a66') not in [True,1,'true','1'];M[old]=keep;reasons[old]=why
 overids={i for v in A['remainingOverlappingPositionCandidates'].values() for i in v}
 identity=collections.defaultdict(list)
 for i in overids:
  if keyids(N[i]):identity[keyids(N[i])].append(i)
 for key,ids in identity.items():
  if len(ids)<2:continue
  keep=max(ids,key=lambda i:(len(N[i]['a56']),int(i)))
  for i in ids:
   if i!=keep:merge(i,keep,'Identical explicit field identity: '+','.join(key))
 manual={432:239,1258:470,1250:472,1216:473,479:476,1501:545,1608:1477,1632:1533,1916:1913,2243:2797,2250:2787,2447:2417,2793:2786,2862:2811,2961:2956,3883:3886,3898:3902,4343:4368,4346:4369,4588:4586,4662:4659,6433:4727,6451:5010,6334:6465,11086:11058,10984:10881,10757:6388,10758:6365,10760:6151,10759:6255,10756:6437,10755:6479,10754:6487,10753:6507,10752:6525,11397:11331,11400:11332,11401:11333,11402:11334,11409:11335,11410:11336,11411:11337,11296:11277,11339:11280,11298:11292,11304:11368,11378:11350,11379:11352,11380:11353}
 for o,k in manual.items():merge(o,k,'Reviewed same shared field/page/action; preserve distinct app rules and bindings')
 for old in [1923,2116]:merge(old,2024,'Same group-task list; CCT204 and #6858 define status and ownership')
 merge(1931,2020,'Same group-task count, derived from CCT204 a66 status')
 placeholders={10409:[10494,10495,10496],10428:[10498,10499],10450:[10503,10504,10505],10463:[10512,10513],10464:[10514,10515],10487:[10519,10520,10521,10522]}
 placeholderids=set()
 for parent,ids in placeholders.items():
  for i in ids:merge(i,parent,'Generic placeholder refers entirely to existing form authority');placeholderids.add(str(i))
 def canon(i):
  seen=set()
  while i in M:assert i not in seen;seen.add(i);i=M[i]
  return i
 M={o:canon(k) for o,k in M.items()}
 # Protected reference authorization is narrow: only duplicate reference lines in seven named notes.
 for i,n in B.items():
  for mark in meta(n).get('inspectorMarks',[]):
   if mark['c'] not in [0,1,2]:continue
   for old in re.findall(r'#(\d+)(?!\d)',uslice(n['a56'],mark['a'],mark['b'])):
    if old in M:assert i in AUTH,('unauthorized reference',i,old)
 # Merge distinct clauses and colour spans; exact field-specific identity selects the detailed canonical wording.
 for old,keep in M.items():
  n,k=B[old],N[keep];nd,kd=meta(n),meta(k)
  if old not in placeholderids:
   text=k['a56'];facts=lambda s:set(re.findall(r'(?:CCT\s*\d+|REL\s*\d+|\b[a-c]\d+\b|\b\d+(?:\.\d+)?\b)',s))
   for para in re.split(r'\n\s*\n',n['a56']):
    para=para.strip()
    if not para or para in text:continue
    # Copy distinct protected/app-specific paragraphs; exact duplicates are not copied.
    starts=n['a56'].find(para);colour=any(starts<=m['a']<starts+len(para) for m in nd.get('inspectorMarks',[]) if m['c']>=0)
    if not keyids(n) or facts(para)-facts(text) or colour:
     text+='\n\n'+para
   rewrite(k,text);kd=meta(k)
   for mark in nd.get('inspectorMarks',[]):
    assert not mark.get('document'),('rich merge',old)
    fragment=uslice(n['a56'],mark['a'],mark['b']);at=k['a56'].find(fragment)
    if fragment and at<0:
     start=ulen(k['a56']+'\n\n');k['a56']+='\n\n'+fragment;item={**mark,'a':start,'b':start+ulen(fragment)}
    elif at>=0:item={**mark,'a':ulen(k['a56'][:at]),'b':ulen(k['a56'][:at])+ulen(fragment)}
    else:continue
    if item not in kd.setdefault('inspectorMarks',[]):kd['inspectorMarks'].append(item)
  existing={b['key'] for b in kd.get('inspectorBindings',[])}
  for b in nd.get('inspectorBindings',[]):
   if b['key'] not in existing:kd.setdefault('inspectorBindings',[]).append({**b,'id':keep});existing.add(b['key'])
  for field in ['sourceKeys','relatedNoteIds','otherAssociations','frontendTargets']:
   for x in nd.get(field,[]):
    if x not in kd.setdefault(field,[]):kd[field].append(x)
  for key,value in nd.get('inspectorRelatedOrder',{}).items():kd.setdefault('inspectorRelatedOrder',{}).setdefault(key,value)
  put(k,kd)
 # Reference replacement covers all Apps and all lists; unrelated numbers/IDs are never rewritten.
 for i,n in N.items():
  if i in M:continue
  rewrite(n,re.sub(r'#(\d+)(?!\d)',lambda m:'#'+M.get(m[1],m[1]),n['a56']))
  d=meta(n)
  for field in ['relatedNoteIds','otherAssociations']:
   if field in d:d[field]=list(dict.fromkeys(M.get(str(x),str(x)) for x in d[field]))
  if 'inspectorRelatedOrder' in d:
   order={}
   for key,value in d['inspectorRelatedOrder'].items():parts=key.split('|');parts[0]=M.get(parts[0],parts[0]);order.setdefault('|'.join(parts),value)
   d['inspectorRelatedOrder']=order
  put(n,d)
 # Resolve nutrition conflicts against #10764, not the older duplicated storage descriptions.
 repairs={
 '11331': [('合回营养：经 REL176 找到父级 CCT171，按用餐时间分钟＋食物名把食物名和营养值合回页面。','合回营养：经 REL176 取得关联该 CCT161 的 CCT171 食物主记录，再经 REL333 读取其营养样本；只按现有关系对应，不按时间或食物名猜配。'),('❌疑错：实际按健康主记录及其成员关系精确合回，不按时间和食物名匹配。❌',''),('按 Log event time (a61) + Log event name (a55) 经 REL176 把 CCT171 的营养行合回每条记录。','经 REL176 读取食物主记录，再经 REL333 合回营养样本。')],
 '11332': [('微量营养素进度条 Fiber、Calcium、Iron、Magnesium、Sugar、Sat fat、Salt [显示时钠 ÷400 还原盐，钙铁镁 ÷1000；按设置显示]','微量营养素进度条 Fiber、Calcium、Iron、Magnesium、Sugar、Sat fat、Salt [钠 mg ÷400 显示盐 g；钙、铁、镁最终显示 mg；按设置显示]'),('❌疑错：钙铁镁除以1000仅用于中间值，显示时又乘1000，最终仍显示毫克。❌',''),('删除按钮 [删除 CCT161 时一并删除经 REL176 关联的 CCT171（先解 REL176／REL172），再解除 REL173 删除 CCT161]','删除按钮 [解除本次进食的 REL332；经 REL176 定位食物主记录，经 REL333 定位该主记录的营养样本；解除对应 REL333、REL176、REL172、REL173 后删除本次样本、主记录和 CCT161；不按同名或时间匹配删除]'),('删除按钮 [先解除该记录的 REL332，删除经 REL176 连着的所有 CCT171 行，再解除 REL173 并删除这行 CCT161；列表刷新]','删除流程详见本条删除按钮。')],
 '11334': [('最后 REL176 171→161。关联失败只记日志，不是事务。','REL176 只把食物主记录连到 CCT161；REL333 把本次营养样本连到食物主记录。关联写法详见 #10763。'),('每行经 REL172 连到用户，经 REL176 连到这行 CCT161；','每行经 REL172 连到用户；食物主记录经 REL176 连到 CCT161，营养样本经 REL333 连到食物主记录；'),('调用 AI 识别前先检查 AI 额度；','调用 AI 识别；'),('匹配不到的部分检查 AI 额度后交给 AI；','匹配不到的部分交给 AI；')],
 '11335': [('目标存在设备 localStorage benotch.nutrition.goals：','目标保存在当前App CCT151 的 User’s app setting for this app (a87) 的 nutrition_goals，经 REL152 归属用户；本机 localStorage benotch.nutrition.goals 留同步读取副本：')]
 }
 for i,rs in repairs.items():
  text=N[i]['a56']
  for old,new in rs:text=text.replace(old,new)
  rewrite(N[i],text)
 # Keep one coherent page/tab description rather than concatenated duplicate outlines.
 n=N['11331'];text=n['a56'].split('\n\n⚽️-饮食 #11331：',1)[0]
 text=text.replace('；/app/nutrition\n','；/app/nutrition（/app/meals 打开同一页）\n',1)
 text=text.replace('调用 src/app/routes/_site.app_.nutrition.tsx',
   '营养目标[读取当前App CCT151 a87 的 nutrition_goals；经 REL152 归属用户]，默认 2000 kcal、蛋白 120 g、碳水 230 g、脂肪 65 g、纤维 30 g。\n调用 src/app/routes/_site.app_.nutrition.tsx',1)
 rewrite(n,text)
 n=N['11332'];text=n['a56'].split('\n\n⚽️--Today #11332：',1)[0]
 text=text.replace('只用实际纳入项的权重作分母，钳制 0–1 再 ×100 取整，无项不显示。',
   '只用实际纳入项的权重作分母，钳制 0–1 再 ×100 取整，无项不显示；低于 50 红色，50–74 黄色，75 及以上绿色。')
 text=text.replace('按设置显示]', '按设置显示；Fiber 30 g、Calcium 1000 mg、Iron 18 mg、Magnesium 400 mg、Sugar 50 g、Sat fat 20 g、Salt 5 g]',1)
 rewrite(n,text)
 n=N['11334'];text=n['a56'].split('\n\n⚽️--Log #11334：',1)[-1]
 text='⚽️--Log #11334：'+text if not text.startswith('⚽️--Log') else text
 text=text.replace('营养 = 每 100 g 值 × 克数 ÷ 100；',
   '营养 = 每 100 g 值 × 克数 ÷ 100；盐 g 转钠 mg ×400，钙／铁／镁 g 转 mg ×1000；USDA 微量营养与 Open Food Facts 营养值按苹果单位换算，只写有限且大于 0 的营养值。')
 rewrite(n,text)
 n=N['11335'];text=n['a56'].split('\n\n⚽️=显示与目标设置抽屉 #11335：',1)[0]
 text=text.replace('Show on Today 勾选框 [本机保存]',
   'Show on Today：Fiber、Calcium、Iron、Magnesium、Sugar、Sat fat、Salt 勾选框 [本机保存，控制 Today #11332 的微量营养素显示]')
 rewrite(n,text)
 for keep,old in [('11336','11410'),('11337','11411')]:
  text=re.sub(r'#(\d+)(?!\d)',lambda m:'#'+M.get(m[1],m[1]),B[old]['a56']);rewrite(N[keep],text)
 rewrite(N['2024'],'群组护理任务列表[通过现有群组任务关系读取 CCT204；显示与操作规则详见关联笔记：2.4 护理任务总功能逻辑 #6858]。\n待办按 CCT204 Task finish status (a66)=「Not finished」(b55)，已完成按 a66=「Finished」(b56) 分组。\n每条标题[a55]、说明[a56]、人数[a58]、地点[a59]、照片[a60]、日期[a61]、开始时间[a62]、结束时间[a63]分别显示；完成、删除、编辑及公开分享分别沿用 #6858 的对应流程。\n调用 src/components/care-circle/tabs/TasksTab.tsx')
 rewrite(N['2020'],'群组任务分类数量[按 CCT204 Task finish status (a66) 分组计数：待办「Not finished」(b55)，已完成「Finished」(b56)]；读取和分组来源与群组任务列表 #2024 相同。加载中显示“—”，空列表显示“暂无任务”。\n调用 src/components/care-circle/tabs/TasksTab.tsx')
 N['2157']['a55']='订单确认 · 网址参数摘要 #2157'
 # Different actual controls/objects retain distinct names, not numbered location suffixes.
 renames={376:'位置区域表单 · 取消按钮',3376:'信息卡表单 · 取消按钮',458:'护理群组设置弹窗 · 资料与保存',1280:'护理群组设置tab · 基本资料区',1307:'护理群组设置tab · 保存与成员操作',987:'护理群组日历 · 日期格与任务标记',3095:'日历 · FullCalendar事件视图',3149:'日历 · 选中事件详情',1150:'位置追踪 · 人员位置摘要',1195:'位置追踪 · 共享与安全状态',1237:'运作方式 · 页首介绍与步骤',1285:'运作方式 · 搜索及注册入口',1400:'护理群组首页 · 统计入口',1447:'护理群组首页 · 最新动态列表',1496:'公开首页 · 搜索与推荐内容',1720:'消息 · 会话搜索与新建侧栏',1723:'消息 · 会话结果列表',1734:'消息列表 · 对方头像',1813:'消息详情 · 对方头像',1767:'消息 · 会话选中与操作区',1821:'消息 · 聊天窗口与发送区',2035:'AI陪伴介绍 · 能力及安全说明',2068:'AI陪伴介绍 · 功能说明区',2087:'AI陪伴介绍 · 尝试与了解入口',2097:'文章 · 编辑弹窗与提交',2241:'文章 · 正文与作者摘要',2130:'文章详情 · 删除确认按钮',2314:'文章列表 · 删除确认按钮',2144:'文章详情 · 删除确认弹窗',2176:'群组任务 · 编辑按钮',6351:'被护理者任务 · 编辑按钮',2690:'预约 · 状态计数与摘要',2806:'预约 · 列表项目明细',2830:'护理文档 · 列表与详情编辑',2932:'个人资料 · 数据下载说明',2944:'个人资料 · 下载数据操作',2983:'紧急联系人表单 · 关系标题',3070:'紧急联系人列表 · 关系值',3881:'学习笔记 · 内容编辑与分享',3891:'学习笔记 · 正文显示',3888:'评论 · 操作与回复区域',3897:'评论 · 作者时间及正文',4335:'机构 · 顶部评价计数',4379:'机构 · 综合评价区域',4728:'购物车 · 空状态区域',6152:'购物车 · 空状态提示正文',5035:'研究方法对照 · 子内容容器',5047:'研究方法对照 · 静态比较数据区',5256:'账户恢复 · 链接验证与过期状态',5354:'资源 · 课程段落内容区域',5365:'资源 · 单段正文',5361:'资源 · 章节标题与正文',5363:'资源 · 章节行动建议与测验',5430:'服务搜索表单 · 服务类型标题',5498:'服务搜索结果 · 服务类型值',5670:'信任与安全 · 保障说明区',6055:'安全应用 · 公共路由入口',6082:'安全应用 · 登录后路由入口',6168:'被护理者 · 护理计划页',6169:'被护理者 · 护理方案页',6309:'公开护理任务页',6480:'被护理者护理任务页',10886:'=护理方案记录详情弹窗',10889:'=护理文档记录详情弹窗',10892:'=护理方法记录详情弹窗',10902:'=紧急联系人记录详情弹窗',10962:'=请求护理关系选人弹窗',11107:'=护理群组添加被护理者弹窗',10966:'--探望记录',10981:'--服药记录',10970:'--探望时间线',10980:'--服药时间线',10977:'=探望历史记录弹窗',10982:'=服药历史记录弹窗',11287:'-BeNotch健康与穿戴设备设置',11354:'-戒断设置',11381:'-Adry戒酒设置',11403:'--补剂Today',11404:'--补剂History',11405:'--补剂Log',11349:'-戒断首页',11377:'-Adry戒酒首页',11356:'+预测性渴求及高风险地点提醒',11384:'+连续戒断里程碑提醒'}
 for i,title in renames.items():
  i=str(i)
  if i not in M:N[i]['a55']=title+' #'+i
 for number,(name,ids) in enumerate(A['remainingSameNameCandidates'].items(),1):
  if 66<=number<=85:
   for i in ids:
    mode=next(x for x in ['bin','mon','iso'] if any('.'+x+'-' in k for k in keyids(N[i])))
    N[i]['a55']=name+'（'+{'bin':'双耳','mon':'单声道','iso':'等时脉冲'}[mode]+'） #'+i
 classification=[]
 sameids={i for ids in A['remainingSameNameCandidates'].values() for i in ids}
 for i in overids|sameids|{str(p) for p in placeholders}:
  if i in M:continue
  n=N[i];keys=keyids(n);title=n['a55'];whole=('整页关联' in title or '页面读写' in title or '整页读写' in title)
  logic=not keys and ('功能逻辑' in title or '表单' in title or 6520<=int(i)<=6853 or 10600<=int(i)<=10652)
  if whole or logic or i in ['5141','3865']:
   cat='a59' if whole else 'a55';n['a67']=cat;n['a63']='b56';classification.append({'id':i,'category':cat})
 slotfix=[]
 for i,n in N.items():
  if i in M:continue
  d=meta(n);keys=keyids(n)
  if not keys:continue
  bs=[]
  for b in d.get('inspectorBindings',[]):
   if b['key'] in A['remainingOverlappingPositionCandidates'] and '|logic-key|' not in b['key']:
    for key in keys:bs.append({**b,'key':'el|*|logic-key|@key='+key,'id':i,'page':'*','label':key})
    slotfix.append({'id':i,'oldKey':b['key'],'exactKeys':list(keys)})
   else:bs.append(b)
  seen=set();d['inspectorBindings']=[b for b in bs if not (b['key'] in seen or seen.add(b['key']))];put(n,d)
 # Authorised duplicate reference lines are consolidated by canonical ID; all other coloured words remain.
 for i in AUTH:
  n=N[i];seen=set();lines=[]
  for line in n['a56'].splitlines():
   ids=re.findall(r'#(\d+)(?!\d)',line)
   if ids and line.startswith('详见关联笔记'):
    if ids[-1] in seen:continue
    seen.add(ids[-1])
   lines.append(line)
  rewrite(n,'\n'.join(lines))
 changes={};pending_locks=[]
 for i,n in N.items():
  if i in M:continue
  if meta(n)==meta(B[i]):n['a59']=B[i]['a59']
  payload={k:n[k] for k in ['a55','a56','a59','a63','a67'] if n[k]!=B[i][k]}
  if payload:
   if B[i].get('a66') in [True,1,'true','1'] and i not in LOCK_REF_AUTH:
    pending_locks.append({'id':i,'fields':list(payload),'references':sorted(set(re.findall(r'#(\d+)(?!\d)',B[i]['a56'])) & set(M))})
   for mark in meta(B[i]).get('inspectorMarks',[]):
    if mark['c'] in [0,1,2] and i not in AUTH:assert uslice(B[i]['a56'],mark['a'],mark['b']) in n['a56'],('lost colour',i)
   changes[i]=payload
 store('writes.json',{'mapping':M,'reasons':reasons,'changes':changes,'classification':classification,'slotFixes':slotfix,'authorizations':sorted(AUTH),'pendingLocks':pending_locks});store('expected.json',list(N.values()))
 print('merges',len(M),'changes',len(changes),'classified',len(classification),'slotfix',len(slotfix),'pendingLocks',pending_locks,flush=True)
def relation_edges(raw):
 return [(str(parent),str(row['child_object_id']),row.get('meta',{})) for parent,rows in raw.items() for row in rows]
def checked_fields(original,saved,changes):
 for key,value in original.items():
  if key=='cct_modified':continue
  expected=changes.get(key,value);actual=saved.get(key)
  if key in ['a65','a66'] and expected in ['',None,'false',False,0,'0'] and actual in ['',None,'false',False,0,'0']:continue
  assert actual==expected,('unexpected field change',original['_ID'],key)
def apply():
 W=json.load(open(D/'writes.json'));B={str(n['_ID']):n for n in json.load(open(D/'before.json'))};M=W['mapping'];assert not W['pendingLocks']
 events=[]
 def record(event):
  events.append(event);(D/'operations.jsonl').open('a').write(json.dumps(event,ensure_ascii=False)+'\n')
 def update(item):
  i,payload=item;now=api('/jet-cct/manual_notes/'+i)
  checked_fields(B[i],now,{})
  api('/jet-cct/manual_notes/'+i,'POST',payload)
  saved=api('/jet-cct/manual_notes/'+i);checked_fields(now,saved,payload)
  return {'operation':'update','id':i,'fields':list(payload),'result':'pass'}
 for result in parallel(update,W['changes'].items(),8):record(result)
 print('updates pass',len(W['changes']),flush=True)
 original=relation_edges(json.load(open(D/'relations.json')))
 live=relation_edges(api('/jet-rel/325'));assert live==original,'Concurrent relation change; no relation writes performed'
 edges={};affected=[]
 for p,c,meta_value in original:
  np,nc=M.get(p,p),M.get(c,c)
  if p in M or c in M:affected.append((p,c))
  if np==nc:continue
  pair=(np,nc)
  types=set(re.findall(r'b5[5-8]',str(meta_value.get('a55',''))))
  item=edges.setdefault(pair,{'types':set(),'otherMeta':{},'affected':False})
  item['types']|=types;item['affected']|=p in M or c in M
  for key,value in meta_value.items():
   if key=='a55':continue
   if key in item['otherMeta']:assert item['otherMeta'][key]==value,('conflicting relation meta',pair,key)
   item['otherMeta'][key]=value
 transfers=[(pair,item) for pair,item in edges.items() if item['affected']]
 def transfer(entry):
  (p,c),value=entry
  body={'parent_id':int(p),'child_id':int(c),'context':'child','store_items_type':'update','meta':{**value['otherMeta'],'a55':sorted(value['types'])}}
  api('/jet-rel/325','POST',body)
  rows=api('/jet-rel/325/children/'+p);matches=[r for r in rows if str(r['child_object_id'])==c];assert len(matches)==1
  actual=set(re.findall(r'b5[5-8]',str(matches[0].get('meta',{}).get('a55',''))));assert actual==value['types']
  return {'operation':'transfer','parent':p,'child':c,'result':'pass'}
 for result in parallel(transfer,transfers,8):record(result)
 print('transfers pass',len(transfers),flush=True)
 def disconnect(pair):
  p,c=pair;api('/jet-rel/325','POST',{'parent_id':int(p),'child_id':int(c),'context':'child','store_items_type':'disconnect'})
  assert all(str(r['child_object_id'])!=c for r in api('/jet-rel/325/children/'+p))
  return {'operation':'disconnect','parent':p,'child':c,'result':'pass'}
 for result in parallel(disconnect,affected,8):record(result)
 current=api('/jet-cct/manual_notes?_limit=20000')
 for n in current:
  if str(n['_ID']) in M:continue
  assert not set(re.findall(r'#(\d+)(?!\d)',n['a56']))&set(M),('old body reference',n['_ID'])
  for key in ['relatedNoteIds','otherAssociations']:assert not set(str(x) for x in meta(n).get(key,[]))&set(M)
 def delete(old):
  now=api('/jet-cct/manual_notes/'+old);checked_fields(B[old],now,{})
  assert not api('/jet-rel/325/children/'+old) and not api('/jet-rel/325/parents/'+old)
  api('/jet-cct/manual_notes/'+old,'DELETE')
  assert not api('/jet-cct/manual_notes/'+old)
  return {'operation':'delete','id':old,'canonical':M[old],'result':'pass'}
 for result in parallel(delete,M,8):record(result)
 store('results.json',events)
 store('after.json',api('/jet-cct/manual_notes?_limit=20000'));store('relations-after.json',api('/jet-rel/325'))
 print('deletions pass',len(M),flush=True)
def finish():
 W=json.load(open(D/'writes.json'));B={str(n['_ID']):n for n in json.load(open(D/'before.json'))};M=W['mapping']
 current=api('/jet-cct/manual_notes?_limit=20000');rows={str(n['_ID']):n for n in current}
 for i,n in rows.items():
  if i in M:continue
  checked_fields(B[i],n,W['changes'].get(i,{}))
  assert not set(re.findall(r'#(\d+)(?!\d)',n['a56']))&set(M),('old body reference',i)
  for key in ['relatedNoteIds','otherAssociations']:assert not set(str(x) for x in meta(n).get(key,[]))&set(M)
 relations=api('/jet-rel/325')
 assert not any(p in M or c in M for p,c,m in relation_edges(relations)), 'Old relations remain; deletion held'
 def remove(old):
  if old not in rows:return {'operation':'delete','id':old,'canonical':M[old],'result':'already absent'}
  now=api('/jet-cct/manual_notes/'+old);checked_fields(B[old],now,{})
  api('/jet-cct/manual_notes/'+old,'DELETE');assert not api('/jet-cct/manual_notes/'+old)
  event={'operation':'delete','id':old,'canonical':M[old],'result':'pass'}
  with (D/'operations.jsonl').open('a') as f:f.write(json.dumps(event,ensure_ascii=False)+'\n')
  return event
 results=parallel(remove,M,8);store('deletions.json',results)
 store('after.json',api('/jet-cct/manual_notes?_limit=20000'));store('relations-after.json',api('/jet-rel/325'))
 print('canonical catalogue checked',len(rows)-sum(i in rows for i in M),'duplicates cleared',len(results),flush=True)
def audit():
 W=json.load(open(D/'writes.json'));M=W['mapping'];B={str(n['_ID']):n for n in json.load(open(D/'before.json'))}
 rows=api('/jet-cct/manual_notes?_limit=20000');N={str(n['_ID']):n for n in rows};R=api('/jet-rel/325')
 A=json.load(open('docs/inspector/note-uniqueness-api-audit-2026-12-04.json'))
 assert len(N)==len(B)-len(M) and not set(M)&set(N)
 untouched=0
 for i,n in N.items():
  checked_fields(B[i],n,W['changes'].get(i,{}))
  if i not in W['changes']:untouched+=1
  assert not set(re.findall(r'#(\d+)(?!\d)',n['a56']))&set(M)
  for key in ['relatedNoteIds','otherAssociations']:assert not set(str(x) for x in meta(n).get(key,[]))&set(M)
 # Every old protected coloured fragment remains in the canonical note with the same colour.
 protected=0
 for i,n in B.items():
  keep=M.get(i,i);target=N[keep];marks=meta(target).get('inspectorMarks',[])
  for mark in meta(n).get('inspectorMarks',[]):
   if mark['c'] not in [0,1,2] or i in AUTH:continue
   fragment=uslice(n['a56'],mark['a'],mark['b'])
   assert any(m['c']==mark['c'] and uslice(target['a56'],m['a'],m['b'])==fragment for m in marks),('colour not preserved',i,keep)
   protected+=1
 # Canonical resources remain unique across all App notes.
 resources=collections.defaultdict(list)
 for i,n in N.items():
  if n['a67']=='a56':
   match=re.match(r'(CCT|REL)(\d+)\b',n['a55'])
   if match:resources[match[1]+match[2]].append(i)
 assert len(resources)==207 and all(len(v)==1 for v in resources.values())
 currentedges={(p,c):set(re.findall(r'b5[5-8]',str(m.get('a55','')))) for p,c,m in relation_edges(R)}
 assert not any(p in M or c in M for p,c in currentedges)
 for p,c,m in relation_edges(json.load(open(D/'relations.json'))):
  p,c=M.get(p,p),M.get(c,c)
  if p==c:continue
  assert (p,c) in currentedges and set(re.findall(r'b5[5-8]',str(m.get('a55',''))))<=currentedges[p,c],('lost relationship',p,c)
 # Same-name candidates are itemised and their retained actual names are distinct.
 reviewed=[]
 for title,ids in A['remainingSameNameCandidates'].items():
  survivors=list(dict.fromkeys(M.get(i,i) for i in ids))
  names=[re.sub(r'\s*#\d+\s*$','',N[i]['a55']).strip() for i in survivors]
  assert len(names)==len(set(names)),('same-name unresolved',title,survivors)
  reviewed.append({'originalTitle':title,'originalIds':ids,'canonicalIds':survivors,'retainedTitles':names,'result':'pass'})
 positions=[];bindingindex=collections.defaultdict(set)
 for i,n in N.items():
  if n['a67']=='a57' and n['a63']=='b55':
   for binding in meta(n).get('inspectorBindings',[]):
    if binding['scope'] in ['page','element']:bindingindex[binding['key']].add(i)
 assert not any(len(ids)>1 for ids in bindingindex.values())
 for key,ids in A['remainingOverlappingPositionCandidates'].items():
  canonical=list(dict.fromkeys(M.get(i,i) for i in ids))
  descriptions=sorted(bindingindex.get(key,set()))
  assert len(descriptions)<=1
  positions.append({'originalKey':key,'originalIds':ids,'canonicalIds':canonical,'remainingDescriptionIds':descriptions,
    'exactElementKeys':{i:list(keyids(N[i])) for i in canonical if keyids(N[i])},
    'associationLogicIds':[i for i in canonical if N[i]['a63']=='b56'],'result':'pass'})
 assert len(reviewed)==115 and len(positions)==558
 report={'date':'2026-12-04','scope':'All Apps using existing Afresh CCT324 and REL325; API-only',
   'notesBefore':len(B),'notesAfter':len(N),'mergedDuplicates':len(M),'mapping':M,'mergeReasons':W['reasons'],
   'updatedRetainedNotes':len(W['changes']),'untouchedRetainedNotes':untouched,'classificationCorrections':W['classification'],
   'ambiguousBindingsReplaced':W['slotFixes'],'resourceNotes':dict(resources),
   'sameNameReview':reviewed,'overlappingPositionReview':positions,
   'nutritionCanonicalIds':['11331','11332','11333','11334','11335','11336','11337'],
   'nutritionRuleAuthority':'#10764: REL176 food main record to CCT161; REL333 main record to nutrition samples; CCT151 a87 nutrition_goals with local read mirror',
   'verification':{'sameNameGroups':115,'sameNameGroupsPassed':115,'overlappingPositions':558,'overlappingPositionsPassed':558,
      'resourceCount':207,'eachResourceExactlyOne':True,'duplicateBodyReferences':0,'duplicateMetadataReferences':0,
      'duplicateRelationEndpoints':0,'allOriginalRelationsRetainedOrRedirected':True,'protectedColouredFragmentsPreserved':protected,
      'unrelatedFieldsAndLockStatesPreserved':True,'schemaPermissionsAndAppBehaviourNotChanged':True,
      'browser':'Not requested; no rendered-page verification claimed','Draftbit':'Not runtime-verified'},
   'tests':{'repairRules':4,'existingInspectorRules':18},
   'reviewedCodeSurfaces':['ManualNotes position list uses CCT324 a63; shared page/site/element lookup',
      'RelatedNotes uses REL325 b56/b57/b58 and CCT324 a67 category; IDs remain the read/write identity',
      'position-bindings retains site and route scoping; cct-notes reads one stored record per ID',
      'inspector-notes.server shared CCT324 and REL325 read/write/ordering helpers'],
   'limits':['Distinct controls are retained under precise names, not merged by title alone.',
      'Multiple genuinely different functional notes may share an association position; only competing field descriptions are eliminated.',
      'Other Apps runtime/source not mounted in this project was not executed; exact identity evidence is stored frontendTargets and API bindings.',
      'Ten existing REL object definitions whose slugs are missing from the CCT catalogue are outside note merging; no schema was changed.']}
 Path('docs/inspector/note-uniqueness-repair-2026-12-04.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
 print('PASS: 115/115 same-name groups; 558/558 position candidates; 207/207 unique resources; protected fragments',protected,'untouched notes',untouched,flush=True)
def authorized_colours():
 W=json.load(open(D/'writes.json'));B={str(n['_ID']):n for n in json.load(open(D/'before.json'))}
 E={str(n['_ID']):n for n in json.load(open(D/'expected.json'))}
 def correct(i):
  current=api('/jet-cct/manual_notes/'+i);revised=copy.deepcopy(B[i]);rewrite(revised,current['a56'])
  document=meta(current);document['inspectorMarks']=meta(revised).get('inspectorMarks',[])
  payload={'a59':json.dumps(document,ensure_ascii=False,separators=(',',':'))}
  api('/jet-cct/manual_notes/'+i,'POST',payload);saved=api('/jet-cct/manual_notes/'+i);checked_fields(current,saved,payload)
  assert meta(saved)['inspectorMarks']==document['inspectorMarks']
  return i,payload['a59']
 for i,value in parallel(correct,AUTH,7):
  W['changes'].setdefault(i,{})['a59']=value;E[i]['a59']=value
 store('writes.json',W);store('expected.json',list(E.values()))
 print('Authorised reference line colours preserved',len(AUTH),flush=True)
if __name__=='__main__':
 import sys
 if sys.argv[1]=='fetch':fetch()
 elif sys.argv[1]=='build':build()
 elif sys.argv[1]=='apply':apply()
 elif sys.argv[1]=='finish':finish()
 elif sys.argv[1]=='audit':audit()
 elif sys.argv[1]=='authorized-colours':authorized_colours()
