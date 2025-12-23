export type CheckpointDimensionOption = {
  id: string
  title: string
  example: string
}

export const checkpointDimensionOptions: CheckpointDimensionOption[] = [
  { id: 'plan_stage', title: '阶段/进度变化', example: '准备工作做完了，接下来开始正式去做。' },
  { id: 'plan_task', title: '列步骤/拆任务', example: '先列清单，再去办事，最后回家整理结果。' },

  { id: 'decision_stack', title: '选择工具/方式', example: '这次不当面跑了，改用线上下单更方便。' },
  { id: 'decision_method', title: '选择做法/策略', example: '先小范围试试，如果效果好再扩大。' },

  { id: 'implementation_start', title: '开始行动/真正开做', example: '不再纠结了，我现在就开始整理桌面。' },
  { id: 'implementation_prototype', title: '先做个草稿/试做版', example: '我先写个简单草稿，给你看看方向对不对。' },
  { id: 'implementation_opt', title: '大调整/优化安排', example: '我把整个安排重新排了一遍，顺序也改了。' },

  { id: 'evaluation_mid', title: '阶段检查/风险点', example: '目前进展还行，但有两件事可能会拖慢进度。' },
  { id: 'evaluation_done', title: '完成确认/结论', example: '这件事算完成了，结果符合预期。' },

  { id: 'scope_change', title: '要做的内容变了', example: '除了原来的事情，还要加上这一项。' },
  { id: 'risk_blocker', title: '卡住了/遇到阻碍', example: '关键东西没拿到，导致我现在没法继续。' },
  { id: 'constraint_assumption', title: '条件变了（时间/预算等）', example: '时间变紧了，必须在今天之内完成。' },

  { id: 'data_api_change', title: '信息/表格规则变了', example: '清单里要新增一项联系方式，之前没这项。' },
  { id: 'ux_change', title: '流程顺序/体验调整', example: '流程改成先预约再去办，避免现场排队。' },

  { id: 'testing_quality', title: '检查标准/质量要求', example: '做完后要按清单逐条检查，并让别人再看一遍。' },
  { id: 'release_deploy', title: '交付/正式提交', example: '我把最终版本发给对方确认，准备正式提交。' },

  { id: 'feedback_reversal', title: '推翻重来/换办法', example: '之前那条路不行，我们换个办法从头再来。' },
]

