import { Checkpoint, Milestone, CheckpointSummary, IntentionSuggestion } from '@/types'
import { generateId } from '@/lib/utils'

export const sampleMilestones: Record<string, Milestone> = {
  'm1': {
    id: 'm1',
    title: 'Requirements Analysis & Architecture Design',
    description: 'Project requirements research, technology selection and overall architecture design',
    status: 'completed',
    checkpoints: ['c1'],
    timestamp: new Date('2024-01-01T10:00:00Z')
  },
  'm2': {
    id: 'm2',
    title: 'Core Feature Development',
    description: 'API design, code analysis engine implementation, frontend interface development',
    status: 'completed',
    checkpoints: ['c2', 'c3', 'c3_1', 'c3_2'],
    timestamp: new Date('2024-01-02T10:00:00Z')
  },
  'm3': {
    id: 'm3',
    title: 'Testing & Performance Optimization',
    description: 'Unit testing, integration testing, performance tuning and code quality improvement',
    status: 'completed',
    checkpoints: ['c4', 'c5_1', 'c5', 'c6', 'c5_2'],
    timestamp: new Date('2024-01-02T15:00:00Z')
  },
  'm4': {
    id: 'm4',
    title: 'Deployment & Operations',
    description: 'Production environment deployment, monitoring configuration, user feedback collection',
    status: 'in_progress',
    checkpoints: ['c6_2'],
    timestamp: new Date('2024-01-02T16:00:00Z')
  }
}

export const sampleCheckpointSummary: CheckpointSummary = {
  currentMilestone: 'Development Phase',
  userIntent: 'Build a multi-agent task management system',
  keyDiscussions: [
    'Discussed UI component structure',
    'Agreed on state management approach',
    'Reviewed design specifications'
  ],
  obstacle: 'Need to clarify specific styling requirements',
  expectedUserInput: 'Confirmation on color scheme and layout details',
  nextStepRecommendation: 'Proceed with component implementation after design approval',
  taskGoal: 'Create a functional prototype with all core modules working together'
}


// Example: main path c1 -> c2 -> c3, branch b1 from c2
export const sampleCheckpoints: Record<string, Checkpoint> = {
  c1: {
    id: 'c1',
    title: '项目需求调研',
    type: 'normal',
    description: '调研用户需求，分析现有代码审查工具的不足',
    timestamp: new Date('2024-01-01T10:00:00Z'),
    parentId: undefined, // root node
    milestoneId: 'm1',
    summary: {
      currentMilestone: '需求分析与架构设计',
      userIntent: '开发一个智能代码审查助手，能够自动检测代码质量问题并提供改进建议',
      keyDiscussions: ['分析了GitHub、GitLab等平台的代码审查流程', '调研了SonarQube、CodeClimate等工具的优缺点', '确定了AI辅助审查的核心价值'],
      obstacle: '需要确定具体支持的编程语言范围',
      expectedUserInput: '确认项目的技术栈和目标用户群体',
      nextStepRecommendation: '进行技术选型和架构设计',
      taskGoal: '完成需求分析和可行性评估'
    },
    isActive: true,
    position: { x: 0, y: 0 },
    messages: [
      {
        id: 'msg1',
        type: 'user',
        content: '我想开发一个智能代码审查助手，能够帮助开发团队提高代码质量。你觉得这个想法怎么样？',
        timestamp: new Date('2024-01-01T10:00:00Z')
      },
      {
        id: 'msg2',
        type: 'ai',
        content: '这是一个很有价值的想法！代码审查是软件开发中的关键环节。让我们先分析一下现有工具的局限性：\n\n1. 静态分析工具通常只能发现语法和基础问题\n2. 人工审查耗时且容易遗漏\n3. 缺乏上下文理解和改进建议\n\n你希望这个工具主要解决哪些具体问题？',
        timestamp: new Date('2024-01-01T10:01:00Z')
      },
      {
        id: 'msg3',
        type: 'user',
        content: '主要是希望能够智能识别代码异味、性能问题，并且能提供具体的重构建议，而不只是指出问题。',
        timestamp: new Date('2024-01-01T10:05:00Z')
      },
      {
        id: 'msg4',
        type: 'ai',
        content: '很好的要求！基于你的需求，我们需要设计一个智能化的代码分析系统。关键技术点包括：\n\n**代码理解技术**\n- AST（抽象语法树）解析\n- 静态分析引擎\n- 模式匹配算法\n\n**AI辅助分析**\n- 代码语义理解\n- 上下文关联分析\n- 重构建议生成\n\n接下来我们应该进入技术架构设计阶段。',
        timestamp: new Date('2024-01-01T10:08:00Z')
      }
    ],
    achievesMilestone: true,
    isGoalUpdate: true
  },
  c2: {
    id: 'c2',
    title: '技术架构设计',
    type: 'normal',
    description: '设计系统整体架构，确定技术栈和模块划分',
    timestamp: new Date('2024-01-01T14:00:00Z'),
    parentId: 'c1',
    milestoneId: 'm2',
    isActive: true,
    position: { x: 0, y: 80 },
    messages: [
      {
        id: 'msg5',
        type: 'user',
        content: '现在需求调研完成了，我们来设计技术架构。你建议采用什么样的整体架构？',
        timestamp: new Date('2024-01-01T14:00:00Z')
      },
      {
        id: 'msg6',
        type: 'ai',
        content: '基于你的需求，我建议采用微服务架构：\n\n**前端层**\n- React + TypeScript\n- 代码编辑器组件\n- 结果展示界面\n\n**API网关层**\n- 统一入口\n- 身份认证\n- 请求路由\n\n**服务层**\n- 代码分析服务（核心）\n- 用户管理服务\n- 文件存储服务\n\n**数据层**\n- PostgreSQL（结构化数据）\n- Redis（缓存）\n- MinIO（文件存储）\n\n这种架构具有良好的可扩展性和维护性。',
        timestamp: new Date('2024-01-01T14:02:00Z')
      }
    ],
    hasDecisionVote: true
  },
  c3: {
    id: 'c3',
    title: 'API接口设计',
    type: 'normal',
    description: '设计和实现核心API接口，包括代码提交、分析结果等',
    timestamp: new Date('2024-01-02T09:00:00Z'),
    parentId: 'c2',
    milestoneId: 'm2',
    summary: {
      currentMilestone: '核心功能开发',
      userIntent: '完成API接口设计和基础实现',
      keyDiscussions: ['确定了RESTful API设计规范', '讨论了代码分析的异步处理机制', '设计了错误处理和重试策略'],
      obstacle: '需要考虑大文件代码分析的性能问题',
      expectedUserInput: '确认API的版本管理和向后兼容策略',
      nextStepRecommendation: '开始实现代码分析引擎的核心逻辑',
      taskGoal: '完成API接口设计文档和基础实现'
    },
    isActive: true,
    position: { x: 0, y: 160 },
    messages: [
      {
        id: 'msg7',
        type: 'user',
        content: '架构设计好了，现在我们来设计API接口。主要需要哪些核心接口？',
        timestamp: new Date('2024-01-02T09:00:00Z')
      },
      {
        id: 'msg8',
        type: 'ai',
        content: '对于代码审查助手，我建议设计以下核心API接口：\n\n**1. 代码提交接口**\n```typescript\nPOST /api/v1/analysis/submit\n{\n  "repository": "string",\n  "branch": "string", \n  "files": [{\n    "path": "string",\n    "content": "string"\n  }]\n}\n```\n\n**2. 分析状态查询**\n```typescript\nGET /api/v1/analysis/{analysisId}/status\n```\n\n**3. 分析结果获取**\n```typescript\nGET /api/v1/analysis/{analysisId}/results\n```\n\n这些接口支持异步处理，用户提交代码后立即返回analysisId，然后可以轮询状态直到完成。',
        timestamp: new Date('2024-01-02T09:02:00Z')
      },
      {
        id: 'msg9',
        type: 'user',
        content: '这个设计不错。那错误处理和重试机制应该怎么设计？',
        timestamp: new Date('2024-01-02T09:05:00Z')
      },
      {
        id: 'msg10',
        type: 'ai',
        content: '错误处理和重试机制需要考虑多个层面：\n\n**错误分类**\n- 4xx：客户端错误（参数错误、权限不足等）\n- 5xx：服务端错误（系统异常、超时等）\n- 业务错误：分析失败、文件格式不支持等\n\n**重试策略**\n```python\n# 指数退避重试\nimport time\nimport random\n\ndef retry_with_backoff(func, max_retries=3):\n    for i in range(max_retries):\n        try:\n            return func()\n        except Exception as e:\n            if i == max_retries - 1:\n                raise\n            wait_time = (2 ** i) + random.uniform(0, 1)\n            time.sleep(wait_time)\n```\n\n**幂等性保证**\n- 使用唯一的analysisId\n- 重复提交返回相同结果\n- 支持断点续传',
        timestamp: new Date('2024-01-02T09:08:00Z')
      }
    ],
    achievesMilestone: true,
  },
  c4: {
    id: 'c4',
    title: '代码分析引擎实现',
    type: 'normal',
    description: '实现核心的代码分析引擎，支持AST解析和静态分析',
    timestamp: new Date('2024-01-02T11:00:00Z'),
    parentId: 'c3',
    milestoneId: 'm3',
    isActive: true,
    position: { x: 0, y: 240 },
    messages: [
      {
        id: 'msg11',
        type: 'user',
        content: 'API设计完了，现在开始实现代码分析引擎。你建议从哪里开始？',
        timestamp: new Date('2024-01-02T11:00:00Z')
      },
      {
        id: 'msg12',
        type: 'ai',
        content: '建议按以下步骤实现：\n\n**第一步：AST解析器**\n```python\nfrom ast import parse, NodeVisitor\n\nclass CodeAnalyzer(NodeVisitor):\n    def visit_FunctionDef(self, node):\n        # 分析函数复杂度\n        self.check_function_length(node)\n        self.check_parameter_count(node)\n```\n\n**第二步：规则引擎**\n- 代码异味检测（长方法、重复代码）\n- 性能问题识别（循环嵌套、内存泄漏）\n- 安全漏洞扫描（SQL注入、XSS）\n\n先从Python开始支持，后续扩展其他语言。',
        timestamp: new Date('2024-01-02T11:02:00Z')
      }
    ],
    hasDecisionVote: true
  },
  c5_1: {
    id: 'c5_1',
    title: '性能优先测试策略',
    type: 'branch',
    description: '探索以性能测试为核心的替代测试方案',
    timestamp: new Date('2024-01-02T12:00:00Z'),
    parentId: 'c4',
    milestoneId: 'm3',
    isActive: false,
    position: { x: -80, y: 240 },
    summary: {
      currentMilestone: '测试与性能优化',
      userIntent: '探索性能优先的测试策略，确保代码分析引擎的高性能',
      keyDiscussions: ['讨论了负载测试的重要性', '考虑了大文件分析的性能瓶颈', '设计了渐进式测试方案'],
      obstacle: '需要平衡测试覆盖度和执行效率',
      expectedUserInput: '确认性能基准和测试目标',
      nextStepRecommendation: '实施性能监控和基准测试',
      taskGoal: '建立性能优先的测试体系'
    },
    messages: [
      {
        id: 'msg13',
        type: 'user',
        content: '我在考虑是否应该优先做性能测试，因为代码分析引擎可能会处理很大的文件。你觉得呢？',
        timestamp: new Date('2024-01-02T12:00:00Z')
      },
      {
        id: 'msg14',
        type: 'ai',
        content: '很好的考虑！对于代码分析引擎，性能确实是关键。建议采用**性能优先测试策略**：\n\n## 性能测试方案\n\n### 基准测试\n```python\nimport time\nimport memory_profiler\n\n@memory_profiler.profile\ndef analyze_large_file(file_path):\n    start_time = time.time()\n    # 代码分析逻辑\n    execution_time = time.time() - start_time\n    return execution_time\n```\n\n### 性能目标\n- **小文件** (<100KB): <1秒\n- **中等文件** (100KB-1MB): <5秒  \n- **大文件** (>1MB): <30秒\n\n### 优化策略\n- 增量分析（只分析变更部分）\n- 并行处理多个文件\n- 缓存AST解析结果\n\n这样可以确保用户体验的同时保证功能完整性。',
        timestamp: new Date('2024-01-02T12:02:00Z')
      }
    ],
    achievesMilestone: true,
  },
  c5: {
    id: 'c5',
    title: '单元测试框架搭建',
    type: 'normal',
    description: '搭建完整的单元测试框架，覆盖核心分析功能',
    timestamp: new Date('2024-01-02T13:00:00Z'),
    parentId: 'c4',
    milestoneId: 'm3',
    isActive: true,
    position: { x: 0, y: 320 },
    summary: {
      currentMilestone: '测试与性能优化',
      userIntent: '建立完善的单元测试体系，确保代码分析引擎的可靠性',
      keyDiscussions: ['选择了pytest作为测试框架', '设计了测试数据和mock策略', '建立了CI/CD测试流程'],
      obstacle: '复杂的AST分析逻辑需要精心设计测试用例',
      expectedUserInput: '确认测试覆盖率目标和质量标准',
      nextStepRecommendation: '实施集成测试和端到端测试',
      taskGoal: '达到90%以上的测试覆盖率'
    },
    messages: [
      {
        id: 'msg15',
        type: 'user',
        content: '代码分析引擎基本实现了，现在需要搭建测试框架。你推荐什么测试策略？',
        timestamp: new Date('2024-01-02T13:00:00Z')
      },
      {
        id: 'msg16',
        type: 'ai',
        content: '对于代码分析引擎，建议采用分层测试策略：\n\n## 测试框架选择\n\n```bash\n# 安装测试依赖\npip install pytest pytest-cov pytest-mock\nnpm install --save-dev jest @testing-library/react\n```\n\n## 测试层次\n\n### 1. 单元测试\n```python\n# test_analyzer.py\nimport pytest\nfrom analyzer import CodeAnalyzer\n\ndef test_function_complexity():\n    code = """\ndef complex_function(a, b, c, d, e):\n    if a > b:\n        for i in range(c):\n            if d == e:\n                return i\n    return None\n    """\n    \n    analyzer = CodeAnalyzer()\n    result = analyzer.analyze_code(code)\n    \n    assert result.complexity_score > 5\n    assert "函数复杂度过高" in result.suggestions\n```\n\n### 2. 集成测试\n- API接口测试\n- 数据库操作测试\n- 外部服务集成测试\n\n### 3. E2E测试\n- 用户提交代码到获得结果的完整流程\n\n目标：单元测试覆盖率 >90%',
        timestamp: new Date('2024-01-02T13:02:00Z')
      }
    ],
  },
  c6_2: {
    id: 'c6_2',
    title: 'Branch Implementation',
    type: 'normal',
    description: 'Continue with branch approach',
    timestamp: new Date('2024-01-02T13:30:00Z'),
    parentId: 'c5_1',
    milestoneId: 'm4',
    isActive: false,
    position: { x: -80, y: 320 },
    messages: [
      {
        id: 'msg29',
        type: 'user',
        content: '基于性能优先的策略，现在开始具体实现负载测试框架吧。',
        timestamp: new Date('2024-01-02T13:30:00Z')
      },
      {
        id: 'msg30',
        type: 'ai',
        content: '好的！让我们实现一个专门针对代码分析引擎的负载测试框架：\n\n**测试框架架构**\n```python\n# load_test.py\nimport asyncio\nimport time\nfrom concurrent.futures import ThreadPoolExecutor\n\nclass CodeAnalysisLoadTester:\n    def __init__(self, base_url):\n        self.base_url = base_url\n        self.results = []\n    \n    async def test_concurrent_analysis(self, file_count=100):\n        tasks = []\n        for i in range(file_count):\n            task = self.analyze_single_file(f"test_file_{i}.py")\n            tasks.append(task)\n        \n        start_time = time.time()\n        results = await asyncio.gather(*tasks)\n        total_time = time.time() - start_time\n        \n        return {\n            "total_files": file_count,\n            "total_time": total_time,\n            "avg_time_per_file": total_time / file_count,\n            "success_rate": sum(1 for r in results if r.success) / file_count\n        }\n```\n\n**性能指标监控**\n- 并发处理能力\n- 内存使用峰值\n- CPU占用率\n- 响应时间分布',
        timestamp: new Date('2024-01-02T13:32:00Z')
      }
    ]
  },
  c6: {
    id: 'c6',
    title: 'Integration Test',
    type: 'normal',
    description: 'Integration testing',
    timestamp: new Date('2024-01-02T15:00:00Z'),
    parentId: 'c5',
    milestoneId: 'm3',
    isActive: true,
    position: { x: 0, y: 400 },
    messages: [
      {
        id: 'msg31',
        type: 'user',
        content: '单元测试完成了，现在需要做集成测试。应该测试哪些集成场景？',
        timestamp: new Date('2024-01-02T15:00:00Z')
      },
      {
        id: 'msg32',
        type: 'ai',
        content: '集成测试需要验证各个组件协同工作的情况：\n\n**关键集成场景**\n\n**1. 端到端工作流**\n```python\ndef test_full_analysis_workflow():\n    # 1. 用户提交代码\n    response = client.post("/api/analysis/submit", {\n        "files": [{"path": "test.py", "content": test_code}]\n    })\n    analysis_id = response.json()["analysis_id"]\n    \n    # 2. 等待分析完成\n    while True:\n        status = client.get(f"/api/analysis/{analysis_id}/status")\n        if status.json()["status"] == "completed":\n            break\n        time.sleep(1)\n    \n    # 3. 获取分析结果\n    results = client.get(f"/api/analysis/{analysis_id}/results")\n    assert results.status_code == 200\n    assert len(results.json()["issues"]) > 0\n```\n\n**2. 数据库一致性测试**\n- 分析结果正确存储\n- 并发请求数据完整性\n- 事务回滚机制\n\n**3. 外部服务集成**\n- Git仓库拉取\n- 通知服务\n- 缓存系统',
        timestamp: new Date('2024-01-02T15:02:00Z')
      }
    ],
    achievesMilestone: true,
  },
  c5_2: {
    id: 'c5_2',
    title: 'Alternative Approach',
    type: 'branch',
    description: 'Second branch from c3 for testing multi-branch layout',
    timestamp: new Date('2024-01-02T12:30:00Z'),
    parentId: 'c4',
    milestoneId: 'm3',
    isActive: false,
    position: { x: -120, y: 240 },
    messages: [
      {
        id: 'msg27',
        type: 'user',
        content: '我觉得应该先做代码质量检测，而不是复杂的分析引擎？',
        timestamp: new Date('2024-01-02T12:30:00Z')
      },
      {
        id: 'msg28',
        type: 'ai',
        content: '这个想法很实用！代码质量检测确实是更容易实现且有立竿见影效果的功能：\n\n**基础质量检测**\n- ESLint集成\n- 代码风格检查\n- 基础安全扫描\n\n**实现方案**\n```javascript\nconst { ESLint } = require("eslint")\n\nasync function analyzeCode(filePath) {\n  const eslint = new ESLint()\n  const results = await eslint.lintFiles([filePath])\n  \n  return results.map(result => ({\n    filePath: result.filePath,\n    messages: result.messages,\n    errorCount: result.errorCount,\n    warningCount: result.warningCount\n  }))\n}\n```\n\n这种渐进式方法能更快获得用户反馈。',
        timestamp: new Date('2024-01-02T12:32:00Z')
      }
    ]
  },
  c3_1: {
    id: 'c3_1',
    title: 'Branch Decision B1',
    type: 'branch',
    description: 'Branch from c2',
    timestamp: new Date('2024-01-02T12:00:00Z'),
    parentId: 'c2',
    milestoneId: 'm2',
    isActive: false,
    position: { x: -80, y: 240 },
    messages: [
      {
        id: 'msg24',
        type: 'user',
        content: '我在考虑是否应该先做一个简化版的架构，只包含核心功能？',
        timestamp: new Date('2024-01-02T12:00:00Z')
      },
      {
        id: 'msg24a',
        type: 'ai',
        content: '这是一个很好的想法！采用MVP（最小可行产品）策略：\n\n**第一阶段：核心功能**\n- 单体应用架构\n- 基础代码分析\n- 简单Web界面\n\n**技术栈简化**\n- Backend: Node.js + Express\n- Frontend: React\n- Database: SQLite\n- 存储: 文件系统\n\n**优势**\n- 快速验证想法\n- 降低初期复杂度\n- 更容易部署和维护\n\n后续可以根据用户反馈逐步演进到微服务架构。',
        timestamp: new Date('2024-01-02T12:02:00Z')
      }
    ]
  },
  c3_2: {
    id: 'c3_2',
    title: 'Branch Decision B2',
    type: 'branch',
    description: 'Another branch from c2',
    timestamp: new Date('2024-01-02T12:00:00Z'),
    parentId: 'c2',
    milestoneId: 'm2',
    isActive: false,
    position: { x: -160, y: 160 },
    summary: {
      currentMilestone: '核心功能开发',
      userIntent: '设计云原生架构，确保应用的高可用性和弹性伸缩',
      keyDiscussions: ['研究了Kubernetes的部署模式', '设计了服务网格架构', '考虑了多云部署策略'],
      obstacle: '云原生架构的学习成本较高',
      expectedUserInput: '确认云服务商选择和预算范围',
      nextStepRecommendation: '先在本地环境验证容器化部署',
      taskGoal: '完成云原生架构设计和技术选型'
    },
    messages: [
      {
        id: 'msg25',
        type: 'user',
        content: '如果考虑云原生部署，我们应该怎么设计架构？需要用到哪些技术？',
        timestamp: new Date('2024-01-02T11:00:00Z')
      },
      {
        id: 'msg26',
        type: 'ai',
        content: '云原生架构可以为你的代码审查系统带来极大的运维优势：\n\n## 核心技术栈\n\n### 容器化\n```yaml\n# docker-compose.yml\nversion: "3.8"\nservices:\n  analyzer:\n    image: code-analyzer:latest\n    environment:\n      - DATABASE_URL=${DB_URL}\n    healthcheck:\n      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]\n      interval: 30s\n      timeout: 10s\n      retries: 3\n```\n\n### Kubernetes编排\n```yaml\n# k8s/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nspec:\n  replicas: 3\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: 0\n```\n\n### 服务网格 (Istio)\n- 流量管理和负载均衡\n- 安全通信 (mTLS)\n- 可观测性 (分布式追踪)\n\n### 优势\n- **弹性伸缩**：根据代码分析任务量自动调整实例数\n- **高可用**：多区域部署，故障自动转移\n- **CI/CD**：GitOps工作流，自动化部署\n\n不过建议先从Docker容器化开始，逐步向云原生演进。',
        timestamp: new Date('2024-01-02T11:02:00Z')
      }
    ]
  }
}

// Sample data for Consulter intentions and expressions - Multi-round support
const sampleIntentionContentsByRound: Record<number, string[]> = {
  1: [
    'Understanding the problem context',
    'Exploring potential solutions', 
    'Clarifying user requirements',
    'Providing relevant examples'
  ],
  2: [
    'Considering implementation details',
    'Identifying potential challenges',
    'Exploring alternative approaches',
    'Discussing best practices'
  ],
  3: [
    'Planning step-by-step execution',
    'Setting up testing strategies',
    'Considering edge cases',
    'Optimizing for performance'
  ],
  4: [
    'Finalizing the solution',
    'Creating documentation', 
    'Planning maintenance',
    'Preparing for deployment'
  ]
}

// Fallback intention contents for rounds beyond 4
const defaultExtraIntentionContents: string[] = [
  'Refining current approach',
  'Adding advanced features',
  'Improving user experience',
  'Enhancing system reliability'
]

// Function to get intentions with fresh IDs each time
export function getIntentionsForRound(round: number): IntentionSuggestion[] {
  const contents = sampleIntentionContentsByRound[round] || defaultExtraIntentionContents
  return contents.map(content => ({
    id: generateId(),
    content,
    selected: false,
    round: round
  }))
}

export const sampleExpression: string = "Based on your selected intentions, I suggest this refined expression of your query: \"{userInput}\". This formulation takes into account the specific aspects you want to focus on and should help generate more targeted responses."