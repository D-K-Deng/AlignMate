// Service adapter to integrate services with existing appStore logic
import { Message, Checkpoint, Milestone } from '@/types'
import { chatService } from './ChatService'
import { consulterService } from './ConsulterService'
import { checkpointService } from './CheckpointService'
import { milestoneService } from './MilestoneService'
import { serviceLogger } from './logger'
import { ServiceException, GenerateMilestonesResponse } from './types'

export class ServiceAdapter {
  /**
   * Send a chat message and handle the full conversation flow
   * This integrates with the existing appStore logic
   */
  async sendChatMessage(
    checkpointId: string,
    lineId: string,
    content: string,
    onUserMessage?: (message: Message) => void,
    onAiResponse?: (message: Message) => void
  ): Promise<{ userMessage: Message; aiResponse: Message }> {
    try {
      serviceLogger.info('ServiceAdapter', 'sendChatMessage', `Sending message to checkpoint ${checkpointId}`)
      
      const response = await chatService.sendMessage(checkpointId, lineId, content)
      
      // Notify callbacks (frontend will handle storing in UI state)
      onUserMessage?.(response.userMessage)
      onAiResponse?.(response.aiResponse)
      
      // Note: Messages are already saved to database by chatService.sendMessage
      // No need to call addMessagesToCheckpoint again to avoid duplicates
      
      serviceLogger.info('ServiceAdapter', 'sendChatMessage', 'Message sent successfully')
      return response
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'sendChatMessage', 'Failed to send message', error as Error)
      throw error
    }
  }

  /**
   * Handle consulter workflow - from question to expression generation
   */
  async processConsulterWorkflow(
    question: string,
    checkpointId: string,
    context?: string,
    quotedMessage?: string
  ): Promise<{
    intentions: any[]; // IntentionSuggestion[] but avoiding import issues
    conversationId: string;
  }> {
    try {
      serviceLogger.info('ServiceAdapter', 'processConsulterWorkflow', `Processing question: ${question}`)
      console.log('ServiceAdapter.processConsulterWorkflow called with:', {
        question,
        checkpointId,
        context,
        quotedMessage
      })
      
      const intentions = await consulterService.getIntentionSuggestions(
        question,
        context,
        quotedMessage,
        checkpointId
      )
      
      console.log('ServiceAdapter.processConsulterWorkflow received intentions:', intentions)
      serviceLogger.debug('ServiceAdapter', 'processConsulterWorkflow', `Got ${intentions.length} intentions`)
      
      // Ensure intentions is an array
      const intentionsArray = Array.isArray(intentions) ? intentions : []
      console.log('ServiceAdapter.processConsulterWorkflow - intentions array:', intentionsArray)
      
      return {
        intentions: intentionsArray,
        conversationId: `consulter-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
      }
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'processConsulterWorkflow', 'Failed to process consulter workflow', error as Error)
      throw error
    }
  }

  /**
   * Generate expression from selected intentions
   */
  async generateConsulterExpression(
    selectedIntentions: string[],
    originalQuestion: string,
    checkpointId: string,
    context?: string,
    quotedMessage?: string
  ): Promise<string> {
    try {
      serviceLogger.info('ServiceAdapter', 'generateConsulterExpression', `Generating expression with ${selectedIntentions.length} intentions`)
      
      const response = await consulterService.generateExpression(
        selectedIntentions,
        originalQuestion,
        context,
        quotedMessage,
        checkpointId
      )
      
      serviceLogger.info('ServiceAdapter', 'generateConsulterExpression', 'Expression generated successfully')
      return response.expression
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'generateConsulterExpression', 'Failed to generate expression', error as Error)
      throw error
    }
  }

  /**
   * Create a checkpoint for initialization purposes
   */
  async createCheckpoint(
    title: string,
    description?: string,
    type: 'normal' = 'normal',
    parentId?: string
  ): Promise<Checkpoint> {
    try {
      serviceLogger.info('ServiceAdapter', 'createCheckpoint', `Creating initial ${type} checkpoint: ${title}`)
      const checkpointData = {
        title,
        description: description || "", // Always provide description, use empty string if not provided
        type,
        parentId
      }
      const checkpoint = await checkpointService.createInitialCheckpoint(checkpointData)
      serviceLogger.info('ServiceAdapter', 'createCheckpoint', `Initial checkpoint created: ${checkpoint.id}`)
      return checkpoint
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'createCheckpoint', 'Failed to create initial checkpoint', error as Error)
      throw error
    }
  }

  /**
   * Create a branch checkpoint based on message content
   */
  async createBranchCheckpoint(
    parentId: string,
    message: string
  ): Promise<Checkpoint> {
    try {
      serviceLogger.info('ServiceAdapter', 'createBranchCheckpoint', `Creating branch from ${parentId}`)
      
      const checkpoint = await checkpointService.createBranchCheckpoint(parentId, {
        message,
        parentId
      })
      
      serviceLogger.info('ServiceAdapter', 'createBranchCheckpoint', `Branch checkpoint created: ${checkpoint.id}`)
      return checkpoint
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'createBranchCheckpoint', 'Failed to create branch checkpoint', error as Error)
      throw error
    }
  }

  /**
   * Create a checkpoint based on AI analysis of message content
   */
  async createCheckpointFromMessage(messageContent: string, currentCheckpointId?: string): Promise<{ checkpoint: Checkpoint | null }> {
    try {
      serviceLogger.info('ServiceAdapter', 'createCheckpointFromMessage', 'Creating checkpoint from message content')
      
      const response = await checkpointService.createCheckpointFromMessage(messageContent, currentCheckpointId)
      
      if (response.checkpoint) {
        serviceLogger.info('ServiceAdapter', 'createCheckpointFromMessage', `Checkpoint created: ${response.checkpoint.id}`)
      } else {
        serviceLogger.info('ServiceAdapter', 'createCheckpointFromMessage', 'AI decided no checkpoint needed')
      }
      
      return response
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'createCheckpointFromMessage', 'Failed to create checkpoint from message', error as Error)
      throw error
    }
  }

  /**
   * Update parent checkpoint summary after creating new checkpoint
   */
  async updateCheckpointSummary(parentId: string): Promise<void> {
    try {
      serviceLogger.info('ServiceAdapter', 'updateCheckpointSummary', `Updating parent checkpoint: ${parentId}`)
      
      // Fire and forget operation
      await checkpointService.updateCheckpointSummary(parentId)
      
      serviceLogger.info('ServiceAdapter', 'updateCheckpointSummary', `Parent checkpoint update initiated: ${parentId}`)
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'updateCheckpointSummary', 'Failed to update parent checkpoint', error as Error)
      // Don't throw error - this is a non-critical operation
      console.warn('Failed to update parent checkpoint, continuing...', error)
    }
  }

  /**
   * Sync milestones with backend
   * Supports optional lineId parameter to get specific milestone line data
   */
  async syncMilestones(lineId?: string): Promise<Milestone[]> {
    try {
      serviceLogger.info('ServiceAdapter', 'syncMilestones', `Syncing milestones with backend (lineId: ${lineId})`)
      
      const milestones = await milestoneService.getMilestones(lineId)
      
      serviceLogger.info('ServiceAdapter', 'syncMilestones', `Synced ${milestones.length} milestones`)
      return milestones
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'syncMilestones', 'Failed to sync milestones', error as Error)
      throw error
    }
  }

  /**
   * Generate new milestones based on message content
   * Supports lineId, branch, and checkpointId parameters to match backend milestone line management logic
   */
  async generateMilestones(
    messageContent: string, 
    lineId?: string, 
    isBranch: boolean = false,
    checkpointId?: string
  ): Promise<GenerateMilestonesResponse> {
    try {
      serviceLogger.info('ServiceAdapter', 'generateMilestones', `Generating milestones from message content (lineId: ${lineId}, branch: ${isBranch}, checkpointId: ${checkpointId})`)
      
      const response = await milestoneService.generateMilestones(messageContent, lineId, isBranch, checkpointId)
      
      serviceLogger.info('ServiceAdapter', 'generateMilestones', `Generated ${response.milestones.length} milestones`)
      
      return response
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'generateMilestones', 'Failed to generate milestones', error as Error)
      throw error
    }
  }

  /**
   * Load initial data - checkpoints and milestones
   * Supports optional lineId parameter to load specific milestone line data
   */
  async loadInitialData(lineId?: string): Promise<{
    checkpoints: Checkpoint[];
    milestones: Milestone[];
  }> {
    try {
      serviceLogger.info('ServiceAdapter', 'loadInitialData', `Loading initial data from services (lineId: ${lineId})`)
      
      // Load in parallel
      const [checkpoints, milestones] = await Promise.all([
        checkpointService.getCheckpoints(),
        milestoneService.getMilestones(lineId)
      ])
      
      serviceLogger.info('ServiceAdapter', 'loadInitialData', `Loaded ${checkpoints.length} checkpoints and ${milestones.length} milestones`)
      
      return { checkpoints, milestones }
      
    } catch (error) {
      serviceLogger.error('ServiceAdapter', 'loadInitialData', 'Failed to load initial data', error as Error)
      throw error
    }
  }

  /**
   * Handle service errors gracefully
   */
  handleServiceError(error: unknown, context: string): Error {
    if (error instanceof ServiceException) {
      serviceLogger.error('ServiceAdapter', 'handleServiceError', `Service error in ${context}: ${error.code}`, error)
      return new Error(`${error.message} (${error.code})`)
    }
    
    if (error instanceof Error) {
      serviceLogger.error('ServiceAdapter', 'handleServiceError', `Unexpected error in ${context}`, error)
      return error
    }
    
    const unknownError = new Error(`Unknown error in ${context}: ${String(error)}`)
    serviceLogger.error('ServiceAdapter', 'handleServiceError', 'Unknown error type', unknownError)
    return unknownError
  }
}

// Singleton instance
export const serviceAdapter = new ServiceAdapter()