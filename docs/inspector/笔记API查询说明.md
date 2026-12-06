# 其他 AI 查询本项目笔记

## 地址与认证

仅使用本站：`https://app.challenged-dementia.com/afresh/wp-json`。
通过 HTTPS Basic Auth 认证：用户名读取现有密钥 `WP_ADMIN_USER`，Application Password 读取 `WP_ADMIN_APP_PASSWORD`。Application Password 与 App 登录密码不同；密钥只通过所在 workspace 的秘密配置传递，不放进源码、文档、URL、截图或日志。本说明不包含密码。

```bash
curl --silent --show-error --fail \
  --user "$WP_ADMIN_USER:$WP_ADMIN_APP_PASSWORD" \
  'https://app.challenged-dementia.com/afresh/wp-json/jet-cct/manual_notes/10770'
```

没有上述密钥的 workspace 不能仅凭本说明完成认证。先检查已有连接和密钥配置，不猜密码、不创建假账号。

## 已实测的只读接口

| 用途 | GET 路径 | 返回 |
|---|---|---|
| 单条笔记 | `/jet-cct/manual_notes/10770` | 单个 JSON 对象 |
| 笔记列表 | `/jet-cct/manual_notes` | JSON 对象数组 |
| 全部关联 | `/jet-rel/325` | 按父笔记编号组织的关联对象 |
| 子笔记 | `/jet-rel/325/children/12040` | 数组，包含 `child_object_id`、`meta` |
| 父笔记 | `/jet-rel/325/parents/10658` | 数组，无关联时为空数组 |

本站实测 `manual_notes?per_page=200&page=1` 返回 11461 条，而不是 200 条；不要假设参数一定分页，更不能只读第一批就声称完成全量查询。数量会随编辑变化。
按 `_ID` 查单条；需要标题、正文或类别搜索时，从已读取列表按 `a55`、`a56`、`a67` 筛选。本说明没有验证服务端其他搜索参数。

## CCT324：manual_notes

| 字段 | 含义 |
|---|---|
| `_ID` | 笔记编号，接口常返回字符串 |
| `a55` | 标题 |
| `a56` | 正文 |
| `a57` | App 分类：b55 通用、b56 Notch 系、b57 Care 系 |
| `a58` | 正文手动核对：b55 是、b56 否 |
| `a59` | JSON 元数据，可能是 JSON 字符串，先解析 |
| `a60` | 关联手动核对：b55 是、b56 否 |
| `a61` | 关联核对详情 |
| `a62` | 版本 |
| `a63` | 注释 tab：b55 说明注释、b56 关联注释；不是笔记类别 |
| `a64` | 注释排序；具体位置也可能有自己的排序 |
| `a65` | 待完成标记 |
| `a66` | 严禁 AI 编辑；开启时一般批量命令不构成修改授权 |
| `a67` | 笔记类别，见下表 |
| `a68` | 唯一性核对：b55 已核对、b56 未核对 |
| `cct_created` / `cct_modified` | 创建 / 修改时间 |

`a67`：a55 单项总功能逻辑；a59 复合总功能逻辑；a56 数据类型；a60 页面；a57 动态读写元素；a61 静态读写元素；a58 其他。代码没有含义，不能根据编号大小猜类别。

### a59 元数据

- `inspectorBindings`：位置绑定数组；常含 `key`、`id`、`scope`、`page`、`label`、`locked`、`tabOrder`、`source`。
- `key` 常见形式：`page|/dashboard?__site=challenged`、`site|challenged-all`、`source|文件|位置|标签`、`el|…`。位置绑定不是业务对象关系。
- `inspectorMarks`：颜色范围数组，`a` 起点、`b` 终点、`c` 颜色编号；范围按 JavaScript UTF-16 偏移。`c=-1` 的特殊项可能保存富文档，不可按普通颜色范围处理。
- `inspectorRelatedOrder`：关联列表排序。读取或修改时保留所有不认识的 JSON 键。

## REL325：笔记之间的关系

示例子笔记返回：

```json
[{"child_object_id":"6344","meta":{"a55":["b58"]}}]
```

`meta.a55` 是多选类型：b56 优先核对笔记，b57 引用笔记，b58 相关笔记。同一关系可以有多个类型；不要误当作 CCT324 的 `a55` 标题，也不要凭字符串出现就推断关系方向。父子关系以实际接口字段为准。

## 查询后应遵守

每次写作前完整读取最新版 #10770；本文件不替代规范。只整理本仓库的 App，`site|afresh-all` 等其他 App 的笔记不碰。先确认引用编号存在、标题和类别正确。
页面笔记只保留页面说明和唯一元素引用；显示、读取、写入及条件详情在对应动态或静态元素笔记。页面的唯一页面笔记挂在整页说明注释。
本说明只授权查询，不授权写入、删除或更改 CCT/REL 结构。笔记内容修改仍按具体用户授权，锁定笔记须针对具体修改二次确认；红黄橙原文不改。改后必须在 App 核对器打开正文核对颜色和格式，接口读回不能替代目视确认。