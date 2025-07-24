import { Checkpoint, Message } from '@/types'
import { generateId } from '@/lib/utils'
import { apiClient } from './apiClient'
import { 
  CreateCheckpointRequest,
  CreateBranchCheckpointRequest,
  AddMessagesToCheckpointRequest,
  UpdateCheckpointSummaryRequest,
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
      
      if (!response.success) {
        throw new ServiceException('GET_CHECKPOINTS_FAILED', response.message || 'Failed to get checkpoints')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.getCheckpoints error:', error)
      throw error
    }
  }

  /**
   * Create a new checkpoint
   */
  async createCheckpoint(data: CreateCheckpointRequest): Promise<Checkpoint> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockCreateCheckpoint(data)
      }

      const response = await apiClient.post<Checkpoint>('/checkpoints', data)
      
      if (!response.success) {
        throw new ServiceException('CREATE_CHECKPOINT_FAILED', response.message || 'Failed to create checkpoint')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.createCheckpoint error:', error)
      throw error
    }
  }

  /**
   * Create a branch checkpoint from a parent
   */
  async createBranchCheckpoint(parentId: string, data: CreateBranchCheckpointRequest): Promise<Checkpoint> {
    const requestData = {
      ...data,
      parentId,
      type: 'branch' as const
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockCreateBranchCheckpoint(requestData)
      }

      const response = await apiClient.post<Checkpoint>('/checkpoints/branch', requestData)
      
      if (!response.success) {
        throw new ServiceException('CREATE_BRANCH_FAILED', response.message || 'Failed to create branch checkpoint')
      }

      return response.data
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
   * Update checkpoint summary
   */
  async updateCheckpointSummary(checkpointId: string, summary: Partial<Checkpoint['summary']>): Promise<Checkpoint> {
    const request: UpdateCheckpointSummaryRequest = {
      checkpointId,
      summary
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockUpdateCheckpointSummary(request)
      }

      const response = await apiClient.put<Checkpoint>(`/checkpoints/${checkpointId}/summary`, request)
      
      if (!response.success) {
        throw new ServiceException('UPDATE_SUMMARY_FAILED', response.message || 'Failed to update checkpoint summary')
      }

      return response.data
    } catch (error) {
      console.error('CheckpointService.updateCheckpointSummary error:', error)
      throw error
    }
  }

  /**
   * Delete a checkpoint
   */
  async deleteCheckpoint(checkpointId: string): Promise<void> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockDeleteCheckpoint(checkpointId)
      }

      const response = await apiClient.delete<void>(`/checkpoints/${checkpointId}`)
      
      if (!response.success) {
        throw new ServiceException('DELETE_CHECKPOINT_FAILED', response.message || 'Failed to delete checkpoint')
      }
    } catch (error) {
      console.error('CheckpointService.deleteCheckpoint error:', error)
      throw error
    }
  }

  // ===== MOCK IMPLEMENTATIONS =====

  private async mockGetCheckpoints(): Promise<Checkpoint[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800))

    // Return empty array - actual checkpoints are managed by frontend state
    // In real implementation, this would fetch from backend
    return []
  }

  private async mockCreateCheckpoint(data: CreateCheckpointRequest): Promise<Checkpoint> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 600))

    const checkpoint: Checkpoint = {
      id: generateId(),
      title: data.title,
      type: data.type,
      description: data.description,
      timestamp: new Date(),
      parentId: data.parentId,
      milestoneId: data.milestoneId,
      isActive: false,
      position: { x: 0, y: 0 }, // Will be calculated by layout algorithm
      messages: []
    }

    return checkpoint
  }

  private async mockCreateBranchCheckpoint(data: CreateCheckpointRequest & { parentId: string }): Promise<Checkpoint> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 700))

    const checkpoint: Checkpoint = {
      id: generateId(),
      title: data.title,
      type: 'branch',
      description: data.description,
      timestamp: new Date(),
      parentId: data.parentId,
      milestoneId: data.milestoneId,
      isActive: false,
      position: { x: 0, y: 0 }, // Will be calculated by layout algorithm
      messages: []
    }

    return checkpoint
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

  private async mockUpdateCheckpointSummary(request: UpdateCheckpointSummaryRequest): Promise<Checkpoint> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500))

    // Mock updated checkpoint - in real implementation, this would return the updated checkpoint from backend
    const mockCheckpoint: Checkpoint = {
      id: request.checkpointId,
      title: 'Mock Checkpoint',
      type: 'normal',
      description: 'Mock description',
      timestamp: new Date(),
      isActive: false,
      position: { x: 0, y: 0 },
      messages: [],
      summary: request.summary
    }

    return mockCheckpoint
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