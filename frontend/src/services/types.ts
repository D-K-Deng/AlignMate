// API Request/Response types for services
import { Checkpoint, Message } from '@/types'

// ===== Common API Types =====
export interface ApiResponse<T> {
  success: boolean
  data: T
  message?: string
  error?: string
}

// ===== Chat Service Types =====
export interface SendMessageRequest {
  lineId: string
  checkpointId: string
  content: string
  timestamp?: Date
}

export interface SendMessageResponse {
  userMessage: Message
  aiResponse: Message
}

export interface ChatHistoryRequest {
  checkpointId: string
  limit?: number
  offset?: number
}

// ===== Consulter Service Types =====
export interface GetIntentionSuggestionsRequest {
  question: string
  context?: string
  quotedMessage?: string
  checkpointId: string
}

export interface GenerateExpressionRequest {
  selectedIntentions: string[] // Array of intention IDs or content
  originalQuestion: string
  context?: string
  quotedMessage?: string
  checkpointId: string
}

export interface GenerateExpressionResponse {
  expression: string
  conversationId: string
}

export interface AcceptExpressionRequest {
  conversationId: string
  checkpointId: string
  linkedMessageId?: string
  accepted?: boolean
}

export interface AcceptExpressionResponse {
  matched: number
  modified: number
}

// ===== Checkpoint Service Types =====
export interface CreateCheckpointFromMessageRequest {
  message: string
  currentCheckpointId?: string
}

export interface CreateCheckpointFromMessageResponse {
  checkpoint: Checkpoint | null // null if AI decides no checkpoint is needed
}

export interface CreateInitialCheckpointRequest {
  title: string
  description?: string
  type: 'normal'
  parentId?: string
  // Note: milestoneId removed - associations now managed via milestone.checkpoints array
}

export interface CreateBranchCheckpointRequest {
  message: string
  parentId: string
}

export interface AddMessagesToCheckpointRequest {
  checkpointId: string
  messages: Omit<Message, 'id' | 'timestamp'>[]
}

export interface UpdateCheckpointSummaryRequest {
  checkpointId: string
}

export interface CheckpointPreferencesRequest {
  dimensions: string[]
}

export interface CheckpointPreferencesResponse {
  dimensions: string[]
  hasPreferences: boolean
}

export interface CheckpointClickRequest {
  checkpointId: string
  source?: string
}

export interface CheckpointClickResponse {
  id: string
}

// ===== Milestone Service Types =====
export interface GetMilestonesRequest {
  lineId?: string // Get milestones for specific milestone line
}

export interface GenerateMilestonesRequest {
  msg: string // Message content to generate milestones from
  id?: string // lineId for milestone line
  branch?: boolean // Whether this is a branch milestone generation
  checkpointId?: string // checkpointId for auto-association with in-progress milestones
  rootCheckpointId?: string // root checkpoint id for project-start milestone
}

export interface GenerateMilestonesResponse {
  id?: string // lineId returned by backend
  draftId?: string
  draftState?: 'draft' | 'applied' | 'canceled'
  action?: 'no' | 'completed' | 'pivot' | 'created'
  milestones: Array<{
    _id: string
    title: string
    description: string
    status?: string
    checkpoints?: string[]
    timestamp?: string
    type?: string
    lineId?: string
    orderIndex?: number
  }>
  currentInProgress?: any // Current in-progress milestone
}

export interface AiSuggestedApplyRequest {
  draftId: string
  items: BulkEditMilestonesRequest['items']
  deleteIds?: string[]
}

export interface AiSuggestedApplyResponse {
  id: string
  milestones: GenerateMilestonesResponse['milestones']
  draftId: string
  draftState: 'applied'
}

export interface AiSuggestedCancelRequest {
  draftId: string
}

export interface AiSuggestedCancelResponse {
  draftId: string
  draftState: 'canceled'
}

export interface AiSuggestedUpdateCheckpointRequest {
  draftId: string
  checkpointId: string
}

export interface AiSuggestedUpdateCheckpointResponse {
  draftId: string
}

export interface RebindMilestoneCheckpointRequest {
  lineId: string
  checkpointId: string
  fromCheckpointId?: string
}

export interface RebindMilestoneCheckpointResponse {
  updated: boolean
  milestone?: any
}

export interface BulkEditMilestonesRequest {
  lineId: string
  items: Array<{
    _id?: string
    title: string
    description?: string
    type?: string
  }>
  deleteIds?: string[]
}

export interface BulkEditMilestonesResponse {
  id: string
  milestones: GenerateMilestonesResponse['milestones']
}

// ===== Error Types =====
export interface ServiceError {
  code: string
  message: string
  details?: any
}

export class ServiceException extends Error {
  public code: string
  public details?: any

  constructor(code: string, message: string, details?: any) {
    super(message)
    this.name = 'ServiceException'
    this.code = code
    this.details = details
  }
}

// ===== Service Configuration =====
export interface ServiceConfig {
  baseUrl: string
  timeout: number
  retries: number
  headers?: Record<string, string>
}
