export interface Message {
  id: string
  type: 'user' | 'ai'
  content: string
  timestamp: Date
  isHighlighted?: boolean
  isDashed?: boolean
  isStreaming?: boolean  // 标识消息是否正在流式传输中
}

export interface Checkpoint {
  id: string
  title: string
  type: 'normal' | 'branch'
  description?: string
  timestamp: Date
  parentId?: string
  // Note: milestoneId removed - backend now manages milestone-checkpoint associations via milestone.checkpoints
  lineId?: string // Stores the milestone line ID that this checkpoint belongs to, obtained from milestones/generate response
  summary?: string
  // New properties for branch system
  isActive: boolean // Whether this checkpoint is on the current mainline
  branchId?: string // Branch ID if this is a branch checkpoint, undefined for mainline
  position: { x: number, y: number } // Auto-calculated position for rendering, backend just use {x:0,y:0}
  messages: Message[] // Messages associated with this checkpoint
  previewMessage?: Message // First user message of the next checkpoint (for backtrack preview)
  // Visual status properties
  hasDecisionVote?: boolean // Whether this checkpoint has decision voting (green dot)
  achievesMilestone?: boolean // Whether this checkpoint achieves a milestone (determined from milestone.checkpoints)
  isGoalUpdate?: boolean // Whether this is a goal update checkpoint (pure purple)
  // Optimization for collision detection
  hasBranchAncestor?: boolean // Whether this checkpoint or any ancestor is a branch type
}


export interface Milestone {
  id: string
  title: string
  description: string
  status: 'completed' | 'in_progress' | 'pending'
  checkpoints: string[] // Note: backend returns empty array, kept for type compatibility
  timestamp: Date
  type?: 'project-start' | 'normal' // Type to control sorting order
  lineId?: string // New: backend lineId field for milestone line management
  orderIndex?: number // Preserves backend legend order for consistent rendering
}

export interface IntentionSuggestion {
  id: string
  content: string
  selected: boolean
  round?: number  // Identifies which round this intention comes from
}

export interface ConsulterConversation {
  id: string
  userQuestion: string
  aiIntentions: IntentionSuggestion[]  // Complete intention list for this round (accumulated + new)
  suggestedExpression?: string  // Expression generated for this conversation
  isExpressionAccepted?: boolean  // Whether this expression was accepted
  expressionConversationId?: string  // Backend conversationId for the generated expression
  expressionCheckpointId?: string  // Checkpoint used when generating the expression
  timestamp: Date
}

export interface ConsulterState {
  userInput: string
  conversations: ConsulterConversation[]  // Complete conversation history
  allIntentions: IntentionSuggestion[]  // Global intention state management
  quote?: string | null
  quotedCheckpointId?: string | null  // Track which checkpoint was quoted
  isGenerating: boolean  // Keep for backward compatibility
  isAskingForAdvice: boolean  // Separate state for Ask for Advice
  isGeneratingExpression: boolean  // Separate state for Generate
  round: number  // Track current advice round for multi-round accumulation
  immediateQuestion?: string | null  // For immediate display of user question
}

export interface AppState {
  // Checkpoint state
  currentCheckpointId: string | null
  checkpoints: Record<string, Checkpoint>
  checkpointDimensions: string[] | null
  checkpointDimensionsLoaded: boolean
  checkpointDimensionsHasPreferences: boolean
  
  // Milestone state
  milestones: Record<string, Milestone>
  showMilestones: boolean
  
  // Consulter state - now checkpoint-specific
  consulterStates: Record<string, ConsulterState>  // key: checkpointId, value: consulter state
  
  // Chat state
  chatInput: string
  isSendingMessage: boolean
  immediateMessages: Message[] // Messages to display immediately while checkpoints are being created
  streamingMessageId: string | null  // 当前正在流式传输的消息 ID

  // UI state
  isInitialized: boolean
  taskName: string
  isBranchCreating: boolean
  branchCreationParentId?: string | null
}
