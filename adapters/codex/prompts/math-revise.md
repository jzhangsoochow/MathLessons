---
description: 按稳定 ID 对已有高中数学课题进行局部修改并写入修改记录
argument-hint: "<课题名称或ID> <具体修改要求>"
---

请对已有课题执行局部修改：$ARGUMENTS
1. 先调用 `lesson_list` 与 `lesson_get` 读取当前版本号和稳定 ID（环节 `p1...`、课件页 `s1...`、题目 `q1...`）。
2. 使用 `lesson_update` 按稳定 ID 提交语义修改操作，并填写清晰的修改原因 `reason`。
3. 如校验返回警告或错误，及时修复后汇报修改摘要与最新版本号。
