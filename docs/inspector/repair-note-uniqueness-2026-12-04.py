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
   elif m['c'] in [0,1,2] and str(n['_ID']) not in AUTH:raise AssertionError(('protected',n['_ID'],fragment))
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
   for old in re.findall(r'#(\d+)\b',uslice(n['a56'],mark['a'],mark['b'])):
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
  rewrite(n,re.sub(r'#(\d+)\b',lambda m:'#'+M.get(m[1],m[1]),n['a56']))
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
 for i in overids|{str(p) for p in placeholders}:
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
   ids=re.findall(r'#(\d+)\b',line)
   if ids and line.startswith('详见关联笔记'):
    if ids[-1] in seen:continue
    seen.add(ids[-1])
   lines.append(line)
  rewrite(n,'\n'.join(lines))
 changes={}
 for i,n in N.items():
  if i in M:continue
  payload={k:n[k] for k in ['a55','a56','a59','a63','a67'] if n[k]!=B[i][k]}
  if payload:
   if B[i].get('a66') in [True,1,'true','1']:assert i in ['6858','6866','10590'] and set(payload)<={'a56','a59'},('locked note',i)
   for mark in meta(B[i]).get('inspectorMarks',[]):
    if mark['c'] in [0,1,2] and i not in AUTH:assert uslice(B[i]['a56'],mark['a'],mark['b']) in n['a56'],('lost colour',i)
   changes[i]=payload
 store('writes.json',{'mapping':M,'reasons':reasons,'changes':changes,'classification':classification,'slotFixes':slotfix,'authorizations':sorted(AUTH)});store('expected.json',list(N.values()))
 print('merges',len(M),'changes',len(changes),'classified',len(classification),'slotfix',len(slotfix),flush=True)
if __name__=='__main__':
 import sys
 if sys.argv[1]=='fetch':fetch()
 elif sys.argv[1]=='build':build()
