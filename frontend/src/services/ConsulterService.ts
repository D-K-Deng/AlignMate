import { IntentionSuggestion } from '@/types'
import { generateId } from '@/lib/utils'
import { getIntentionsForRound, sampleExpression } from '@/lib/sampleData'
import { apiClient } from './apiClient'
import { 
  GetIntentionSuggestionsRequest, 
  GenerateExpressionRequest,
  GenerateExpressionResponse,
  ServiceException 
} from './types'

export class ConsulterService {
  /**
   * Get AI-generated intention suggestions based on user question
   * This is the first step of the two-step consulter process
   */
  async getIntentionSuggestions(
    question: string,
    context?: string,
    quotedMessage?: string,
    checkpointId?: string
  ): Promise<IntentionSuggestion[]> {
    const request: GetIntentionSuggestionsRequest = {
      question,
      context,
      quotedMessage,
      checkpointId: checkpointId || 'default'
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockGetIntentionSuggestions(request)
      }

      const response = await apiClient.post<IntentionSuggestion[]>('/consulter/intentions', request)
      
      if (!response.success) {
        throw new ServiceException('GET_INTENTIONS_FAILED', response.message || 'Failed to get intention suggestions')
      }

      return response.data
    } catch (error) {
      console.error('ConsulterService.getIntentionSuggestions error:', error)
      throw error
    }
  }

  /**
   * Generate expression based on selected intentions
   * This is the second step of the two-step consulter process
   */
  async generateExpression(
    selectedIntentions: string[],
    originalQuestion: string,
    context?: string,
    quotedMessage?: string,
    checkpointId?: string
  ): Promise<GenerateExpressionResponse> {
    const request: GenerateExpressionRequest = {
      selectedIntentions,
      originalQuestion,
      context,
      quotedMessage,
      checkpointId: checkpointId || 'default'
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockGenerateExpression(request)
      }

      const response = await apiClient.post<GenerateExpressionResponse>('/consulter/generate', request)
      
      if (!response.success) {
        throw new ServiceException('GENERATE_EXPRESSION_FAILED', response.message || 'Failed to generate expression')
      }

      return response.data
    } catch (error) {
      console.error('ConsulterService.generateExpression error:', error)
      throw error
    }
  }

  /**
   * Get consulter conversation history for a checkpoint
   */
  async getConsulterHistory(checkpointId: string): Promise<any[]> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockGetConsulterHistory(checkpointId)
      }

      const response = await apiClient.get<any[]>(`/consulter/history/${checkpointId}`)
      
      if (!response.success) {
        throw new ServiceException('GET_CONSULTER_HISTORY_FAILED', response.message || 'Failed to get consulter history')
      }

      return response.data
    } catch (error) {
      console.error('ConsulterService.getConsulterHistory error:', error)
      throw error
    }
  }

  // ===== MOCK IMPLEMENTATIONS =====

  private async mockGetIntentionSuggestions(request: GetIntentionSuggestionsRequest): Promise<IntentionSuggestion[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 1500))

    // Use existing sample data logic for consistent mock behavior
    // In a real implementation, this would be more sophisticated based on the question content
    const mockRound = Math.floor(Math.random() * 3) + 1 // Random round 1-3
    const baseIntentions = getIntentionsForRound(mockRound)

    // Enhance intentions with context-aware content
    const contextualIntentions = baseIntentions.map(intention => ({
      ...intention,
      content: this.generateContextualIntention(intention.content, request.question, request.context)
    }))

    return contextualIntentions
  }

  private async mockGenerateExpression(request: GenerateExpressionRequest): Promise<GenerateExpressionResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 2000))

    // Generate expression based on selected intentions and original question
    const expression = this.createMockExpression(
      request.selectedIntentions,
      request.originalQuestion,
      request.context,
      request.quotedMessage
    )

    return {
      expression,
      conversationId: generateId()
    }
  }

  private async mockGetConsulterHistory(checkpointId: string): Promise<any[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300))

    // Return empty for mock - history is managed by frontend state
    return []
  }

  private generateContextualIntention(baseContent: string, question: string, context?: string): string {
    // Create more relevant intentions based on the user's question
    const questionKeywords = question.toLowerCase().split(' ')
    
    // Simple keyword-based enhancement
    if (questionKeywords.some(word => ['how', 'what', 'why', 'when', 'where'].includes(word))) {
      return `Clarify the specific ${baseContent.toLowerCase()} aspects of "${question.substring(0, 30)}..."`
    }
    
    if (questionKeywords.some(word => ['problem', 'issue', 'error', 'bug'].includes(word))) {
      return `Troubleshoot ${baseContent.toLowerCase()} related to the problem`
    }
    
    if (questionKeywords.some(word => ['best', 'recommend', 'suggest', 'should'].includes(word))) {
      return `Provide ${baseContent.toLowerCase()} recommendations and best practices`
    }
    
    // Fallback to original content with slight modification
    return `Consider ${baseContent.toLowerCase()} in the context of your question`
  }

  private createMockExpression(
    selectedIntentions: string[],
    originalQuestion: string,
    context?: string,
    quotedMessage?: string
  ): string {
    // Build a comprehensive expression based on all inputs
    let expression = `Based on your question "${originalQuestion}"`
    
    if (quotedMessage) {
      expression += ` and the referenced message "${quotedMessage.substring(0, 50)}..."`
    }
    
    expression += `, I'd like to explore the following aspects:\n\n`
    
    // Add selected intentions
    selectedIntentions.forEach((intention, index) => {
      expression += `${index + 1}. ${intention}\n`
    })
    
    // Add context if provided
    if (context) {
      expression += `\nConsidering the context: ${context}\n`
    }
    
    // Add a concluding question
    expression += `\nCould you help me understand these points in detail, and provide specific guidance on how to proceed?`
    
    return expression
  }
}

// Singleton instance
export const consulterService = new ConsulterService()