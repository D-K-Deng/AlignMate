import { Milestone } from '@/types'
import { apiClient } from './apiClient'
import { 
  GetMilestonesRequest,
  GenerateMilestonesRequest,
  GenerateMilestonesResponse,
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
      const milestones: Milestone[] = rawMilestones.map((rawMilestone: any) => ({
        ...rawMilestone,
        id: rawMilestone._id || rawMilestone.id,
        timestamp: new Date(rawMilestone.timestamp),
        lineId: rawMilestone.lineId, // Handle the new lineId field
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
      const completeMilestones = rawMilestones.map((rawMilestone: any) => ({
        _id: rawMilestone._id,
        title: rawMilestone.title,
        description: rawMilestone.description,
        status: rawMilestone.status,
        checkpoints: rawMilestone.checkpoints || [],
        timestamp: rawMilestone.timestamp,
        lineId: rawMilestone.lineId,
        type: rawMilestone.type
      }))

      return { 
        id: responseData.id, // lineId from backend
        milestones: completeMilestones,
        currentInProgress: responseData.currentInProgress
      }
    } catch (error) {
      console.error('MilestoneService.generateMilestones error:', error)
      throw error
    }
  }

  // ===== MOCK IMPLEMENTATIONS =====

  private async mockGetMilestones(_request: { lineId?: string }): Promise<Milestone[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 600))

    // Use existing sample data
    const { sampleMilestones } = await import('@/lib/sampleData')
    return Object.values(sampleMilestones)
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
    const milestones = Object.values(sampleMilestones).map(milestone => ({
      _id: milestone.id,
      title: milestone.title,
      description: milestone.description,
      status: milestone.status,
      checkpoints: milestone.checkpoints,
      timestamp: milestone.timestamp.toISOString()
    }))

    return { milestones }
  }
}

// Singleton instance
export const milestoneService = new MilestoneService()
