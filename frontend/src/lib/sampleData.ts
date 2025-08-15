import { Checkpoint, Milestone, Message, ConsulterState, IntentionSuggestion } from '@/types'

export const sampleMessages: Message[] = [
  {
    id: 'm1',
    type: 'user',
    content: 'I want to develop an intelligent code review assistant that can help development teams improve code quality. What do you think about this idea?',
    timestamp: new Date('2024-01-01T10:15:00Z')
  },
  {
    id: 'm2',
    type: 'ai',
    content: 'This is a valuable idea! Code review is a crucial part of software development. Let\'s analyze the limitations of existing tools:\n\n1. Static analysis tools usually only find syntax and basic issues\n2. Manual reviews are time-consuming and prone to oversight\n3. Lack of contextual understanding and improvement suggestions\n\nWhat specific problems do you hope this tool will solve?',
    timestamp: new Date('2024-01-01T10:16:00Z')
  },
  {
    id: 'm3',
    type: 'user',
    content: 'I mainly want it to intelligently identify code smells, performance issues, and provide specific refactoring suggestions, not just point out problems.',
    timestamp: new Date('2024-01-01T10:18:00Z')
  },
  {
    id: 'm4',
    type: 'ai',
    content: 'Great requirements! Based on your needs, we need to design an intelligent code analysis system. Key technical points include:\n\n**Code Understanding Technology**\n- AST (Abstract Syntax Tree) parsing\n- Static analysis engine\n- Pattern matching algorithms\n\n**AI-Assisted Analysis**\n- Code semantic understanding\n- Contextual correlation analysis\n- Refactoring suggestion generation\n\nNext, we should move into the technical architecture design phase.',
    timestamp: new Date('2024-01-01T10:20:00Z')
  }
]

// Example: main path c1 -> c2 -> c3, branch b1 from c2
export const sampleCheckpoints: Record<string, Checkpoint> = {
  c1: {
    id: 'c1',
    title: 'Project Requirements Research',
    type: 'normal',
    description: 'Research user requirements and analyze shortcomings of existing code review tools',
    timestamp: new Date('2024-01-01T10:00:00Z'),
    parentId: undefined, // root node
    summary: 'Analyzed existing code review tools and identified gaps. Need to determine specific programming language support and target user groups. Next: proceed with technology selection and architecture design.',
    isActive: true,
    position: { x: 0, y: 0 },
    messages: [
      {
        id: 'm1',
        type: 'user',
        content: 'I want to develop an intelligent code review assistant that can help development teams improve code quality. What do you think about this idea?',
        timestamp: new Date('2024-01-01T10:15:00Z')
      },
      {
        id: 'm2',
        type: 'ai',
        content: 'This is a valuable idea! Code review is a crucial part of software development. Let me analyze the limitations of existing tools first:\n\n1. Static analysis tools usually only find syntax and basic issues\n2. Manual reviews are time-consuming and prone to oversight\n3. Lack of contextual understanding and improvement suggestions\n\nWhat specific problems do you hope this tool will solve?',
        timestamp: new Date('2024-01-01T10:16:00Z')
      },
      {
        id: 'm3',
        type: 'user',
        content: 'I mainly want it to intelligently identify code smells, performance issues, and provide specific refactoring suggestions, not just point out problems.',
        timestamp: new Date('2024-01-01T10:18:00Z')
      },
      {
        id: 'm4',
        type: 'ai',
        content: 'Great requirements! Based on your needs, we need to design an intelligent code analysis system. Key technical points include:\n\n**Code Understanding Technology**\n- AST (Abstract Syntax Tree) parsing\n- Static analysis engine\n- Pattern matching algorithms\n\n**AI-Assisted Analysis**\n- Code semantic understanding\n- Contextual correlation analysis\n- Refactoring suggestion generation\n\nNext, we should move into the technical architecture design phase.',
        timestamp: new Date('2024-01-01T10:20:00Z')
      }
    ],
    hasDecisionVote: false,
    achievesMilestone: true,
    hasBranchAncestor: false
  },

  c2: {
    id: 'c2',
    title: 'Technical Architecture Design',
    type: 'normal',
    description: 'Design overall system architecture, determine tech stack and module division',
    timestamp: new Date('2024-01-01T11:00:00Z'),
    parentId: 'c1',
    isActive: true,
    position: { x: 0, y: 80 },
    messages: [
      {
        id: 'm5',
        type: 'user',
        content: 'Now that requirements research is complete, let\'s design the technical architecture. What overall architecture do you suggest?',
        timestamp: new Date('2024-01-01T11:05:00Z')
      },
      {
        id: 'm6',
        type: 'ai',
        content: 'Based on your requirements, I suggest adopting a microservices architecture:\n\n**Frontend Layer**\n- React + TypeScript\n- Code editor components\n- Results display interface\n\n**API Gateway Layer**\n- Unified entry point\n- Authentication\n- Request routing\n\n**Service Layer**\n- Code analysis service (core)\n- User management service\n- File storage service\n\n**Data Layer**\n- PostgreSQL (structured data)\n- Redis (cache)\n- MinIO (file storage)\n\nThis architecture has good scalability and maintainability.',
        timestamp: new Date('2024-01-01T11:08:00Z')
      }
    ],
    hasDecisionVote: false,
    achievesMilestone: false,
    hasBranchAncestor: false
  },

  c3: {
    id: 'c3',
    title: 'API Interface Design',
    type: 'normal',
    description: 'Design and implement core API interfaces, including code submission, analysis results, etc.',
    timestamp: new Date('2024-01-01T12:00:00Z'),
    parentId: 'c2',
    summary: 'Designed RESTful API with async processing and error handling. Need to address large file performance and API versioning. Next: implement core analysis engine logic.',
    isActive: false,
    position: { x: 0, y: 160 },
    messages: [
      {
        id: 'm7',
        type: 'user',
        content: 'Architecture design is done, now let\'s design API interfaces. What are the main core interfaces needed?',
        timestamp: new Date('2024-01-01T12:05:00Z')
      },
      {
        id: 'm8',
        type: 'ai',
        content: 'For the code review assistant, I suggest designing the following core API interfaces:\n\n**1. Code Submission Interface**\n```typescript\nPOST /api/v1/analysis/submit\n{\n  "repository": "string",\n  "branch": "string", \n  "files": [{\n    "path": "string",\n    "content": "string"\n  }]\n}\n```\n\n**2. Analysis Status Query**\n```typescript\nGET /api/v1/analysis/{analysisId}/status\n```\n\n**3. Analysis Results Retrieval**\n```typescript\nGET /api/v1/analysis/{analysisId}/results\n```\n\nThese interfaces support asynchronous processing. Users submit code and immediately get analysisId, then can poll status until completion.',
        timestamp: new Date('2024-01-01T12:08:00Z')
      },
      {
        id: 'm9',
        type: 'user',
        content: 'This design is good. How should error handling and retry mechanisms be designed?',
        timestamp: new Date('2024-01-01T12:10:00Z')
      },
      {
        id: 'm10',
        type: 'ai',
        content: 'Error handling and retry mechanisms need to consider multiple levels:\n\n**Error Classification**\n- 4xx: Client errors (parameter errors, insufficient permissions, etc.)\n- 5xx: Server errors (system exceptions, timeouts, etc.)\n- Business errors: Analysis failures, unsupported file formats, etc.\n\n**Retry Strategy**\n```python\n# Exponential backoff retry\nimport time\nimport random\n\ndef retry_with_backoff(func, max_retries=3):\n    for i in range(max_retries):\n        try:\n            return func()\n        except Exception as e:\n            if i == max_retries - 1:\n                raise\n            wait_time = (2 ** i) + random.uniform(0, 1)\n            time.sleep(wait_time)\n```\n\n**Idempotency Guarantee**\n- Use unique analysisId\n- Duplicate submissions return same result\n- Support resumable transfers',
        timestamp: new Date('2024-01-01T12:15:00Z')
      }
    ],
    hasDecisionVote: true,
    achievesMilestone: false,
    hasBranchAncestor: false
  },

  c4: {
    id: 'c4',
    title: 'Code Analysis Engine Implementation',
    type: 'normal',
    description: 'Implement core code analysis engine with AST parsing and static analysis support',
    timestamp: new Date('2024-01-01T13:00:00Z'),
    parentId: 'c3',
    isActive: false,
    position: { x: 0, y: 240 },
    messages: [
      {
        id: 'm11',
        type: 'user',
        content: 'API design is complete, now let\'s start implementing the code analysis engine. Where do you suggest we start?',
        timestamp: new Date('2024-01-01T13:05:00Z')
      },
      {
        id: 'm12',
        type: 'ai',
        content: 'I suggest implementing in the following steps:\n\n**Step 1: AST Parser**\n```python\nfrom ast import parse, NodeVisitor\n\nclass CodeAnalyzer(NodeVisitor):\n    def visit_FunctionDef(self, node):\n        # Analyze function complexity\n        self.check_function_length(node)\n        self.check_parameter_count(node)\n```\n\n**Step 2: Rules Engine**\n- Code smell detection (long methods, duplicate code)\n- Performance issue identification (nested loops, memory leaks)\n- Security vulnerability scanning (SQL injection, XSS)\n\nStart with Python support first, then expand to other languages later.',
        timestamp: new Date('2024-01-01T13:08:00Z')
      }
    ],
    hasDecisionVote: false,
    achievesMilestone: false,
    hasBranchAncestor: false
  },

  // Branch checkpoint example
  b1: {
    id: 'b1',
    title: 'Performance-First Testing Strategy',
    type: 'branch',
    description: 'Explore alternative testing approach focused on performance testing',
    timestamp: new Date('2024-01-01T13:30:00Z'),
    parentId: 'c4',
    branchId: 'branch-performance',
    summary: 'Designed performance-first testing approach with load testing focus. Need to balance test coverage with execution efficiency. Next: implement performance monitoring and benchmarks.',
    isActive: false,
    position: { x: -80, y: 320 },
    messages: [
      {
        id: 'b1m1',
        type: 'user',
        content: 'I\'m considering whether we should prioritize performance testing, since the code analysis engine might handle very large files. What do you think?',
        timestamp: new Date('2024-01-01T13:35:00Z')
      },
      {
        id: 'b1m2',
        type: 'ai',
        content: 'Great consideration! For code analysis engines, performance is indeed critical. I suggest adopting a **Performance-First Testing Strategy**:\n\n## Performance Testing Plan\n\n### Benchmark Testing\n```python\nimport time\nimport memory_profiler\n\n@memory_profiler.profile\ndef analyze_large_file(file_path):\n    start_time = time.time()\n    # Code analysis logic\n    execution_time = time.time() - start_time\n    return execution_time\n```\n\n### Performance Targets\n- **Small files** (<100KB): <1 second\n- **Medium files** (100KB-1MB): <5 seconds  \n- **Large files** (>1MB): <30 seconds\n\n### Optimization Strategies\n- Incremental analysis (only analyze changed parts)\n- Parallel processing of multiple files\n- Cache AST parsing results\n\nThis ensures user experience while maintaining functionality completeness.',
        timestamp: new Date('2024-01-01T13:40:00Z')
      }
    ],
    hasDecisionVote: false,
    achievesMilestone: false,
    hasBranchAncestor: true
  },

  c5: {
    id: 'c5',
    title: 'Unit Testing Framework Setup',
    type: 'normal',
    description: 'Build comprehensive unit testing framework covering core analysis features',
    timestamp: new Date('2024-01-01T14:00:00Z'),
    parentId: 'c4',
    summary: 'Set up pytest framework with mock strategies and CI/CD workflow. Complex AST logic needs careful test design. Goal: 90%+ coverage with integration and E2E testing.',
    isActive: false,
    position: { x: 0, y: 320 },
    messages: [
      {
        id: 'c5m1',
        type: 'user',
        content: 'The code analysis engine is basically implemented, now we need to set up a testing framework. What testing strategy do you recommend?',
        timestamp: new Date('2024-01-01T14:05:00Z')
      },
      {
        id: 'c5m2',
        type: 'ai',
        content: 'For code analysis engines, I suggest adopting a layered testing strategy:\n\n## Testing Framework Selection\n\n```bash\n# Install test dependencies\npip install pytest pytest-cov pytest-mock\nnpm install --save-dev jest @testing-library/react\n```\n\n## Testing Layers\n\n### 1. Unit Testing\n```python\n# test_analyzer.py\nimport pytest\nfrom analyzer import CodeAnalyzer\n\ndef test_function_complexity():\n    code = """\ndef complex_function(a, b, c, d, e):\n    if a > b:\n        for i in range(c):\n            if d == e:\n                return i\n    return None\n    """\n    \n    analyzer = CodeAnalyzer()\n    result = analyzer.analyze_code(code)\n    \n    assert result.complexity_score > 5\n    assert "Function complexity too high" in result.suggestions\n```\n\n### 2. Integration Testing\n- API interface testing\n- Database operation testing\n- External service integration testing\n\n### 3. E2E Testing\n- Complete workflow from user code submission to result retrieval\n\nTarget: Unit test coverage >90%',
        timestamp: new Date('2024-01-01T14:10:00Z')
      }
    ],
    hasDecisionVote: false,
    achievesMilestone: false,
    hasBranchAncestor: false
  }
}

export const sampleMilestones: Record<string, Milestone> = {
  m1: {
    id: 'm1',
    title: 'Requirements Analysis and Architecture Design',
    description: 'Complete user requirement research and system architecture design',
    status: 'completed',
    checkpoints: ['c1', 'c2'],
    timestamp: new Date('2024-01-01T09:00:00Z'),
    type: 'project-start'
  },
  m2: {
    id: 'm2',
    title: 'Core Feature Development',
    description: 'Implement core API interfaces and code analysis engine',
    status: 'in_progress',
    checkpoints: ['c3', 'c4'],
    timestamp: new Date('2024-01-01T12:00:00Z'),
    type: 'normal'
  },
  m3: {
    id: 'm3',
    title: 'Testing and Performance Optimization',
    description: 'Build comprehensive testing system and optimize system performance',
    status: 'pending',
    checkpoints: ['b1', 'c5'],
    timestamp: new Date('2024-01-01T14:00:00Z'),
    type: 'normal'
  }
}

// Sample consultation state for development/testing
export const sampleConsulterState: ConsulterState = {
  userInput: 'How should we optimize the code analysis engine for better performance?',
  conversations: [
    {
      id: 'conv1',
      userQuestion: 'What testing strategy should we use for the code analysis engine?',
      aiIntentions: [
        { id: 'intent1', content: 'Set up unit testing framework', selected: true, round: 1 },
        { id: 'intent2', content: 'Implement integration tests', selected: false, round: 1 },
        { id: 'intent3', content: 'Design performance benchmarks', selected: true, round: 1 }
      ],
      suggestedExpression: 'I want to establish a comprehensive testing strategy that includes unit testing, integration testing, and performance benchmarking to ensure the code analysis engine is reliable and performs well.',
      isExpressionAccepted: true,
      timestamp: new Date('2024-01-01T14:00:00Z')
    }
  ],
  allIntentions: [
    { id: 'intent1', content: 'Set up unit testing framework', selected: true, round: 1 },
    { id: 'intent2', content: 'Implement integration tests', selected: false, round: 1 },
    { id: 'intent3', content: 'Design performance benchmarks', selected: true, round: 1 },
    { id: 'intent4', content: 'Create load testing scenarios', selected: false, round: 2 },
    { id: 'intent5', content: 'Optimize memory usage', selected: true, round: 2 }
  ],
  quote: 'The code analysis engine is basically implemented, now we need to set up a testing framework.',
  quotedCheckpointId: 'c5',
  isGenerating: false,
  isAskingForAdvice: false,
  isGeneratingExpression: false,
  round: 2,
  immediateQuestion: null
}