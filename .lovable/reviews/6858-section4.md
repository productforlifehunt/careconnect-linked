《4》实际落地功能逻辑：

相关页面1 被护理者任务页（/cared-ones/<被护理者ID>/tasks，src/app/routes/cared-ones.$personId.$card.tsx / src/components/cared-ones/CareTasksCard.tsx）

① 读取：按 REL219 取我的被护理者，再按 REL231 取关联到当前被护理者的 CCT204 任务，分「待处理」（Task finish status (a66) =「Not finished」(b55)）和「已完成」（a66 =「Finished」(b56)）两组，标题旁数字是待处理条数。

② 添加：点「添加」打开页内表单，填任务名称（必填）、说明、日期、开始时间、地点，点「添加任务」新建一条 CCT204：Title (a55)、Description (a56)、Date of the task (a61)、Task start time (a62)、Location (a59)；a66 写「Not finished」(b55)，Task help status (a65) 写「Task doesn’t need help」(b55)，Needs payment (a68) 写「No」(b56)；经 REL231 关联当前被护理者。

③ 编辑：点任务行的编辑，行内回填这五项，点「保存」更新这五列。

④ 完成：点任务打开不依赖页面的组件1 任务详情弹窗（src/components/cared-ones/RecordDetailDialog.tsx）。点「标记完成」写 a66 =「Finished」(b56)，Task completed at (a64) 写当前时间；点「改回未完成」写 a66 =「Not finished」(b55)，清空 a64。

⑤ 删除：任务行点删除，在不依赖页面的组件2 删除确认框（src/components/cared-ones/RowActions.tsx）确认；或在不依赖页面的组件1 里点删除并在弹窗内确认。删除这条 CCT204。

相关页面2 护理群组页 tab3 任务（/care-circle/<群ID>?tab=tasks，src/pages/CareCircle.tsx / src/components/care-circle/tabs/TasksTab.tsx）

① 读取：按 REL233 取本群的 CCT204 任务，每条再读 REL232 负责人及回应、REL231 被护理者，分「待办」「已完成」两组。

② 添加/编辑：点「添加任务」或铅笔，打开不依赖页面的组件3 添加/编辑任务弹窗。填标题（必填）a55、描述 a56、任务类型 a57（可多选）、日期 a61、开始 a62、结束 a63、地点 a59、所需人数 a58、帮助状态 a65、照片 a60（存媒体编号）、指派给（群成员或搜索其他用户）。仅新建时有「可见范围」：私密群组写 REL234，个人写 REL235，都不选则全群可见。新建经 REL233 关联本群，每位负责人写一行 REL232，Assigned caregiver status (a55) =「pending」(b55)；编辑更新这些列，新勾的负责人同样写 REL232 pending。编辑、删除只对群管理员和创建人显示。

③ 完成：点任务前圆圈切换，写法同相关页面1 ④。

④ 回应：被指派的人点 ✓ 或 ✗，把自己那行 REL232 a55 改成「accepted」(b56) 或「rejected」(b57)。

⑤ 分享找帮手：点握手图标打开不依赖页面的组件4 分享确认框，可勾「这件事有报酬」并填报酬，确认后写 a65 =「Task needs help」(b56)、a68 =「Yes」(b55)/「No」(b56)、Price (a69)。

⑥ 删除：点垃圾桶直接删除，不弹确认。

⑦ 评论：写 CCT141 Comment，经 REL236 关联任务；回复经 REL142 关联上一条评论。

相关页面3 任务求助页（/tasks，src/pages/TasksNeedingHelp.tsx）

相关页面3 tab1 浏览：读 a65 为「Task needs help」(b56) 或「Task has found help」(b57) 的任务，可搜索、按 a68 筛有无报酬。点「联系」（有报酬为「联系与报价」）打开与发布人的私信（/inbox?tab=messages）；点「我可以帮」打开不依赖页面的组件5 帮忙留言框，留言必填，发送后写一行 REL232 a55 =「pending」(b55)，留言写 CCT141 经 REL236 关联任务。

相关页面3 tab2 我要帮的：按 REL232 读我回应过的任务及状态。

相关页面3 tab3 我分享的：点「想帮的人」展开 REL232 名单；✓ 写该行 a55 =「accepted」(b56)，再写任务 a65 =「Task has found help」(b57)；✗ 断开该行。点「收回分享」写 a65 =「Task doesn’t need help」(b55)。

相关页面4 控制面板（/dashboard，src/pages/Dashboard.tsx）：待办数字 = 我的被护理者（REL219 → REL231）中 a66 =「Not finished」(b55) 的条数；点数字跳到第一条所属被护理者的相关页面1。

可见范围：相关页面1、2、4 读任务时，没有 REL234、REL235 的人人可见；有则只给 REL235 里的人和 REL234 私密群组成员看。相关页面3 不过滤。

日历：相关页面1 或相关页面2 新建任务后，给创建人和每位负责人各建一条 CCT187：Title (a55)、Description (a56)、Location (a61)、Start at (a57)、End at (a58)、Custom Event type (a60) =「todo」(b58)、Tags (a89) = type:task、Status (a63) =「confirmed」(b55)、Show as (a71) =「busy」(b55)、App (a91) 写当前子App；经 REL190 关联该用户，经 REL263 关联回任务。

子任务 REL253：目前没有页面使用。

推送：
1. 指定负责人 → 每位新负责人：「有一项照护任务交给你」，内容为任务标题，点开 /care-circle?tab=tasks&id=任务编号。
2. 改完成状态 → 创建人和全部负责人：「一项照护任务有更新」，内容“某某把一项任务标记为「completed」/「pending」”，点开同上。
3. 点「我可以帮」 → 发布人：「有人愿意帮你这件事」，内容“某某想帮你完成「任务标题」”，点开 /tasks?id=任务编号。
（下接原有通知写入 CCT185 / REL188 / 手机推送 REL189 / CCT186 / CCT151 a95 的通用段落，只保留一次，原文与橙色不改。）
