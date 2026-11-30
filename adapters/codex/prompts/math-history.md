---
description: 查看高中数学课题的历史版本、修改记录或进行版本对比与恢复
argument-hint: "<课题名称或ID> [对比或恢复要求]"
---

请处理课题历史记录请求：$ARGUMENTS
1. 先用 `lesson_list` 定位 `topicId`，再调用 `lesson_history` 展示最近 5 个版本、加星版本及细粒度修改记录。
2. 若用户要求对比，调用 `lesson_diff` 列出教案与课件变化；若要求恢复，调用 `lesson_restore`（支持整版或单页/单环节恢复，另存为新版本不覆盖原历史）。
