# 让「Remix of True Afresh Test 8-11」的数据核对器与 careconnect-linked 一致（2026-12-05）

对照快照：Remix 提交 8325999d；本项目最新提交见 git log。

## 1. 笔记类别 CCT324 a67（WP 后台已改）
- a55 单项总功能逻辑、a59 复合总功能逻辑、a56 数据类型、**a60 页面（新增）**、**a57 动态读写元素（原「页面/元素」改名）**、a58 其他。
- Remix 的 note-category.ts 仍是「页面/元素」，没有 a60：需加 a60「页面」，a57 标签改「动态读写元素」，所有 zod 枚举加 a60。

## 2. 核对器分类 tab
- Remix 只有 元素/整页/全子App/所有子App 四个 tab。
- 需新增：「所有数据类型」(a56)、「所有动态读写元素」(a57)、「所有页面」(a60)（标签不带数字编号）。每个列表：显示并可切换 App 分类和唯一性核对、删除（确认弹窗）、上下各一个「新建数据类型/新建动态读写元素/新建页面」（无位置绑定、无 REL325 关联）。

## 3. 搜索栏（所有列表统一）
- 两栏：「搜索标题或编号」+「搜索正文」；右上 App 分类筛选（全部/通用/Notch系独有/Care系独有），右下版本筛选（0.00 两位小数，可输入可下拉）。Remix 没有 NoteFilters，需补到：说明/关联注释列表、相关笔记列表、关联已有注释选择框、三个分类 tab。

## 4. 唯一性核对 a68
- 每条笔记行加下拉「唯一性核对：已核对(b55)/未核对(b56)」，默认未核对，只写 a68 并回读；Remix 无此控件。

## 5. 相关笔记 REL325 b58 拆三栏
- 「相关数据类型笔记」(a56) → 「相关页面笔记」(a60) → 「相关动态读写元素笔记」(其他)。排序组 b58-data / b58-pages / b58-elements 各自独立。

## 6. 数据（共用同一 WP，无需 Remix 再改）
- 160 条只绑定整页位置的笔记已改为 a67=a60，正文/绑定未动。

## 7. 怎么改成一样（按顺序做）
1. 从 careconnect-linked 复制这些文件的当前版本，再按 Remix 自己的 wp-schema 写法接好：
   `src/features/inspector/note-category.ts`、`note-filters.ts`、`note-catalogue.ts`、`note-order.ts`；
   `src/components/inspector/NoteFilters.tsx`、`NoteCatalogue.tsx`、`CatalogueNoteCreate.tsx`、`NoteUniquenessSelect.tsx`、`NoteVersionInput.tsx`、`RelatedNotes.tsx`（三栏）、`ReadWriteInspector.tsx` 里 Tab 定义和三个分类 tab；
   `src/lib/inspector-notes.server.ts` 中 `readCategoryNotes`、`createPlainNote`(category/appScope)、`searchNotes`(appScope)、`setNoteUniqueness`、`reorderRelatedNotes`(b58-pages)；
   对应的 `.functions.server.ts` / `.functions.ts` / `server-actions.server.ts` 注册。
2. 一起复制对应测试（note-category、note-filters、note-catalogue-query、note-order、inspector-note-uniqueness、inspector-catalogue-create、RelatedNotes.relation-types），全部通过后再提交。
3. 不改 WordPress 结构：a60、a68 已由用户在 JetEngine 后台加好，两个 App 共用同一个 `/afresh` 数据。

## 8. 怎么复查核对（必须逐项，不许抽样）
1. 登录 researcher 账号，打开核对器，逐个分类点开：元素、整页、全子App、所有子App、所有数据类型、所有动态读写元素、所有页面。
2. 每个列表检查：两栏搜索 + 右上 App 筛选 + 右下版本筛选都能用；每行有类别、App 分类、唯一性核对三个下拉；切换后刷新仍保持。
3. 每条笔记展开后检查三栏相关笔记：数据类型 / 页面 / 动态读写元素，各自数量与 careconnect-linked 打开同一条笔记时一致。
4. 笔记正文按最新版规则笔记 #10770 复查：页面和总功能逻辑笔记里提到页面或动态读写元素时，只写「见某某笔记 #编号」并建 REL325 b58 关联，不再重复叙述。
5. 唯一性核对只能由用户手动标，AI 不得自动改成「已核对」。
6. 每项写下 ✅/❌ 结果，未查完的明确列出。
