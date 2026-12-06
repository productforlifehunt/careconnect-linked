# 数据核对器完整 API 与操作交接说明

版本：v1；核实日期：2026-12-06。
项目：`c85459d8-8acf-4fc5-a8e4-d5448f6ae818`。
用途：交给其他 AI / workspace，查询和按明确授权维护本项目核对器笔记。本文是接口与当前实现说明，不是新的业务规则，也不替代实时读取的笔记 #10770。

## 1. 先回答六个具体问题

### 1.1 创建路径、字段、作者

创建：`POST https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes`。

- `a55` 标题；`a56` 正文；`a67` 类别的实际选项值，例如页面是 `a60`，不是中文标签。
- `a62` 版本；`a63` 说明/关联注释类型；`a66` 严禁 AI 编辑开关。
- 本项目创建代码还按场景填写 `a57` App 分类、`a58` 手动核对、`a60/a61` 关联核对、`a64` 顺序、`a65` 待完成、`a59` 颜色与位置元数据、`cct_status: "publish"`。
- **无需主动传 `cct_author_id`**：当前 `writeNote`、`createPlainNote`、版本复制都不传它。本站接口注册允许该字段，不等于客户端应该改它。作者的具体默认结果由 WordPress/插件处理；本次没有新建测试记录来验证不同认证方式下的默认作者。不要冒用别人或据此建立自制用户归属。
- 新建响应可能是编号、字符串编号或带 `item_id` / `_ID` 的对象；以实际响应取编号，随后 GET 回读。请求超时或没有编号，不要盲目重发，先搜索是否已创建。

### 1.2 a63 的 b55 / b56

`a63=b55`：说明注释；`a63=b56`：关联注释。是同一位置的两个 tab，不是 `a67` 类别，也不是 REL325 关系类型。

当前默认与历史记录经常是 b55；旧记录没有类型时，App 的位置读取会按 b55 补齐类型/顺序。因此“库里几乎全是 b55”不能用来推断 b55 是页面或元素类别。

### 1.3 inspectorBindings 怎么写，使用什么键

直接调用 WordPress：GET 现有记录 → 解析 `a59` JSON → 在 `inspectorBindings` 中添加/修改目标绑定 → 保留所有其他绑定、颜色、富文档、排序和未知键 → `JSON.stringify` → POST `/{id}`，请求体只带 `a59`。

没有核实到单独的 WordPress `/bindings` 接口。App 有同源操作封装 `selectInspectorNote` 等，替调用者完成合并、保存与回读。

**新元素优先使用实际核对器生成的稳定槽位键，不手写猜测源码行键。** 当前代码从已渲染 DOM 的 `data-inspector-id`、明确 scope、固定列表槽位等生成主键；无标记时才用 markup 位置。旧 `source|…` 和源码行式 `el|…` 仅为历史兼容证据。先在页面点该元素，取得当前真实 key，再绑定。不能凭文件名和行号猜一个键。

### 1.4 更新、PATCH、删除、trash

推荐遵循项目当前写法：`POST /jet-cct/manual_notes/{id}`，请求体只带授权改动字段，不向集合 POST `_ID` 猜更新。

**服务端注册事实**：单条路径支持 GET、POST、PUT、PATCH、DELETE；集合支持 GET、POST。PUT/PATCH 是服务端声明支持，但本项目现有写入统一使用 POST。本文没有执行 PATCH/PUT 的破坏性实测。

删除：先读取全部 REL325 parents/children 并解除实际方向的每条边，再 `DELETE /jet-cct/manual_notes/{id}`，随后 GET 应为 404。当前 App 是永久删除，不走 trash。只从页面解绑不应删除笔记；只取消一种关联类型也不应删除整条边。

### 1.5 REL325 方向和 b58

REL325 为 **CCT324 → CCT324，多对多**。父、子都指笔记，不是一边笔记一边 DOM 元素。

新建相关关系时，当前笔记为父、被关联笔记为子；已有反向关系会按真实方向复用。列表同时读取父、子，不要求重建历史方向。

`children` 返回 `meta.a55=["b58"]` 表示这条边具有“相关笔记”类型。关系字段里的 a55 不是笔记标题。

- REL325 `meta.a55=b55`：版本关联（原笔记 → 新版本）。
- b56：优先核对笔记。
- b57：引用笔记。
- b58：相关笔记，再根据子/另一端笔记的 `a67` 分成数据、页面、动态元素、静态元素四栏。

多选数组可同时包含多个类型；增加/取消一种类型必须保留其余类型。

### 1.6 API 搜索

本站实测两种方式：

1. `_filters` 参数：JSON 数组，包含 field/operator/value；同一数组内为 AND 交集。适合标题、正文、类别、App、版本和编号精确组合。
2. `_cct_search` 配合 `_cct_search_by=a55` 或 `a56`：已实测标题/正文查询成功，空匹配返回空数组。

分页用 `_limit` / `_offset`，不是 WordPress 常见的 `per_page` / `page`。详见第 5 节。

## 2. 边界、认证与两个 API 层

### 2.1 只操作 /afresh

固定 WordPress 基址：`https://app.challenged-dementia.com/afresh/wp-json`。这是多站点；不要去根站或其他子站。笔记内容/位置/REL325 数据可按用户明确授权用接口维护；**CCT/REL 的结构设置必须 WordPress GUI**。不要 SQL、写数据库、添加插件代码或使用 JetEngine MCP 修改关系设置。

本说明不是自动写入许可。查询与写入分开；用户未要求的创建、删除、分类、解锁、重建关系都不做。

### 2.2 直接 WordPress API

HTTPS Basic Auth：用户名读取秘密配置 `WP_ADMIN_USER`，Application Password 读取 `WP_ADMIN_APP_PASSWORD`。不把 App 登录密码当 Application Password，不猜密码，不在源码、文档、URL、日志或截图里保存凭证。本文不含密码。

```bash
curl --silent --show-error --fail \
  --user "$WP_ADMIN_USER:$WP_ADMIN_APP_PASSWORD" \
  'https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes/10770'
```

其他 workspace 没有这些秘密配置时，地址与文档本身不会自动赋予认证权限；应先检查已有连接/配置。不要把浏览器会话令牌转发到不相关域名。

### 2.3 App 同源操作 API

当前仓库实际是 React Router 7 framework mode。App 用 `POST /api/server-actions`，JSON：

```json
{"name":"searchInspectorNotes","data":{"q":"10770","body":"","version":"","appScope":"","status":"all"}}
```

这是 App 域名下的路径，不是 WordPress `/afresh/wp-json`。当前 App 头部为 `Content-Type: application/json`、`X-WP-Token: 当前WordPress会话令牌`，并按已有会话附加 Authorization Bearer。研究员校验实际用 `X-WP-Token` 请求 WordPress `wp/v2/users/me?context=edit`，验证 username/slug 是 researcher。不是只检查浏览器显示名。

Basic Auth 私钥用于服务端访问 WordPress，不会代替 App 研究员会话验证。普通云端登录令牌也不能单独代替 X-WP-Token。操作返回 HTTP 200 时，正文仍可能有 `error`；必须检查响应内容和回读结果。

本文按当前源码说明同源契约，不代表已核验发布站每个操作都运行同一版本。没有新增 MCP 服务。

## 3. 核对器的数据模型：别混淆三个概念

| 概念 | 存储 | 作用 |
|---|---|---|
| 一条权威笔记 | CCT324 的一行 | 标题、正文、类别、版本、颜色、核对状态 |
| 笔记显示在哪个页面/元素/站点位置 | 本行 a59.inspectorBindings | 核对器的显示配置；不是业务数据关系 |
| 笔记与笔记之间的关系 | JetEngine REL325 | 引用、优先、相关、版本 |

DOM 元素没有另建一张“元素表”；页面/元素由位置 key 指认，其说明本身仍是 CCT324 笔记。页面类别也不等于独立的数据库页面对象。

活动笔记与绑定以 CCT324/REL325 为准。代码仍有 `inspector-notes` Cloud storage 的历史归档读取函数，属于旧备份，不是当前位置/正文的新主库，不能反向用旧归档覆盖当前记录。

### 3.1 CCT324 字段完整对照

| 字段 | 含义/当前表现 | 写入注意 |
|---|---|---|
| `_ID` | 真实笔记编号，常返回字符串 | 新建由服务端生成，更新编号放 URL |
| `a55` | 标题，Text | 不是 REL325 meta.a55 |
| `a56` | 正文，Textarea | 纯文本与富文档内容需同步 |
| `a57` | App 分类，Radio：b55 通用、b56 Notch 系、b57 Care 系 | 不是站点 URL，不单靠它判断本仓库范围 |
| `a58` | 正文手动核对：b55 是、b56 否 | 不得因 API 成功而擅自标“已人工核对” |
| `a59` | 元数据，通常是 JSON 字符串 | 先解析，合并指定键，保留未知数据 |
| `a60` | 关联已手动核对：b55 是、b56 否 | 与 a58、a68 独立 |
| `a61` | 关联核对详情 | 注意 a67 的选项值 a61 另表示静态元素 |
| `a62` | 版本 | App 将非空数字规范为两位小数，如 2.0 → 2.00 |
| `a63` | 注释类型：b55 说明、b56 关联 | 该字段在记录级，不是每条 REL 的类型 |
| `a64` | 默认/旧排序 | 具体位置还可有 binding.tabOrder |
| `a65` | 待完成 Switcher | 当前写法 "true" / "false" |
| `a66` | 严禁 AI 编辑 Switcher | 当前读法兼容 true、1、"1"、"true" |
| `a67` | 笔记类别 Radio | 使用真实 a 编码，不猜顺序 |
| `a68` | 唯一性核对：b55 已核对、b56 未核对 | 不能与正文/关联核对混为一谈；App 空值显示未核对 |
| `cct_status` | 记录状态 | 当前创建填 publish |
| `cct_author_id` | WordPress 作者 | 项目创建代码不主动指定 |
| `cct_created` | 服务端创建时间 | 一般不写，不从显示反推服务器时区 |
| `cct_modified` | 服务端修改时间 | 保存后会变；一般不写 |
| `cct_slug` | 返回的 CCT slug：manual_notes | 返回信息，不作业务字段 |

上述是接口/源码契约，不等于本次重新逐个检查了 WordPress GUI 的所有字段类型。a59 等未逐个核实的后台类型不猜。

### 3.2 a67 的七个类别

| 值 | 类别 | 内容职责 |
|---|---|---|
| a55 | 单项总功能逻辑 | 独立功能蓝图，按 #10770 的《1》《3》《4》 |
| a59 | 复合总功能逻辑 | 组合多个功能的顺序、汇总与跳转，只引用单项详情 |
| a56 | 数据类型 | 每个实际 CCT/REL 的权威字段/关系说明 |
| a60 | 页面 | 页面说明及全部唯一元素引用，不存元素详情 |
| a57 | 动态读写元素 | 实际数据库/REL/存储/AI/登录资料读写和显示详情 |
| a61 | 静态读写元素 | 固定文字、图标、本地状态、网址参数等详情 |
| a58 | 其他 | 不属于上述类别的笔记；不要拿它规避分类 |

同一元素、页面、数据资源只复用一条权威笔记。分类由内容与真实来源决定，不用关键词脚本直接判全部正确。

## 4. a59、位置键、颜色、排序

### 4.1 JSON 合并方式

一个示意元数据对象（示例中的未知键表示需保留现有键，不是要求新建此字段）：

```json
{
  "inspectorBindings": [
    {"key":"page|/dashboard?__site=challenged","id":"12040","scope":"page","page":"/dashboard?__site=challenged","label":"控制面板","locked":true,"tabOrder":1}
  ],
  "inspectorMarks": [],
  "inspectorRelatedOrder": {},
  "保留其他现有键": "原值"
}
```

直接写入时 a59 是序列化字符串，例如外层请求体 `{"a59":"{\"inspectorBindings\":[...]}"}`。省略号不是合法请求，应由程序序列化真实合并对象，不手工拼引号。

a59 空值可按空对象读取；已有内容若不是对象，先报告，不覆盖。每个 binding 的 id 要等于所在 CCT324 的真实编号，scope 只能 element/page/site；key、page、label 为字符串。

`binding.locked` 表示该显示绑定已固定选择，**不是 a66 的“禁止 AI 编辑”锁**。不要混为一谈。

### 4.2 页面、站点、元素键

- 页面：`page|/cared-ones/:id/medicine?__site=challenged`。数字记录路径归一为 :id，主机名不进 key；明确子App不能相互串用。历史未带 __site 的页面绑定仍可能读取匹配，不能扩大成新绑定。
- 单站点：`site|challenged` 等，以现有实际值为准。
- 本仓库所有子App：`site|challenged-all`；**不是**同库其他 App 的 `site|afresh-all`。
- 元素主键形式：`el|路径模板|anchor.names 用 < 拼接|@anchor.path`。
- 有明确 `data-inspector-scope` 的复用部件主键：`el|*|scope:实际scope|@实际anchor.path`，可跨页复用。
- 有 `data-inspector-id` 时，anchor.names 通常为 `visible-slot` 或 scope；path 由真实槽位 ID、父使用上下文、固定列表槽位组合。
- 无上述标记时，使用 React/DOM markup 位置。固定语义卡片按固定 key 区分；同一数据列表的各行共享元素说明，不能按每行数据库 ID 造新笔记。
- `source` 可含 file、line、endLine、tag、digest；`alias` 是兼容提示。它们不是任意“重新绑定”依据。旧绑定只有唯一匹配且标签/指纹证据吻合才恢复，不按相似文字批量猜绑定。

**外部 AI 的做法**：已存在就完整复用该 binding；新元素先在 App 核对器点选并取实际 key；不要仅靠源码行猜槽位。代码插入同类标签可能影响自动槽位，必要时使用既有明确 ID 机制，但本文不授权改源码。

### 4.3 颜色、富文档

普通颜色范围：`{"a":开始,"b":结束,"c":颜色编号}`，a 包含、b 不包含，采用 JavaScript UTF-16 偏移，不是 UTF-8 字节，也不是 Python 字符索引。

现有颜色编号按存储顺序：0 警灯红；1 黄页黄；2 兰博基尼橙；3 美元绿；4 红牛蓝；5 推特青；6 老年痴呆紫（内部色名）；7 草莓粉；8 care.com绿；9 Sensor Tower绿；10 care.com浅绿。工具显示顺序与编号顺序不同，不能重新编号。

富文本/Tiptap 文档保存在 `inspectorMarks` 的特殊零长度项：`{"a":0,"b":0,"c":-1,"document":{"type":"doc","content":[...]}}`。a56 同时保留可搜索纯文本。只改 a56 却保留旧 document 会让显示与搜索不一致；不能把特殊项当普通颜色范围平移。没有把握时保留原文并报告，不毁表格/富格式。

已有红黄橙原文按用户规则一字不改；前置文字或搬移段落时保持原文和对应 UTF-16 颜色范围。文档交接不代表授权修改受保护内容。

### 4.4 两种排序

位置排序：a59.inspectorBindings 中匹配位置的 `tabOrder`；a63 决定说明/关联 tab，a64 是旧/default 顺序。

相关列表排序：**写在被显示笔记自己的 a59** 的 `inspectorRelatedOrder`，键为 `所属笔记ID|栏位group`，值是从 1 开始的顺序。group 为 all、b56、b57、b58-data、b58-pages、b58-elements、b58-static。不是把顺序写 REL325，也不是只在父笔记写一个共享数组。

## 5. 查询、过滤、分页：可直接交给其他 AI 的示例

### 5.1 单条与关系

- `GET /jet-cct/manual_notes/10770`：单条对象。
- `GET /jet-cct/manual_notes`：数组。不要把 `per_page=200&page=1` 当可靠分页；实测它曾返回整库 11461 条。
- `GET /jet-rel/325`：按父编号组织的关系对象。
- `GET /jet-rel/325/children/12040`：例如 `[{"child_object_id":"6344","meta":{"a55":["b58"]}}]`。
- `GET /jet-rel/325/parents/6344`：返回 parent_object_id 与 meta；实际方向以字段为准。

### 5.2 简单搜索

```bash
curl --silent --show-error --fail --get \
  --user "$WP_ADMIN_USER:$WP_ADMIN_APP_PASSWORD" \
  'https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes' \
  --data-urlencode '_cct_search=笔记格式' \
  --data-urlencode '_cct_search_by=a55' \
  --data-urlencode '_limit=20'
```

正文查询改 `_cct_search_by=a56`。本次实测只验证单字段，不承诺逗号/数组的多字段搜索语法。

### 5.3 组合过滤

标题含“位置”、正文含“类别”、类别动态，三个条件交集：

```bash
curl --silent --show-error --fail --get \
  --user "$WP_ADMIN_USER:$WP_ADMIN_APP_PASSWORD" \
  'https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes' \
  --data-urlencode '_filters=[{"field":"a55","operator":"LIKE","value":"位置"},{"field":"a56","operator":"LIKE","value":"类别"},{"field":"a67","operator":"=","value":"a57"}]' \
  --data-urlencode '_limit=100' --data-urlencode '_offset=0' \
  --data-urlencode '_orderby=_ID' --data-urlencode '_order=asc'
```

LIKE 值直接写关键词，跟当前代码一致。需要 OR 时分别请求、按 _ID 合并去重，不猜过滤数组的 OR 参数。

编号批量：`[{"field":"_ID","operator":"IN","value":["10770","10658"],"type":"integer"}]`。

版本筛选用 a62；已核对用 a58=b55；关联核对用 a60=b55；唯一性核对用 a68=b55；App 分类用 a57；位置粗筛用 `a59 LIKE 当前key片段`，之后必须解析 JSON 检查完整 binding，LIKE 命中不等于同一元素。

### 5.4 分页与全量

用 `_limit=1000&_offset=0&_orderby=_ID&_order=asc`；下一批 offset=1000。响应头 `Jet-Query-Total` 可给总量。本次实测 `_limit=2` 返回两条动态元素、header 总数 9885；offset=2 返回后面两条。数量随数据变化，不写死。

当前 App 大列表每批 1000，取得总量后最多三个分页并行，最后检查尾部新增记录并按 _ID 去重；关系详情按最多 100 个编号一批 IN 查询，并行读取。沿用合理并行，不做 N+1 串行逐条读取。

有并发修改时，全量列表不是事务快照；最终需重新读回关键对象/边，不把一次总数当永久事实。

### 5.5 App 搜索与目录的区别

搜索选择器 `searchInspectorNotes`：q 标题/编号、body 正文、version 版本、appScope 分类、status all/verified/unverified；正文和标题分别筛选，组合为交集。单个数字词会并行查询标题及 _ID LIKE，合并后最多 60 条。多词标题是 AND，不是旧测试期待的任意词 OR。

类别目录 `listInspectorCategoryNotes`：a56/a57/a60/a61 全量类别行，每个 ID 一条；浏览器先按标题/编号、正文、版本、App 交集筛选，再每次展示 50 条。显示 50 不等于只查了 50。大小写和全角经 NFKC 归一；版本空值与 unversioned 区别见同源参数。

## 6. 创建、更新、删除的实际写入链

### 6.1 纯目录笔记的创建请求示意

```json
{
  "a55":"需要填写的实际标题",
  "a56":"需要填写的实际正文",
  "a57":"b57",
  "a58":"b56",
  "a59":"{\"inspectorBindings\":[],\"inspectorMarks\":[]}",
  "a60":"b56",
  "a61":"",
  "a62":"1.00",
  "a63":"b55",
  "a64":"1",
  "a65":"false",
  "a66":"false",
  "a67":"a57",
  "a68":"b56",
  "cct_status":"publish"
}
```

这是字段模板，不是授权执行的业务笔记。类别目录的现有创建封装实际上不要求绑定/REL325，也未主动设置所有上述状态；不要因为模板更齐就批量覆盖已有默认。标题末尾加真实编号时，先创建取编号，再按 #10770 最小更新，不生成假编号。

### 6.2 当前位置“新建新关联注释”

先创建 CCT324 → 回读编号、标题正文与状态 → 在新记录 a59 加当前 page/element/site binding → 回读显示。不等于建立 REL325。该按钮名称里的“关联”指与当前位置绑定。

### 6.3 “新增关联已有注释”

选择已有 CCT324 → 读取原 a59 → 保留所有已绑定位置，追加当前实际 key → 必要时设置当前注释 tab/顺序 → 保存和回读 → 当前列表显示同一笔记。不会把旧正文复制成另一个 ID，不替换该位置的其他笔记。

a63 是全记录类型字段，同一笔记出现在多个位置时不要假设可以在不同位置拥有不同的 a63；源码只把 tabOrder 存到具体 binding。修改类型前检查会影响的其他位置。

### 6.4 更新

`POST /jet-cct/manual_notes/实际ID`，只传需要改变的字段。改正文前读最新版、检查 a66 和颜色/富文档；改 a59 前合并当前值，别用旧备份覆盖并发编辑。请求成功后再 GET，确认原始字段、颜色、锁、绑定、关系都保持。

WordPress 可能把 null 空值规范为空字符串，且 cct_modified 会变化；不要把这些表示变化误当新业务值，也不要忽略真实非空字段变化。

### 6.5 解绑 vs 删除

当前位置解绑：从本行 inspectorBindings 移除匹配当前 key 的项，仅 POST a59；保留笔记和其他位置、REL325。

REL 类型解绑：保留其他类型，全部类型为空才 disconnect。

永久删除：查父子边 → 对每条实际 parent/child 用 disconnect → DELETE CCT324 ID → GET 404 → 当前 UI 移除。先确认正文引用、其他位置和关系是否仍需要它；删除范围以明确授权为准，不为“测试接口”删真实笔记。

## 7. REL325 写入请求与保留规则

### 7.1 新增/更新实际数据边

`POST https://app.challenged-dementia.com/afresh/wp-json/jet-rel/325`：

```json
{"parent_id":12040,"child_id":6344,"context":"child","store_items_type":"update","meta":{"a55":["b58"]}}
```

示例编号是实测已有对象，用于说明格式，**不应照抄执行**。真正写入前确认两条 CCT324 存在且符合目标内容。context child 是当前项目的真实请求写法，不改变“父子都是笔记”的事实。

先读取原边；若原 meta.a55 为 [b55,b56]，新增 b58 应保存 [b55,b56,b58]，不是替换成 [b58]。保留原有其他 meta 字段。

现有反向边：保持原 parent/child，不为“规范方向”再添一条反向重复。回读目标 child 的 parents，确认原父仍保留，新增父存在，meta 值一致。

### 7.2 取消整条边

```json
{"parent_id":12040,"child_id":6344,"context":"child","store_items_type":"disconnect"}
```

取消一种类型但还有别的类型时，不用 disconnect；用 update 写剩余数组。App 使用 `unlinkRelatedNote` 可做此合并判断。

### 7.3 层级并非关系数据类型

“总功能 → 页面 → 元素”是内容组织规则，三个层级都仍在 CCT324：总功能引用唯一页面笔记；页面引用唯一动态/静态元素；字段资源写进独立 a56 数据类型笔记。b58 只说明相关关系，不自动证明两端类别或内容层级正确。

## 8. 同源操作 API 完整清单

全部由 `POST /api/server-actions` 包裹 `{name,data}`；每项研究员校验，返回错误需检查。以下是当前源码参数概要，不替代源码校验器；省略字段不一定能用默认覆盖已有数据。

| name | 主要 data | 行为/返回 |
|---|---|---|
| loadInspectorNotes | keys；可选 fingerprint/tag/page/priorKey/priorLabel/legacy/alias | 位置笔记、列表、旧绑定恢复提示；可能补齐类型排序/恢复绑定，不是纯只读 |
| listInspectorPositionNotes | key | 当前位置列表；旧类型排序可能补齐 |
| loadAllInspectorNotes | 当前实现无必要业务参数 | 全量传输 compressedNotes；需共享 notes-transport 解码，不能当普通 notes 数组 |
| listInspectorCategoryNotes | category=a56/a57/a60/a61 | 全类别 notes |
| searchInspectorNotes | q、status；可选 body/version/appScope | 最多 60 条选择器概要，非全量审计 |
| listInspectorNoteVersions | {} | versions |
| saveInspectorNote | key/scope/page/label/title/text；可选 id/create/marks/version/noteType/tabOrder/verified/aiLocked/relationVerified/relationDetails/source/alias | 创建或保存并绑定当前位置 |
| selectInspectorNote | key/id/scope/page/label；可选 noteType/tabOrder/source/alias | 已有笔记绑定当前位置，返回 note |
| updateBoundInspectorNote | key/id/title/text/version/noteType/tabOrder/verified/relationVerified/relationDetails；可选 marks/aiLocked | 检查属于位置后保存指定 ID |
| unlinkInspectorPositionNote | key/id | removedKeys，删除绑定不是删除正文 |
| reorderInspectorPositionNotes | key/noteType/ids | 写各匹配 binding.tabOrder，返回列表 |
| deleteInspectorNote | id | 解除全部直接 REL325 后永久删除；返回 deleted 对象或 error |
| setInspectorNoteCategory | id/category | 只写 a67 后回读 note |
| setInspectorNoteAppScope | id/appScope | 只写 a57 后回读 note |
| setInspectorNoteUniqueness | id/uniqueness=b55/b56 | 只写 a68 后回读 note |
| createInspectorCatalogueNote | category/appScope/title/text/version；可选 marks | 返回新 id，不建位置/REL325 |
| listRelatedNotes | id | parents+children 对应完整笔记、side、relationTypes |
| linkRelatedNote | id；otherId 或 create 二选一；可选 relationType=b56/b57/b58 | 建笔记关系/可先创建再关联，保留旧类型，返回 notes |
| unlinkRelatedNote | id/parent/child；可选 relationType | 删除一种类型或整条边，返回 notes |
| updateRelatedNote | id/otherId/title/text/verified/relationVerified/relationDetails；可选 marks/version/todo/aiLocked | 编辑 otherId，不写到当前父 id，返回 notes |
| reorderInspectorRelatedNotes | id/group/ids | 写各显示笔记的 inspectorRelatedOrder，返回列表 |
| duplicateInspectorNoteVersion | id/version | 新 CCT324+复制全部直接 REL325+原→新 b55，返回 note |
| submitNoteCorrection | id/title/text/expected={title,text,verified}/confirmVerified | AI 建议提交；拒绝 a66 锁、并发原文变化或未确认已核对修改 |

当前版本数字输入为非负整数或最多两位小数，保存成两位小数；标题通常 1–240 字符，正文上限 100000；key 通常不超过 600。它们是现有同源校验，不是本文新增限制。直接 WordPress 接口不能假设强制执行同样校验。

### 8.1 AI 分析操作（本文不调用）

| name | 主要参数 | 行为 |
|---|---|---|
| explainReadWrite | context JSON 字符串；可选 mode full/origin、scope、noteKeys、noteId、draft | 回读当前笔记+REL325，服务端读真实页面源码，与浏览器证据核对，返回 report/error |
| checkNoteConflicts | id | 当前笔记与直接关系笔记文字比较；不代表实际代码已验证 |
| analyzeSiteNote | page/noteId/evidence/chunk/chunks/omissions；可选 pageNoteIds | 全站分块分析，缺证据明确列出 |
| chatAboutCorrection | page/target/noteId/basisNoteIds/reason/draftTitle/draftText/messages | 修改建议讨论，不自动保存 |

这些是 App 既有分析功能，不是授权让其他 AI 调用别的模型代写笔记。用户规则：笔记文档由正在处理任务的助手自己逐句撰写，不调用其他 AI 代写；分析有费用/副作用时不能擅自运行。报告不等于修改，提交是独立明确操作。

## 9. 核对器界面功能和数据从哪里来

### 9.1 入口、范围、显示

研究员身份显示“读写核对 / Inspect”。范围包括元素、整页、全子App、所有子App、所有数据类型、所有动态读写元素、所有静态读写元素、所有页面。当前位置的说明/关联两个 tab 用 a63；目录用 a67；App 过滤用 a57；正文/关联/唯一性分别用 a58/a60/a68。

面板支持拖动/边角调整尺寸、A−/A+；当前限制 max-h 80vh、内部可滚动。关联按钮外层不拦截点击，按钮仍遵守加载/保存禁用状态。不要用“解除禁用”解决读取未完成。

“浏览正文”跳到当前笔记正文位置，不创建/复制/修改记录。列表折叠和展开是本地 UI 状态；相关列表先展示两条再扩展，独立面板各自排序。

### 9.2 选择模式与浏览模式

选择模式点击实际元素，读取 DOM/React 槽位、文案、组件、源码标签、链接、处理器、属性和已记录字段匹配；阻止该点选穿透成业务操作。浏览模式正常使用页面。

**不是全局只读保证**：经过 wordpress-client 的 non-GET 写在选择模式会被拦截；绕过它的直接 fetch、Woo/代理、同源 server-actions 等主要是观察记录，并非统一拦截。笔记保存操作自身仍可运行。不能承诺“打开核对器后所有接口都不可能写数据”。

记录器在浏览器内存中保存最多 600 个请求；GET 数组样本最多 40 行。字段包括 id/at/path/method/endpoint/params/body/blocked/status/rows/callers/via。样本和字符串字段匹配不能代替整库或实际代码调用证据；刷新/清空后记录会变化。

### 9.3 读写分析与来源

端点按共享字典解码为 CCT/REL/Woo/Dokan 名称、列、选项；展示请求、过滤、输入输出样本、来源链与决定显示值的代码。数字编码无语义，不从它猜含义。

AI 三方核对依赖：当前 CCT324/REL325 原文、服务端读取的实际部署源码、浏览器提供的实际页面/请求证据。缺源码、页面、关系或采样不足应报告缺证据，不能只比两个说明文本就说全部一致。

### 9.4 编辑、颜色、状态、版本

主编辑器改标题/正文/颜色/状态后保存；类别、App分类、唯一性选择器有各自即时写入回读和 ID 事件，不等同主正文 Save。保存失败不能当已保存，当前草稿不能被无关刷新清掉。

复制版本会新建 ID、复制标题正文颜色/状态和全部直接关系，再加原→新 b55 版本边；当前源码不把位置绑定复制到新记录，必须用户选择切换位置后才绑定。不能把“复制版本”当新增同一权威元素的无意义副本。

当前版本复制的 payload 未显式复制 a67；此处只记录源码事实，不为本文擅自更改功能。需要核对新版本分类，不能承诺所有分类字段都完整继承。

## 10. 写作、锁定与真正完成的标准

每次写/改笔记前 GET 并完整阅读最新版 #10770；本次读到其修改时间 2026-12-06 01:06:35，之后仍应重新读取，不依赖本文缓存。

- 一条页面笔记挂该页“整页→页面说明注释”第一条；整页关联注释挂该页使用的单项/复合总功能逻辑。
- 页面只写说明和真实完整标题+编号引用，元素详情不重复放页面；总逻辑引用唯一页面和元素，不能倒置成元素反指页面索取详情。
- 动态/静态元素正文开头用一致的“类别：动态读写元素。”/“类别：静态读写元素。”，与 a67 同步；实际数据调用依据具体代码/字典，不能用搜索命中批量猜类别。
- 每个 CCT/REL 一条独立数据类型笔记；名称、字段、选项、父子对象按核实的原值，已有就引用，不复制。
- 总逻辑按《1》《3》《4》；通知推送和其他按具体逻辑逐项连续编号；共享流程只引用，不重复。
- 锁 a66 不自解锁；一般“全改”不算具体锁定授权。App 的 AI 修改提交路径本身拒绝锁定，不伪装成人工 origin 绕过。
- 已标红黄橙文字不动；移位保留标色，富文档不破坏。必要授权的范围只能用于被允许的具体修改。
- 只改本仓库 App 的笔记。站点/绑定与当前源码证据共同确认范围，不把同库别的 App 自动拉进来。
- 写完 GET 原记录与关系回读，再在 App 核对器**逐条打开正文、滚动全文、目视颜色/格式及引用**。只查询接口、只看编号/目录或只截图首屏不算所有笔记验证完成。

#10770 当前仍存在部分较早章节骨架与后面唯一性规则的表述差异；本文以用户最新明确层级要求说明接口用法，不默默改规范，也不授权其他 AI 自行修改受保护的规范段落。

## 11. 本次证据与不能声称的部分

### 11.1 逐项核实结果

| 检查项 | 结果 | 证据范围 |
|---|---|---|
| 单条笔记、列表、关系查询 | 通过 | 真实 HTTPS GET |
| 标题/正文 _filters、类别交集、_ID IN、无匹配 | 通过 | 非破坏性真实 GET |
| _cct_search_by=a55/a56 | 通过 | 真实标题/正文/空匹配 GET |
| _limit/_offset/Jet-Query-Total | 通过 | 两行分页、后两行及总数头 |
| CCT集合/单条、REL 支持方法 | 通过 | WordPress API 根索引注册信息；OPTIONS 返回无可解析 JSON，不把它当证明 |
| 创建不传作者、POST更新、DELETE链 | 源码核实 | 没有本次创建/修改/删除业务记录实测 |
| 稳定键、a59合并、排序、富文档 | 源码核实 | 未对每个真实元素重新点选 |
| App 全部同源操作 | 源码核实 | 未逐个对发布站端到端执行 |
| Draftbit 最新保存版本与运行 | 未核实 | 不能承诺兼容/已同步 |

### 11.2 现有契约测试结果（本次 27 项）

- 位置存储：12/12 通过。
- 删除链：2/2 通过。
- 目录创建：3/3 通过。
- 版本关联：1/1 通过。
- 相关操作：7/8 通过；失败项旧预期要求传入版本 2.0，当前校验实际规范为 2.00。
- 旧搜索测试：0/1 通过；旧测试按任意词 OR 取并集/两次查询，当前搜索按多词 AND 交集，模拟与预期已不符合当前契约。

合计 **25/27 通过，2/27 失败**。本次是文档任务，没有借机修改业务代码或更改测试来掩盖失败。真实搜索已额外 GET 验证；失败不等于本文已修复这些旧测试。

### 11.3 不做错误承诺

本文完成的是数据/接口/功能交接说明，不是全站笔记全文语义审计，不是所有页面目视验证，不是发布或 Draftbit 兼容认证。接口注册支持 PATCH，不等于本次已执行；源码有函数，不等于已验证线上每个函数；HTTP 200 不等于业务写入和回读成功。

## 12. 其他 AI 接手的最短工作顺序

1. 确认当前仓库/站点，只用 /afresh；先找已有秘密配置，不猜账号或密码。
2. GET 最新 #10770 全文；读取目标笔记、完整 a59、全部 parents/children。
3. 搜索现有同页面/同槽位/同数据资源的权威笔记，检查真实分类与范围。
4. 只按此次明确授权选择：改 CCT字段、改 binding、改 REL类型、解绑、删除或复制版本；不要混成一个操作。
5. 元素新绑定从真实核对器取稳定 key；保留现有未知字段、红黄橙原文、富文档、颜色和其他位置/关系。
6. 写入仅改必要字段，合理并行但同一 ID 的写入合并；超时先读回，不重复创建。
7. 回读完整字段/绑定/关系，再逐条在 App 核对器目视全文和颜色。
8. 报告每项通过/失败/未验证；提交、项目号、Draftbit实际核对情况分开说明，不把文档完成写成全站完成。

源码索引：`src/lib/inspector-notes.server.ts`（WP读写）；`inspector-notes.functions.server.ts`（同源参数与权限）；`server-action-client.ts`、`src/app/routes/api.server-actions.ts`（传输）；`src/features/inspector/inspect-dom.ts`、`route-key.ts`（键）；`position-bindings.ts`、`note-marks.ts`、`note-order.ts`（元数据）；`recorder.ts`（请求记录）；`src/components/inspector/ReadWriteInspector.tsx`、`ManualNotes.tsx`、`RelatedNotes.tsx`、`NoteCatalogue.tsx`（实际UI）；`src/integrations/wp-schema.ts`（字典）。以接手时文件内容为准，不整体重新生成 wp-schema。
