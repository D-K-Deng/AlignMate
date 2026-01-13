import { Milestone } from '@/types'
import { apiClient } from './apiClient'
import { 
  GetMilestonesRequest,
  GenerateMilestonesRequest,
  GenerateMilestonesResponse,
  BulkEditMilestonesRequest,
  BulkEditMilestonesResponse,
  AiSuggestedApplyRequest,
  AiSuggestedApplyResponse,
  AiSuggestedCancelRequest,
  AiSuggestedCancelResponse,
  AiSuggestedUpdateCheckpointRequest,
  AiSuggestedUpdateCheckpointResponse,
  RebindMilestoneCheckpointRequest,
  RebindMilestoneCheckpointResponse,
  ServiceException 
} from './types'

export class MilestoneService {
  /**
   * Get milestones by line ID
   * Backend API: GET /milestones?id=lineId (optional parameter)
   */
  async getMilestones(lineId?: string): Promise<Milestone[]> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockGetMilestones({ lineId })
      }

      // Backend expects id=lineId parameter, not checkpointId
      const params = lineId ? { id: lineId } : undefined
      const response = await apiClient.get<any>('/milestones', params)
      
      if (!response.success) {
        throw new ServiceException('GET_MILESTONES_FAILED', response.message || 'Failed to get milestones')
      }

      // Backend returns {success: true, data: {milestones: Milestone[]}}
      const rawMilestones = response.data.milestones || []
      
      // Map _id to id and convert timestamp, handle lineId
      const milestones: Milestone[] = rawMilestones.map((rawMilestone: any, index: number) => ({
        ...rawMilestone,
        id: rawMilestone._id || rawMilestone.id,
        timestamp: new Date(rawMilestone.timestamp),
        lineId: rawMilestone.lineId, // Handle the new lineId field
        orderIndex: typeof rawMilestone.orderIndex === 'number' ? rawMilestone.orderIndex : index,
        _id: undefined // Remove _id field
      }))
      
      return milestones
    } catch (error) {
      console.error('MilestoneService.getMilestones error:', error)
      throw error
    }
  }


  /**
   * Get milestone details by ID
   */
  async getMilestone(milestoneId: string): Promise<Milestone> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockGetMilestone(milestoneId)
      }

      const response = await apiClient.get<any>(`/milestones/${milestoneId}`)
      
      if (!response.success) {
        throw new ServiceException('GET_MILESTONE_FAILED', response.message || 'Failed to get milestone')
      }

      const rawMilestone = response.data
      
      // Map _id to id and convert timestamp
      const milestone: Milestone = {
        ...rawMilestone,
        id: rawMilestone._id || rawMilestone.id,
        timestamp: new Date(rawMilestone.timestamp),
        _id: undefined
      }

      return milestone
    } catch (error) {
      console.error('MilestoneService.getMilestone error:', error)
      throw error
    }
  }

  /**
   * Generate new milestones based on message content
   * Supports lineId, branch, and checkpointId parameters to match backend API
   */
  async generateMilestones(
    messageContent: string, 
    lineId?: string, 
    isBranch: boolean = false,
    checkpointId?: string,
    rootCheckpointId?: string
  ): Promise<GenerateMilestonesResponse> {
    const request = {
      msg: messageContent,
      id: lineId,        // Maps to backend's id parameter
      branch: isBranch,  // Maps to backend's branch parameter
      checkpointId: checkpointId, // Maps to backend's checkpointId parameter for auto-association
      rootCheckpointId
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockGenerateMilestones({ msg: messageContent })
      }

      const response = await apiClient.post<any>('/milestones/generate', request)
      
      if (!response.success) {
        throw new ServiceException('GENERATE_MILESTONES_FAILED', response.message || 'Failed to generate milestones')
      }

      // Backend returns {success: true, data: {id: lineId, milestones: FullMilestone[], currentInProgress: ...}}
      // Frontend preserves complete milestone data and lineId
      const responseData = response.data || {}
      const rawMilestones = responseData.milestones || []
      const completeMilestones = rawMilestones.map((rawMilestone: any, index: number) => ({
        _id: rawMilestone._id,
        title: rawMilestone.title,
        description: rawMilestone.description,
        status: rawMilestone.status,
        checkpoints: rawMilestone.checkpoints || [],
        timestamp: rawMilestone.timestamp,
        lineId: rawMilestone.lineId,
        type: rawMilestone.type,
        orderIndex: typeof rawMilestone.orderIndex === 'number' ? rawMilestone.orderIndex : index
      }))

      return { 
        id: responseData.id, // lineId from backend
        milestones: completeMilestones,
        currentInProgress: responseData.currentInProgress,
        draftId: responseData.draftId,
        draftState: responseData.draftState,
        action: responseData.action
      }
    } catch (error) {
      console.error('MilestoneService.generateMilestones error:', error)
      throw error
    }
  }

  /**
   * Bulk edit milestones for a specific line (reorder, edit, insert, delete)
   */
  async bulkEditMilestones(
    request: BulkEditMilestonesRequest
  ): Promise<BulkEditMilestonesResponse> {
    try {
      if (apiClient.isMockMode()) {
        // Mock: return current milestones for the line without changes
        const mock = await this.mockGetMilestones({ lineId: request.lineId })
        const items = mock.map(milestone => ({
          _id: milestone.id,
          title: milestone.title,
          description: milestone.description,
          status: milestone.status,
          checkpoints: milestone.checkpoints,
          timestamp: milestone.timestamp.toISOString(),
          type: milestone.type,
          lineId: milestone.lineId
        }))
        return { id: request.lineId, milestones: items }
      }

      const response = await apiClient.put<any>('/milestones/bulk-edit', request)

      if (!response.success) {
        throw new ServiceException('BULK_EDIT_MILESTONES_FAILED', response.message || 'Failed to edit milestones')
      }

      const payload = response.data || {}
      const rawMilestones = payload.milestones || []

      return {
        id: payload.id,
        milestones: rawMilestones.map((rawMilestone: any, index: number) => ({
          _id: rawMilestone._id,
          title: rawMilestone.title,
          description: rawMilestone.description,
          status: rawMilestone.status,
          checkpoints: rawMilestone.checkpoints || [],
          timestamp: rawMilestone.timestamp,
          type: rawMilestone.type,
          lineId: rawMilestone.lineId,
          orderIndex: typeof rawMilestone.orderIndex === 'number' ? rawMilestone.orderIndex : index
        }))
      }
    } catch (error) {
      console.error('MilestoneService.bulkEditMilestones error:', error)
      throw error
    }
  }

  /**
   * Apply AI-suggested milestone draft
   */
  async applyAiSuggested(
    request: AiSuggestedApplyRequest
  ): Promise<AiSuggestedApplyResponse> {
    try {
      const response = await apiClient.post<any>('/milestones/ai-suggested/apply', request)

      if (!response.success) {
        throw new ServiceException('APPLY_AI_SUGGESTED_FAILED', response.message || 'Failed to apply AI suggested milestones')
      }

      const responseData = response.data || {}
      const rawMilestones = responseData.milestones || []
      const completeMilestones = rawMilestones.map((rawMilestone: any, index: number) => ({
        _id: rawMilestone._id,
        title: rawMilestone.title,
        description: rawMilestone.description,
        status: rawMilestone.status,
        checkpoints: rawMilestone.checkpoints || [],
        timestamp: rawMilestone.timestamp,
        lineId: rawMilestone.lineId,
        type: rawMilestone.type,
        orderIndex: typeof rawMilestone.orderIndex === 'number' ? rawMilestone.orderIndex : index
      }))

      return {
        id: responseData.id,
        milestones: completeMilestones,
        draftId: responseData.draftId,
        draftState: responseData.draftState
      }
    } catch (error) {
      console.error('MilestoneService.applyAiSuggested error:', error)
      throw error
    }
  }

  /**
   * Cancel AI-suggested milestone draft
   */
  async cancelAiSuggested(
    request: AiSuggestedCancelRequest
  ): Promise<AiSuggestedCancelResponse> {
    try {
      const response = await apiClient.post<any>('/milestones/ai-suggested/cancel', request)

      if (!response.success) {
        throw new ServiceException('CANCEL_AI_SUGGESTED_FAILED', response.message || 'Failed to cancel AI suggested milestones')
      }

      return response.data
    } catch (error) {
      console.error('MilestoneService.cancelAiSuggested error:', error)
      throw error
    }
  }

  /**
   * Update checkpointId on an AI-suggested milestone draft
   */
  async updateAiSuggestedCheckpoint(
    request: AiSuggestedUpdateCheckpointRequest
  ): Promise<AiSuggestedUpdateCheckpointResponse> {
    try {
      const response = await apiClient.post<any>('/milestones/ai-suggested/update-checkpoint', request)

      if (!response.success) {
        throw new ServiceException('UPDATE_AI_SUGGESTED_CHECKPOINT_FAILED', response.message || 'Failed to update AI suggested checkpoint')
      }

      return response.data
    } catch (error) {
      console.error('MilestoneService.updateAiSuggestedCheckpoint error:', error)
      throw error
    }
  }

  /**
   * Rebind in-progress milestone to a new checkpoint
   */
  async rebindMilestoneCheckpoint(
    request: RebindMilestoneCheckpointRequest
  ): Promise<RebindMilestoneCheckpointResponse> {
    try {
      const response = await apiClient.post<any>('/milestones/rebind-checkpoint', request)
      if (!response.success) {
        throw new ServiceException('REBIND_MILESTONE_FAILED', response.message || 'Failed to rebind milestone checkpoint')
      }
      return response.data as RebindMilestoneCheckpointResponse
    } catch (error) {
      console.error('MilestoneService.rebindMilestoneCheckpoint error:', error)
      throw error
    }
  }

  // ===== MOCK IMPLEMENTATIONS =====

  private async mockGetMilestones(_request: { lineId?: string }): Promise<Milestone[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 600))

    // Use existing sample data
    const { sampleMilestones } = await import('@/lib/sampleData')
    return Object.values(sampleMilestones).map((milestone, index) => ({
      ...milestone,
      orderIndex: index
    }))
  }


  private async mockGetMilestone(milestoneId: string): Promise<Milestone> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 400))

    // Mock milestone - in real implementation, this would fetch from backend
    const mockMilestone: Milestone = {
      id: milestoneId,
      title: 'Mock Milestone',
      description: 'This is a mock milestone generated by the service layer',
      status: 'pending',
      checkpoints: [],
      timestamp: new Date()
    }

    return mockMilestone
  }

  private async mockGenerateMilestones(request: { msg: string }): Promise<GenerateMilestonesResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 1000))

    // Use existing sample data - simulate backend returning generated milestones
    const { sampleMilestones } = await import('@/lib/sampleData')
    const milestones = Object.values(sampleMilestones).map((milestone, index) => ({
      _id: milestone.id,
      title: milestone.title,
      description: milestone.description,
      status: milestone.status,
      checkpoints: milestone.checkpoints,
      timestamp: milestone.timestamp.toISOString(),
      orderIndex: index
    }))

    return { milestones }
  }
}

// Singleton instance
export const milestoneService = new MilestoneService()
