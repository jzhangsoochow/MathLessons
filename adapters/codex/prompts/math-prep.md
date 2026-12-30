---
description: 根据高中数学课题生成人教A版（2024）规范教学设计与互动课件
argument-hint: "<课题名称> [补充要求，如：45分钟、学生基础一般]"
---

请按 `math-lesson` 技能为以下需求备课。

$ARGUMENTS

先读完整讲课逻辑，调用 lesson_start，教师主导时保留 outline 和 flow。必要时只问 1–3 个能改变课堂设计的问题，附原因和建议，已明确或要求照做就直接制作。按教师顺序编写分镜和教案，将教师提示放入 cue。检查 lesson_validate 的错误、警告和分镜，新课 lesson_save，已有课按 ID 用 lesson_update，最后 open_studio。
