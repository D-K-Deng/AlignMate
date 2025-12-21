export type CheckpointDimensionOption = {
  id: string
  title: string
  example: string
}

export const checkpointDimensionOptions: CheckpointDimensionOption[] = [
  { id: 'plan_stage', title: '规划阶段变化', example: '第一阶段结束，进入执行阶段。' },
  { id: 'plan_task', title: '任务拆解/步骤', example: '先整理资料，再写提纲，最后完善内容。' },
  { id: 'decision_stack', title: '渠道技术栈//工具选择', example: '这次用线上表单收集数据。' },
  { id: 'decision_method', title: '方法/算法/模式选择', example: '用访谈加问卷的方式来调研。' },
  { id: 'implementation_start', title: '开始实现/推进功能', example: '开始撰写第一章内容。' },
  { id: 'implementation_prototype', title: '原型/交互方案', example: '先画一版流程图草稿。' },
  { id: 'implementation_opt', title: '优化/重构/性能', example: '把结构调整得更清晰易读。' },
  { id: 'evaluation_mid', title: '阶段性评估', example: '目前进度正常，但有两个风险点。' },
  { id: 'evaluation_done', title: '完成评估/收尾', example: '整体完成，结果符合预期。' },
  { id: 'scope_change', title: '需求/范围变更', example: '新增用户访谈这一部分。' },
  { id: 'risk_blocker', title: '风险/阻塞', example: '关键资料缺失，进度卡住。' },
  { id: 'constraint_assumption', title: '约束/假设变化', example: '必须在两周内完成。' },
  { id: 'data_api_change', title: '数据/接口变更', example: '数据模板新增联系方式字段。' },
  { id: 'ux_change', title: 'UI/UX变更', example: '流程顺序调整为先收集再总结。' },
  { id: 'testing_quality', title: '测试/质量策略', example: '需要同伴复核再提交。' },
  { id: 'release_deploy', title: '发布/部署', example: '准备发布对外版本。' },
  { id: 'feedback_reversal', title: '推翻/否定方案', example: '之前思路不成立，全部重来。' }
]
