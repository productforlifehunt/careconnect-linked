# 读写核对器版本对齐说明（给 Remix of True Afresh Test 8-11）

对比基准：本项目（CareConnect，提交 90ed848b）↔ 对方快照（e687a1e9），2026-12-06。
目标：把对方核对器改到与本项目一致。两边框架都是 React Router 7，可直接对照文件改。

## 一、对方必须补上的（本项目已有，对方没有）

1. **核对器面板高度与遮挡**（ReadWriteInspector.tsx / ManualNotes.tsx）
   - 面板根容器 `pointer-events-none`，面板本体 `pointer-events-auto max-h-[80vh] overflow-y-auto`，加 `data-testid="read-write-inspector-panel"`。
   - 「新增关联已有注释」「新建新关联注释」按钮外层包裹改 `pointer-events-none`，两个按钮各自 `pointer-events-auto`，避免重叠层挡住点击。
2. **「新建新关联注释」先确认**（ManualNotes.tsx）：点击后弹 AlertDialog「新建一条注释？将新建一条空注释并关联到当前位置。已有笔记请用"新增关联已有注释"。」确认后才创建。
3. **「新增关联已有注释」替换旧位置**
   - position-bindings.ts 新增 `isOldFormOf(old, current)`：同文件+标签+指纹的旧 source 键、同页面+文件:行+标签的旧 el 键，都视为当前元素的旧写法。
   - inspector-notes.server.ts 的 storeBinding 加 `replaceOld` 参数；selectNote 和自动迁移 rebindRecoveredNote 都传 true，挂新位置时同时删掉同一元素的旧位置，保证一个元素只有一条元素笔记。
   - 补 position-bindings.test.ts 对应测试。
4. **列表「浏览正文」按钮**：新增 note-body-anchor.ts + NoteBodyAnchor.tsx；ManualNotes / RelatedNotes / NoteCatalogue 每行加「浏览正文」，正文框前放锚点，点击滚动到正文。
5. **NoteTextarea 及测试**（NoteTextarea.tsx、NoteTextarea.test.tsx、NoteTextarea.crlf.test.tsx）、RichNoteEditor.test.tsx、rich-note.copy.test.ts：对方没有，照本项目复制。
6. **相关笔记类型**：note-relation-types.ts（+测试）、RelatedNotes.relation-types.test.tsx。
7. **其他本项目独有测试**：note-catalogue.test.ts、page-key.test.ts、sensortower.test.ts（按需）。
8. **临时「核对者登录 / Proofreader sign in」按钮**（登录页 Sign In 下，一键登录 researcher，上线前删除）——仅开发期需要时加。

## 二、对方有而本项目没有的（不要删，保留；如需双向一致再由本项目补）

AiEditLockToggle、ColoredNoteEditor（+2 测试）、LinkedNoteEditor、PriorityNotes（+测试）、NoteAppScopeSelect 测试、NoteCategorySelect 测试、NoteUniquenessSelect 测试；features 下 ai-edit-lock、brand-inventory、event-guard、inspection-chunks、note-app-scope、note-colors、note-links、note-uniqueness、page-identity、project-scope、route-inventory 及其测试、recorder-browse.test、rich-note.test、note-marks.test。
这些属于对方 App 自己的进展（如 a59 aiEditLock 双重锁、a57 App 范围选择、批量写范围），与本项目规则不冲突，保留即可。

## 三、两边都有但内容不同的文件（按第一节逐项合入，不要整文件覆盖）

CatalogueNoteCreate、CorrectionEditor、ManualNotes、NoteCatalogue、NoteCategorySelect、NoteFilters、NoteSearchList、NoteUniquenessSelect、NoteVersionInput、ReadWriteInspector、RelatedNotes、RichNoteEditor、SiteAnalysis、SortableNotes；features 下 cct-notes、conflict-prompt、conflict-report、corrections、note-catalogue、note-category、note-filters、note-marks、note-order、notes-cache、position-bindings、AGENTS.md。
注意：对方 note-category.ts 改用 wp-schema 常量且已含 a61 静态读写元素，position-bindings.ts 用 page-identity 做页面匹配——这些是对方更规范的写法，保留，只把第一节的功能加进去。

## 四、数据层（已一致，无需改）

两边读写同一个 /afresh CCT324 manual_notes 与 REL325；a67 七类（a55/a59/a56/a60/a57/a61/a58）、a63 b55 说明注释 / b56 关联注释、a59 inspectorBindings / inspectorMarks / inspectorRelatedOrder 格式一致。笔记规范以最新 #10770 为准。

## 五、改完验收

1. 跑核对器相关测试全过。
2. 手机 390×844 与桌面打开核对器：面板 ≤80vh 可滚动，两个关联按钮能点中。
3. 新建关联注释出现确认框；关联已有注释后旧位置被移除（读回 a59 确认）。
4. 任一列表点「浏览正文」能跳到正文。
