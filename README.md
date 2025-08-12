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


# AlignMate Backend (API & Schemas)

This document describes the backend as implemented in the provided FastAPI routers and Pydantic schemas.

---

## Configuration

- Upstream LLM settings are read from `app.config.settings`:
  - `settings.api_url` (used as `API_URL`)
  - `settings.api_key` (used as `API_KEY`)
- Models used by routers:
  - Chat / Checkpoint / Milestone: `MODEL_ID = "gpt-5-mini"`
  - Consulter: `MODEL_ID = "gpt-5-nano"`

> Note: Routers use relative paths such as `/chat/send`, `/checkpoints`, `/milestones`. In typical setups these are mounted under an API prefix (e.g., `/api`).

---

## Schemas (`app/schemas.py`)

### `ApiResponse<T>`

```ts
interface ApiResponse<T = any> {
  success: boolean
  data?: T
  message?: string
  error?: string
}
```

### `ChatRequest`

```ts
interface ChatRequest {
  checkpointId: string
  content: string
  timestamp: string // ISO datetime
}
```

### `Message`

```ts
interface Message {
  _id?: string        // alias: id
  checkpointId: string
  type: string        // "user" | "ai"
  content: string
  timestamp: string   // ISO datetime
}
```

### `Checkpoint`

```ts
interface Checkpoint {
  _id?: string        // alias: id
  title: string
  type: string        // "normal" | "branch"
  description?: string | null
  timestamp: string   // ISO datetime
  parentId?: string | null
  milestoneId?: string | null
  isActive: boolean
  position?: Record<string, any> | null    // e.g. { x: number, y: number }
  messages: string[]                       // message IDs
  summary?: string | null
}
```

### `Milestone`

```ts
interface Milestone {
  _id?: string        // alias: id
  title: string
  description?: string | null
  status: string      // "completed" | "in_progress" | "pending"
  checkpoints: string[]
  timestamp: string   // ISO datetime
}
```

### `IntentionSuggestion`

```ts
interface IntentionSuggestion {
  id: string
  description: string
}
```

### `IntentionsRequest`

```ts
interface IntentionsRequest {
  question: string
  context?: string | null
  quotedMessage?: string | null
  checkpointId: string
}
```

### `GenerateExpressionRequest`

```ts
interface GenerateExpressionRequest {
  selectedIntentions: string[]
  originalQuestion: string
  context?: string | null
  quotedMessage?: string | null
  checkpointId: string
}
```

### `GenerateExpressionResponse`

```ts
interface GenerateExpressionResponse {
  expression: string
  conversationId: string
}
```

### `AggregatedMessagesResponse`

```ts
interface AggregatedMessagesResponse {
  messages: Message[]
  preview?: Message | null
}
```

### `AggregatedMessagesApiResponse`

```ts
interface AggregatedMessagesApiResponse {
  success: boolean
  data: AggregatedMessagesResponse
  message?: string
  error?: string
}
```

### `MessageInput`

```ts
interface MessageInput {
  type: string        // "user" | "ai"
  content: string
}
```

### `MessageInputBatch`

```ts
interface MessageInputBatch {
  messages: MessageInput[]
}
```

### `MilestoneGenerationRequest`

```ts
interface MilestoneGenerationRequest {
  msg: string
  id?: string | null
  branch: boolean
}
```

---

## Routers & Endpoints

### Chat Router (`app/routers/chat.py`)

#### `POST /chat/send`

- **Request Body**: `ChatRequest`
- **Behavior**:
  - Reads existing messages for the given `checkpointId`.
  - Saves the incoming user message.
  - Calls upstream LLM with a system prompt `"You are a helpful assistant."` plus conversation history and the new user message.
  - Saves the AI response as a new message.
- **Response**: `ApiResponse<{ userMessage: Message, aiResponse: Message }>`
- **Errors**:
  - Upstream request failures return `HTTP 502`.
  - Response parsing errors return `HTTP 500`.

#### `GET /chat/history?checkpointId=<string>`

- **Response**: `ApiResponse<{ messages: Message[] }>`

### Checkpoint Router (`app/routers/checkpoint.py`)

#### `GET /checkpoints`

- **Response**: `Checkpoint[]`

#### `POST /checkpoints`

- **Request Body**: `Checkpoint`
- **Response**: `Checkpoint`

#### `POST /checkpoints/branch`

- **Request Body**: `Checkpoint` (must include `parentId`)
- **Response**: `Checkpoint`
- **Errors**:
  - If `parentId` is missing, returns `HTTP 400`.

#### `POST /checkpoints/{checkpoint_id}/messages`

- **Request Body**: `MessageInputBatch`
- **Response**: `Message[]`
- **Notes**: Saves the provided messages to the specified checkpoint.

#### `POST /checkpoints/generate`

- **Request Body**: `Message`
- **Behavior**:
  - Loads history via `get_messages(...)`.
  - Sends a Chinese system prompt to upstream LLM to decide whether to create a new checkpoint (“打点”).
  - LLM must return either:
    - `"no"` (do not create a checkpoint), or
    - a short (≤10 Chinese characters) summary indicating the checkpoint title.
- **Response**:
  - `ApiResponse<{ needDot: "no" }>` if LLM says `no`
  - `ApiResponse<{ needDot: "yes", summary: string }>` otherwise
- **Errors**:
  - Upstream call failures return `HTTP 500`.

### Milestone Router (`app/routers/milestone.py`)

#### `GET /milestones?id=<optional lineId>`

- **Query Parameters**:
  - `id` (optional): if present, returns milestones for the specified `lineId` in the order defined by the corresponding `milestone_lines.legend`. If absent, returns milestones for **all** lines combined.
- **Response**: `ApiResponse<{ milestones: any[] }>`
  - ObjectIds and nested types are normalized to plain JSON-compatible values.

#### `POST /milestones/generate`

- **Request Body**: `MilestoneGenerationRequest`
- **Behavior** (high level):
  - Line allocation:
    - If `branch` is `true`, creates a new `lineId` and clones milestones from `id` (if provided) into the new line, preserving order and statuses.
    - Otherwise, uses `id` if provided, or allocates a new `lineId`.
  - Empty line generation:
    - If the target line has no milestones, calls upstream LLM with a system prompt to produce:
      ```json
      {"mode":"create","milestones":[{"title":"...","description":"..."}]}
      ```
      The first generated milestone is set to `"in_progress"`, others to `"pending"`.
  - Evaluation step (when `msg` is non-empty and the line already has milestones):
    - Calls upstream LLM with current context to return:
      ```json
      { "action": "no" | "completed" | "pivot",
        "reason": "...",
        "new": [ {"title":"...","description":"...","status":"in_progress|pending|completed"} ] }
      ```
    - `"no"`: no changes.
    - `"completed"`: marks the current `"in_progress"` milestone as `"completed"` and advances the next milestone to `"in_progress"` if any.
    - `"pivot"`: replaces milestones **from the current position onward** with the returned `new` list; sets `legend` to keep the completed prefix and the new items; updates `activeIndex` accordingly; deletes milestones not present in the updated legend.
- **Response**:
  - `ApiResponse<{ id: string, milestones: any[], currentInProgress: any | null }>`
- **Notes**:
  - Milestones in the database include `lineId`, `status`, `title`, `description`, `checkpoints: []`.
  - `milestone_lines` documents maintain:
    ```json
    { "lineId": "string", "parentLineId": "string|null", "legend": ["milestoneId", "..."], "activeIndex": 0 }
    ```
- **Errors**:
  - Upstream call failures return `HTTP 502`.
  - JSON parsing/format issues return `HTTP 500` with details.

### Consulter Router (`app/routers/consulter.py`)

#### `POST /consulter/intentions`

- **Request Body**: `IntentionsRequest`
- **Behavior**:
  - Calls upstream LLM with a system prompt asking for **3–5** intention options in a JSON array.
  - Parses the returned content as JSON; if parsing fails, returns a single suggestion with the raw content.
- **Response**: `ApiResponse<{ allIntentions: IntentionSuggestion[] }>`
- **Errors**:
  - Upstream failures return `HTTP 500`.

#### `POST /consulter/generate`

- **Request Body**: `GenerateExpressionRequest`
- **Behavior**:
  - Calls upstream LLM to generate a single-sentence expression based on `selectedIntentions` and `originalQuestion`.
  - Saves the generated expression as an AI `Message` in the specified `checkpointId`.
  - Creates a `conversationId` using the current UTC timestamp.
- **Response**: `ApiResponse<{ expression: GenerateExpressionResponse }>`
- **Errors**:
  - Upstream failures return `HTTP 500`.

---

# Backend Documentation (New)

## 1. Running & Configuration

### Environment Variables

```bash
# .env
API_URL=<Upstream LLM chat API, e.g. https://api.openai.com/v1/chat/completions>
API_KEY=<Upstream LLM API Key>
MONGODB_URI=mongodb://localhost:27017/alignmate
PORT=8000
```

In code, `app.config.settings` reads `api_url` and `api_key`.

### Startup

```bash
uvicorn app.main:app --reload --port 8000
```

---

## 2. Data Models & Collections

Pydantic models live in `app/schemas.py`. Mongo collection structures are reflected by CRUD and routers. The following are runtime entity shapes (based on current code behavior):

### 2.1 Message

```json
{
  "_id": "ObjectId",
  "checkpointId": "string",
  "type": "user|ai",
  "content": "string",
  "timestamp": "ISODate"
}
```

### 2.2 Checkpoint

```json
{
  "_id": "ObjectId",
  "title": "string",
  "type": "normal|branch",
  "description": "string|null",
  "timestamp": "ISODate",
  "parentId": "ObjectId|null",
  "milestoneId": "ObjectId|null",
  "isActive": false,
  "position": { "x": 0, "y": 0 } | null,
  "messages": ["ObjectId", "..."],
  "summary": "string|null"
}
```

> `messages` holds message IDs. Full message bodies are retrieved via `/api/chat/history`.

### 2.3 Milestone

```json
{
  "_id": "ObjectId",
  "title": "string",
  "description": "string|null",
  "status": "completed|in_progress|pending",
  "checkpoints": ["ObjectId", "..."],
  "timestamp": "ISODate",
  "lineId": "string"
}
```

> `lineId` is set by the `/api/milestones/generate` flow.

### 2.4 Milestone Line

Used to maintain multiple strategy lines/branches and milestone order.

```json
{
  "_id": "ObjectId",
  "lineId": "string",
  "parentLineId": "string|null",
  "legend": ["milestoneId", "..."],
  "activeIndex": 0
}
```

---

## 3. API Design

### 3.1 Common Response (`ApiResponse`)

```ts
interface ApiResponse<T = any> {
  success: boolean
  data?: T
  message?: string
  error?: string
}
```

### 3.2 Authentication

- Upstream LLM: the backend calls `API_URL` with `API_KEY` as a Bearer token.
- Frontend: no authentication is enforced by these routes.

---

## 4. Endpoints & Examples

The code defines four router groups: **Chat**, **Checkpoints**, **Milestones**, and **Consulter**.

### 4.1 Chat

#### `POST /api/chat/send`

**Request Body (**``**):**

```json
{ "checkpointId": "cp_1", "content": "Hello", "timestamp": "2025-08-12T12:00:00Z" }
```

**Behavior:**

- Reads message history for the checkpoint.
- Saves the incoming user message.
- Calls the upstream LLM with a system prompt and conversation history.
- Saves the AI response.

**Response:** `ApiResponse<{ userMessage: Message, aiResponse: Message }>`

**cURL:**

```bash
curl -X POST http://localhost:8000/api/chat/send \
  -H 'Content-Type: application/json' \
  -d '{"checkpointId":"cp_1","content":"Hello","timestamp":"2025-08-12T12:00:00Z"}'
```

#### `GET /api/chat/history?checkpointId=...`

**Response:** `ApiResponse<{ messages: Message[] }>` (chronological order)

---

### 4.2 Checkpoints

#### `GET /api/checkpoints`

**Response:** `Checkpoint[]`

#### `POST /api/checkpoints`

**Request Body:** `Checkpoint`

**Response:** `Checkpoint`

#### `POST /api/checkpoints/branch`

**Request Body:** `Checkpoint` (must include `parentId`)

**Response:** `Checkpoint`

#### `POST /api/checkpoints/{checkpoint_id}/messages`

**Request Body:**

```json
{ "messages": [ { "type": "user", "content": "..." }, { "type": "ai", "content": "..." } ] }
```

**Response:** `Message[]`

#### `POST /api/checkpoints/generate`

**Purpose:** Decide whether a new checkpoint should be created (and optionally return a short summary title).

**Example Request Body:**

```json
{ "checkpointId": "cp_1", "content": "Start backend implementation", "timestamp": "2025-08-12T12:05:00Z" }
```

**Response:**

```json
{ "success": true, "data": { "needDot": "no" } }
```

or

```json
{ "success": true, "data": { "needDot": "yes", "summary": "Begin backend work" } }
```

---

### 4.3 Milestones (multi-line support)

#### `GET /api/milestones` (optional `?id=<lineId>`)

- Without `id`: returns milestones for all lines (concatenated).
- With `id`: returns milestones only for that line, in the order defined by `milestone_lines.legend`.

**Response:** `ApiResponse<{ milestones: any[] }>`

#### `POST /api/milestones/generate`

**Request Body (**``**):**

```json
{ "msg": "Implement chat + milestones", "id": null, "branch": false }
```

**Behavior:**

- Line allocation: create/choose a `lineId` and (when branching) clone milestones from a parent line.
- Empty-line generation: when a line has no milestones, generate 3–6 items; first is `in_progress`, others `pending`.
- Evaluation/progression: depending on the LLM response `action`:
  - `no`: no changes
  - `completed`: mark current `in_progress` as `completed`, advance next to `in_progress`
  - `pivot`: replace milestones from the current position onward with a new list

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "1",
    "milestones": [ /* ordered */ ],
    "currentInProgress": { /* the current in_progress milestone */ }
  }
}
```

**cURL:**

```bash
curl -X POST http://localhost:8000/api/milestones/generate \
  -H 'Content-Type: application/json' \
  -d '{"msg":"Implement chat + milestones","branch":false}'
```

---

### 4.4 Consulter (intention suggestions & expression generation)

#### `POST /api/consulter/intentions`

**Request Body:**

```json
{
  "question": "How should I split this dialog system into milestones?",
  "context": "Frontend and state management exist",
  "quotedMessage": "Begin backend work",
  "checkpointId": "cp_1"
}
```

**Response:** `ApiResponse<{ allIntentions: { id: string, description: string }[] }>`

#### `POST /api/consulter/generate`

**Request Body:**

```json
{
  "selectedIntentions": ["milestone_breakdown", "timeline_planning"],
  "originalQuestion": "Provide a prioritized milestone expression",
  "checkpointId": "cp_1"
}
```

**Behavior:** Generate a single-sentence expression and save it as an AI message under the provided checkpoint.

**Response:**

```json
{
  "success": true,
  "data": {
    "expression": { "expression": "Define basic CRUD first, then add streaming.", "conversationId": "consulter-..." }
  }
}
```

