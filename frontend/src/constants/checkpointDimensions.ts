export type CheckpointDimensionOption = {
  id: string
  title: string
  example: string
}

export const checkpointDimensionOptions: CheckpointDimensionOption[] = [
  { id: 'plan_stage', title: '规划-阶段/里程碑切换', example: '第一阶段结束，进入执行阶段。' },
  { id: 'plan_task', title: '规划-任务拆解/步骤清单', example: '先整理资料，再写提纲，最后完善内容。' },

  { id: 'decision_stack', title: '决策-技术栈/工具选型', example: '决定用 FastAPI + Postgres，上线先用 Redis 做缓存。' },
  { id: 'decision_method', title: '决策-方法/流程/模式选择', example: '先用访谈+问卷验证，通过后再考虑 A/B。' },

  { id: 'implementation_start', title: '实施-开始实现/推进执行', example: '方案定了，开始写登录接口和用户表。' },
  { id: 'implementation_prototype', title: '实施-原型/交互方案', example: '先做一版低保真原型，把关键页面串起来。' },
  { id: 'implementation_opt', title: '实施-优化/重构/性能', example: '重构结构：按领域拆模块，把业务逻辑抽到 service。' },

  { id: 'evaluation_mid', title: '评估-阶段性评估/风险点', example: '总体进度正常，但支付回调联调可能卡在第三方配合。' },
  { id: 'evaluation_done', title: '评估-完成评估/验收结论', example: '核心用例通过且性能达标，可以收尾进入发布。' },

  { id: 'scope_change', title: '决策-需求/范围变更', example: '新增找回密码和短信验证码，范围扩大。' },
  { id: 'risk_blocker', title: '实施-风险/阻塞/依赖卡点', example: '对方没给 token 和回调地址，联调被卡住。' },
  { id: 'constraint_assumption', title: '决策-约束/假设变化', example: '交付从一个月压到两周，需要重排计划。' },

  { id: 'data_api_change', title: '实施-数据/接口契约变更', example: '接口新增 contact_phone 字段，并把 address 改成可选。' },
  { id: 'ux_change', title: '实施-体验/交互变更', example: '合并步骤并重排顺序，把流程缩短。' },

  { id: 'testing_quality', title: '评估-测试/质量策略调整', example: '必须同伴 Review + 核心接口单测覆盖≥80% 才能合并。' },
  { id: 'release_deploy', title: '实施-发布/部署节点', example: '今晚发布到预生产观察指标，明天再决定生产。' },

  { id: 'feedback_reversal', title: '决策-推翻/否定方案（重来）', example: '验证不成立，推翻原方向，全部推倒重来换新方案。' },
]

