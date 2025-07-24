# AlignMate

AlignMate 是一个智能对话系统，支持多分支对话管理和AI辅助意图理解。

## 项目结构

- **Frontend**: Next.js + React + TypeScript 前端应用
  - 详细的前端技术文档请参考: [./frontend/README.md](./frontend/README.md)
  - 包含完整的组件架构、状态管理、API集成等技术细节


## 技术栈

| 层级 | 技术选择 | 说明 |
|------|----------|------|
| 框架 | Next.js 14 + React 18 + TypeScript | 现代化React全栈框架 |
| 样式 | TailwindCSS + shadcn/ui | 原子化CSS + 组件库 |
| 状态管理 | Zustand | 轻量级状态管理，支持持久化 |
| 数据持久化 | IndexedDB (via Zustand persist) | 本地数据存储 |
| 可视化 | 自定义布局算法 | 动态计算checkpoint和milestone位置 |
| Service层 | 自研API客户端 + Mock系统 | 完整的服务抽象层 |

## 项目状态与进度

### 已完成模块

1. **核心UI组件**
   - ChatPanel: 对话界面，支持消息显示、输入、分支创建
   - MemoTree: 可视化任务结构图，显示milestone和checkpoint
   - CheckpointSummary: 当前节点摘要信息
   - Consulter: AI意图确认器，支持结构化对话引导

2. **状态管理系统**
   - 完整的Zustand store，管理checkpoints、milestones、consulter状态
   - 支持checkpoint切换、创建、消息管理
   - IndexedDB持久化，支持数据迁移

3. **Service层架构**
   - ChatService: 标准对话API
   - ConsulterService: 结构化意图处理API  
   - CheckpointService: Checkpoint和消息管理API
   - MilestoneService: Milestone数据获取API
   - 完整的Mock系统，支持开发阶段独立运行

4. **布局算法**
   - 动态计算checkpoint和milestone位置
   - 支持分支可视化和路径高亮
   - 响应式布局适配

### 🚧 待集成部分
- Service层与实际后端API的集成
- 实时流式响应支持
- 错误处理和重试机制的完善

## 核心概念与数据模型

### 1. Checkpoint (检查点)
```typescript
interface Checkpoint {
  id: string
  title: string
  type: 'normal' | 'branch'
  description: string
  timestamp: Date
  parentId?: string
  milestoneId?: string
  isActive: boolean        // 是否在当前对话路径上
  position: { x: number, y: number }  // 布局位置
  messages: Message[]      // 该checkpoint的消息
  summary?: CheckpointSummary  // AI生成的摘要
}
```

### 2. Milestone (里程碑)
```typescript
interface Milestone {
  id: string
  title: string
  description: string
  status: 'completed' | 'in_progress' | 'pending'
  checkpoints: string[]    // 关联的checkpoint IDs
  timestamp: Date
}
```

### 3. Message (消息)
```typescript
interface Message {
  id: string
  type: 'user' | 'ai'
  content: string
  timestamp: Date
  isHighlighted?: boolean  // 高亮显示
  isDashed?: boolean       // 虚线预览(来自下一个checkpoint)
}
```

### 4. ConsulterState (咨询器状态)
```typescript
interface ConsulterState {
  userInput: string
  conversations: ConsulterConversation[]
  allIntentions: IntentionSuggestion[]
  quote?: string | null           // 引用的消息
  quotedCheckpointId?: string     // 引用来源checkpoint
  isGenerating: boolean
  round: number                   // 多轮对话轮次
}
```

## 系统架构与交互流程

### 核心交互流程

#### 1. 初始化流程
```
用户启动应用 → 加载示例数据/历史数据 → 显示第一个checkpoint → 可开始对话
```

#### 2. 标准对话流程
```
用户输入消息 → ChatService.sendMessage() → 
后端返回AI回复 → 更新当前checkpoint的messages → 
可能触发新checkpoint创建 → 更新MemoTree显示
```

#### 3. Consulter辅助流程  
```
用户询问 → ConsulterService.getIntentionSuggestions() → 
显示结构化意图选项 → 用户选择 → 
ConsulterService.generateExpression() → 
生成建议表达 → Accept as Input → 进入标准对话流程
```

#### 4. checkpoint创建流程
```
用户点击历史checkpoint → 切换到该checkpoint上下文 → 
输入新消息 → 检测到分支状态 → 
创建新的branch checkpoint → 更新MemoTree显示分支
```

### 关键业务逻辑

#### Checkpoint与Milestone关系
- **一个milestone包含多个checkpoint**
- **Checkpoint的`milestoneId`字段关联到milestone**
- **Milestone状态基于其包含的checkpoint状态动态计算**
- **布局算法确保milestone与checkpoint的视觉对应关系**

#### 消息聚合逻辑 (getAggregatedMessages)
- **构建从根checkpoint到目标checkpoint的路径**
- **收集路径上所有checkpoint的消息**  
- **按时间戳排序展示完整对话历史**
- **添加下一个checkpoint的第一条消息作为虚线预览**

#### Quote机制
- **Quote消息来自下一个checkpoint的第一条用户消息**
- **用户切换checkpoint时自动设置quote**
- **Quote作为上下文信息传递给Consulter**

## 后端集成指南

### Service层API契约

所有API应返回统一格式：
```typescript
interface ApiResponse<T> {
  success: boolean
  data: T
  message?: string
  error?: string
}
```

#### 1. Chat相关API

```
POST /api/chat/send
Request: { checkpointId: string, content: string, timestamp: Date }
Response: { userMessage: Message, aiResponse: Message }

GET /api/chat/history
Request: { checkpointId: string, limit?: number, offset?: number }
Response: Message[]
```

#### 2. Consulter相关API

```
POST /api/consulter/intentions  
Request: { question: string, context?: string, quotedMessage?: string, checkpointId: string }
Response: IntentionSuggestion[]

POST /api/consulter/generate
Request: { selectedIntentions: string[], originalQuestion: string, context?: string, quotedMessage?: string, checkpointId: string }
Response: { expression: string, conversationId: string }
```

#### 3. Checkpoint相关API

```
GET /api/checkpoints
Response: Checkpoint[]

POST /api/checkpoints
Request: { title: string, description: string, type: 'normal' | 'branch', parentId?: string, milestoneId?: string }
Response: Checkpoint

POST /api/checkpoints/branch
Request: { title: string, description: string, parentId: string }
Response: Checkpoint

POST /api/checkpoints/{id}/messages
Request: { messages: Omit<Message, 'id' | 'timestamp'>[] }
Response: Message[]
```

#### 4. Milestone相关API

```
GET /api/milestones
Response: Milestone[]

POST /api/milestones/refresh
Request: { currentCheckpointId: string }
Response: Milestone[]
```

### 数据流与状态同步

#### 前端状态管理
- **AppStore (Zustand)**: 管理全局状态
- **每个checkpoint有独立的ConsulterState**  
- **实时计算milestone状态和checkpoint布局**
- **支持本地持久化和状态迁移**

#### 与后端的数据同步
1. **用户操作触发前端状态更新**
2. **通过Service层调用对应后端API**  
3. **后端返回数据更新前端状态**
4. **UI自动响应状态变化重新渲染**

### 开发环境配置

#### 环境变量
```bash
# .env.local
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api
NEXT_PUBLIC_USE_MOCK_API=true  # 开发时使用mock，生产环境设为false
```

### 部署与运行

```bash
# 安装依赖
pnpm install

# 开发模式 (使用Mock API)
pnpm dev

# 构建生产版本
pnpm build

# 运行生产版本  
pnpm start

# 类型检查
pnpm type-check

# 代码规范检查
pnpm lint
```

## 开发注意事项

### 1. Checkpoint-Consulter关系
- **每个checkpoint有独立的consulter状态**
- **切换checkpoint时consulter状态自动切换**
- **Quote消息自动设置，无需手动操作**
- **后端数据库需要一个空checkpoint作为项目开始**

### 2. 消息路由
- **所有消息发送到当前checkpoint**
- **分支创建时自动处理消息路由**
- **支持从任意checkpoint创建新分支**