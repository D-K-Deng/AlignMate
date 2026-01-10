import { Checkpoint, Message } from '@/types'
import { generateId } from '@/lib/utils'
import { apiClient } from './apiClient'
import { 
  CreateCheckpointFromMessageRequest,
  CreateCheckpointFromMessageResponse,
  CreateInitialCheckpointRequest,
  CreateBranchCheckpointRequest,
  AddMessagesToCheckpointRequest,
  UpdateCheckpointSummaryRequest,
  CheckpointPreferencesRequest,
  CheckpointPreferencesResponse,
  CheckpointClickRequest,
  CheckpointClickResponse,
  ServiceException 
} from './types'

export class CheckpointService {
  /**
   * Get all checkpoints with their messages
   */
  async getCheckpoints(): Promise<Checkpoint[]> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockGetCheckpoints()
      }

      const response = await apiClient.get<Checkpoint[]>('/checkpoints')
      
      // Handle direct array response from backend (not wrapped in ApiResponse)
      if (Array.isArray(response)) {
        // Map _id to id field for frontend compatibility
        return response.map((rawCheckpoint: any) => ({
          ...rawCheckpoint,
          id: rawCheckpoint._id || rawCheckpoint.id,
          _id: undefined // Remove _id field
        }))
      }
      
      // Handle wrapped ApiResponse format
      if (!response.success) {
        throw new ServiceException('GET_CHECKPOINTS_FAILED', response.message || 'Failed to get checkpoints')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.getCheckpoints error:', error)
      throw error
    }
  }

  async getCheckpointPreferences(): Promise<CheckpointPreferencesResponse> {
    try {
      if (apiClient.isMockMode()) {
        return { dimensions: [], hasPreferences: false }
      }

      const response = await apiClient.get<CheckpointPreferencesResponse>('/checkpoints/preferences')
      if (!response.success) {
        throw new ServiceException('GET_CHECKPOINT_PREFERENCES_FAILED', response.message || 'Failed to get checkpoint preferences')
      }
      return response.data
    } catch (error) {
      console.error('CheckpointService.getCheckpointPreferences error:', error)
      throw error
    }
  }

  async setCheckpointPreferences(dimensions: string[]): Promise<CheckpointPreferencesResponse> {
    try {
      if (apiClient.isMockMode()) {
        return { dimensions, hasPreferences: true }
      }

      const request: CheckpointPreferencesRequest = { dimensions }
      const response = await apiClient.post<CheckpointPreferencesResponse>('/checkpoints/preferences', request)
      if (!response.success) {
        throw new ServiceException('SET_CHECKPOINT_PREFERENCES_FAILED', response.message || 'Failed to save checkpoint preferences')
      }
      return response.data
    } catch (error) {
      console.error('CheckpointService.setCheckpointPreferences error:', error)
      throw error
    }
  }

  async logCheckpointClick(checkpointId: string, source: string = 'memotree'): Promise<void> {
    try {
      if (apiClient.isMockMode()) {
        return
      }

      const request: CheckpointClickRequest = { checkpointId, source }
      const response = await apiClient.post<CheckpointClickResponse>('/checkpoints/click', request)
      if (!response.success) {
        throw new ServiceException('LOG_CHECKPOINT_CLICK_FAILED', response.message || 'Failed to log checkpoint click')
      }
    } catch (error) {
      console.error('CheckpointService.logCheckpointClick error:', error)
      throw error
    }
  }

  /**
   * Create a checkpoint for initialization purposes
   */
  async createInitialCheckpoint(data: CreateInitialCheckpointRequest): Promise<Checkpoint> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockCreateInitialCheckpoint(data)
      }

      // Add required fields for backend compatibility
      const backendData = {
        ...data,
        timestamp: new Date().toISOString(),
        position: { x: 0, y: 0 }, // Will be recalculated by layout algorithm
        summary: null,
        isActive: false,
        messages: [],
        description: data.description || "", // Ensure description field is always provided
        // Ensure optional fields are explicitly set
        parentId: data.parentId || null
      }
      
      const response = await apiClient.post<Checkpoint>('/checkpoints', backendData)
      
      // Handle direct Checkpoint response from backend (not wrapped in ApiResponse)
      if (response && typeof response === 'object' && ('_id' in response || 'id' in response)) {
        const rawCheckpoint = response as any
        // Map _id to id if needed
        const checkpoint: Checkpoint = {
          ...rawCheckpoint,
          id: rawCheckpoint._id || rawCheckpoint.id,
          _id: undefined // Remove _id field
        }
        return checkpoint
      }
      
      // Handle wrapped ApiResponse format (fallback)
      if (response && typeof response === 'object' && 'success' in response) {
        const apiResponse = response as any
        if (!apiResponse.success) {
          throw new ServiceException('CREATE_INITIAL_CHECKPOINT_FAILED', apiResponse.message || 'Failed to create initial checkpoint')
        }
        return apiResponse.data
      }
      
      throw new ServiceException('CREATE_INITIAL_CHECKPOINT_FAILED', 'Invalid response format')
    } catch (error) {
      console.error('CheckpointService.createInitialCheckpoint error:', error)
      throw error
    }
  }

  /**
   * Ask AI whether a checkpoint is needed for this message
   */
  async shouldCreateCheckpoint(message: Message, checkpointId: string): Promise<boolean> {
    try {
      if (apiClient.isMockMode()) {
        // In mock mode, randomly decide (30% chance)
        return Math.random() < 0.3
      }

      const messageWithCheckpoint = { ...message, checkpointId }
      const response = await apiClient.post<any>('/checkpoints/generate', messageWithCheckpoint)
      
      if (!response.success) {
        throw new ServiceException('CHECKPOINT_GENERATE_FAILED', response.message || 'Failed to check if checkpoint needed')
      }

      return response.data.needDot === 'yes'
    } catch (error) {
      console.error('CheckpointService.shouldCreateCheckpoint error:', error)
      // Fallback: don't create checkpoint if AI call fails
      return false
    }
  }

  /**
   * Create a checkpoint based on AI analysis of message content
   * AI decides whether a new checkpoint is needed
   */
  async createCheckpointFromMessage(message: string, currentCheckpointId?: string): Promise<CreateCheckpointFromMessageResponse> {
    try {
      if (apiClient.isMockMode()) {
        const request: CreateCheckpointFromMessageRequest = { message, currentCheckpointId }
        return this.mockCreateCheckpointFromMessage(request)
      }

      // Create a message object to send to AI for analysis
      const messageObj: Message = {
        id: generateId(),
        type: 'user',
        content: message,
        timestamp: new Date()
      }

      // Ask AI if we should create a checkpoint
      const shouldCreate = await this.shouldCreateCheckpoint(messageObj, currentCheckpointId || 'unknown')
      
      if (!shouldCreate) {
        return { checkpoint: null }
      }

      // AI says yes, create a checkpoint with AI-generated title
      const checkpoint = await this.createInitialCheckpoint({
        title: `New Checkpoint`, // Temporary title
        type: 'normal',
        parentId: currentCheckpointId
        // No description - let it be empty
      })

      return { checkpoint }
    } catch (error) {
      console.error('CheckpointService.createCheckpointFromMessage error:', error)
      throw error
    }
  }

  /**
   * Create a branch checkpoint from a parent
   */
  async createBranchCheckpoint(parentId: string, data: CreateBranchCheckpointRequest): Promise<Checkpoint> {
    // Map frontend data to backend expected format
    const requestData = {
      title: `Branch Checkpoint`,  // Or could use data.message as title
      description: "", // Empty description as required by backend
      timestamp: new Date().toISOString(),
      parentId,
      position: { x: 0, y: 0 },
      summary: null,
      type: 'branch' as const
    }

    try {
      if (apiClient.isMockMode()) {
        // Mock method expects CreateBranchCheckpointRequest format
        const mockData: CreateBranchCheckpointRequest & { parentId: string; type: 'branch' } = {
          message: data.message,
          parentId: parentId,
          type: 'branch'
        }
        return this.mockCreateBranchCheckpoint(mockData)
      }

      const response = await apiClient.post<Checkpoint>('/checkpoints/branch', requestData)
      
      // Handle direct Checkpoint response from backend (not wrapped in ApiResponse)
      if (response && typeof response === 'object' && ('_id' in response || 'id' in response)) {
        const rawCheckpoint = response as any
        // Map _id to id if needed
        const checkpoint: Checkpoint = {
          ...rawCheckpoint,
          id: rawCheckpoint._id || rawCheckpoint.id,
          _id: undefined // Remove _id field
        }
        return checkpoint
      }
      
      // Handle wrapped ApiResponse format (fallback)
      if (response && typeof response === 'object' && 'success' in response) {
        const apiResponse = response as any
        if (!apiResponse.success) {
          throw new ServiceException('CREATE_BRANCH_FAILED', apiResponse.message || 'Failed to create branch checkpoint')
        }
        return apiResponse.data
      }
      
      throw new ServiceException('CREATE_BRANCH_FAILED', 'Invalid response format')
    } catch (error) {
      console.error('CheckpointService.createBranchCheckpoint error:', error)
      throw error
    }
  }

  /**
   * Add messages to a specific checkpoint
   */
  async addMessagesToCheckpoint(checkpointId: string, messages: Omit<Message, 'id' | 'timestamp'>[]): Promise<Message[]> {
    const request: AddMessagesToCheckpointRequest = {
      checkpointId,
      messages
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockAddMessagesToCheckpoint(request)
      }

      const response = await apiClient.post<Message[]>(`/checkpoints/${checkpointId}/messages`, request)
      
      if (!response.success) {
        throw new ServiceException('ADD_MESSAGES_FAILED', response.message || 'Failed to add messages to checkpoint')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.addMessagesToCheckpoint error:', error)
      throw error
    }
  }

  /**
   * Get messages for a specific checkpoint (direct messages, not aggregated)
   */
  async getCheckpointMessages(checkpointId: string): Promise<Message[]> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockGetCheckpointMessages(checkpointId)
      }

      const response = await apiClient.get<Message[]>(`/checkpoints/${checkpointId}/messages`)
      
      if (!response.success) {
        throw new ServiceException('GET_CHECKPOINT_MESSAGES_FAILED', response.message || 'Failed to get checkpoint messages')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.getCheckpointMessages error:', error)
      throw error
    }
  }

  /**
   * Update parent checkpoint summary and title after creating new checkpoint
   */
  async updateCheckpointSummary(parentId: string): Promise<Checkpoint | null> {
    const request: UpdateCheckpointSummaryRequest = {
      checkpointId:parentId
    }

    try {
      if (apiClient.isMockMode()) {
        await this.mockUpdateCheckpointSummary(request)
        return null
      }

      const response = await apiClient.post<Checkpoint | null>(`/checkpoints/summary`, request)
      if (!response.success) {
        throw new ServiceException('UPDATE_CHECKPOINT_SUMMARY_FAILED', response.message || 'Failed to update checkpoint summary')
      }

      const rawCheckpoint = response.data as any
      if (!rawCheckpoint) return null
      return {
        ...rawCheckpoint,
        id: rawCheckpoint._id || rawCheckpoint.id,
        _id: undefined
      }
      
    } catch (error) {
      console.error('CheckpointService.updateCheckpointSummary error:', error)
      // Don't throw - this is non-critical
      return null
    }
  }



  // ===== MOCK IMPLEMENTATIONS =====

  private async mockGetCheckpoints(): Promise<Checkpoint[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800))

    // Use existing sample data
    const { sampleCheckpoints } = await import('@/lib/sampleData')
    return Object.values(sampleCheckpoints)
  }

  private async mockCreateInitialCheckpoint(data: CreateInitialCheckpointRequest): Promise<Checkpoint> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 600))

    const checkpoint: Checkpoint = {
      id: generateId(),
      title: data.title,
      type: data.type,
      description: data.description || "",
      timestamp: new Date(),
      parentId: data.parentId,
      isActive: false,
      position: { x: 0, y: 0 }, // Will be calculated by layout algorithm
      messages: []
    }

    return checkpoint
  }

  private async mockCreateBranchCheckpoint(data: CreateBranchCheckpointRequest & { parentId: string; type: 'branch' }): Promise<Checkpoint> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 700))

    // Mock AI generation of title/description based on message
    const checkpoint: Checkpoint = {
      id: generateId(),
      title: `Branch Checkpoint`, // Mock AI-generated title
      type: 'branch',
      description: `Branch created based on message: "${data.message}"`, // Mock AI-generated description
      timestamp: new Date(),
      parentId: data.parentId,
      isActive: false,
      position: { x: 0, y: 0 }, // Will be calculated by layout algorithm
      messages: []
    }

    return checkpoint
  }

  private async mockCreateCheckpointFromMessage(request: CreateCheckpointFromMessageRequest): Promise<CreateCheckpointFromMessageResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800 + Math.random() * 500))

    // Mock AI decision: randomly decide whether to create a checkpoint (simulate AI logic)
    const shouldCreateCheckpoint = Math.random() < 0.3 // 30% chance to create new checkpoint

    if (!shouldCreateCheckpoint) {
      return { checkpoint: null }
    }

    // Create a mock checkpoint based on message content
    const checkpoint: Checkpoint = {
      id: generateId(),
      title: `New Milestone`, // Would be generated by AI
      type: 'normal',
      description: `Checkpoint created based on message: "${request.message.substring(0, 50)}..."`,
      timestamp: new Date(),
      parentId: request.currentCheckpointId,
      isActive: false,
      position: { x: 0, y: 0 },
      messages: []
    }

    return { checkpoint }
  }

  private async mockAddMessagesToCheckpoint(request: AddMessagesToCheckpointRequest): Promise<Message[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 400))

    // Add IDs and timestamps to messages
    const messagesWithIds: Message[] = request.messages.map(msg => ({
      ...msg,
      id: generateId(),
      timestamp: new Date()
    }))

    return messagesWithIds
  }

  private async mockGetCheckpointMessages(checkpointId: string): Promise<Message[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300))

    // Return empty array - messages are managed by frontend state
    return []
  }

  private async mockUpdateCheckpointSummary(request: UpdateCheckpointSummaryRequest): Promise<void> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500))

    // Mock: just log the parentId that would be updated
    console.log(`Mock: Updating summary for parent checkpoint ${request.checkpointId}`)
  }

  private async mockDeleteCheckpoint(checkpointId: string): Promise<void> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 400))

    // Mock deletion - in real implementation, this would delete from backend
    console.log(`Mock: Deleted checkpoint ${checkpointId}`)
  }
}

// Singleton instance
export const checkpointService = new CheckpointService()
