import { IntentionSuggestion } from '@/types'
import { generateId } from '@/lib/utils'
// import { sampleExpression } from '@/lib/sampleData' // Not needed for current implementation
import { apiClient } from './apiClient'
import { 
  GetIntentionSuggestionsRequest, 
  GenerateExpressionRequest,
  GenerateExpressionResponse,
  AcceptExpressionRequest,
  AcceptExpressionResponse,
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
      console.log('ConsulterService.getIntentionSuggestions called with:', request)
      console.log('ConsulterService.getIntentionSuggestions - Mock mode?', apiClient.isMockMode())
      
      if (apiClient.isMockMode()) {
        console.log('ConsulterService.getIntentionSuggestions - Using mock implementation')
        return this.mockGetIntentionSuggestions(request)
      }

      console.log('ConsulterService.getIntentionSuggestions - Making API call to /consulter/intentions')
      const response = await apiClient.post<IntentionSuggestion[]>('/consulter/intentions', request)
      console.log('ConsulterService.getIntentionSuggestions - API response:', response)
      
      if (!response.success) {
        throw new ServiceException('GET_INTENTIONS_FAILED', response.message || 'Failed to get intention suggestions')
      }

      // Backend returns: {success: true, data: {allIntentions: [...]}}
      let intentionsData: IntentionSuggestion[] = []
      
      if (response.data && typeof response.data === 'object' && (response.data as any).allIntentions) {
        // Extract from the correct backend format and map fields
        const backendIntentions = (response.data as any).allIntentions
        
        // Handle case where intentions might be a single object with description containing JSON
        if (Array.isArray(backendIntentions)) {
          intentionsData = backendIntentions.map((intention: any, index: number) => {
            let content = intention.description || intention.content || ''
            
            // Check if content contains JSON format and try to parse it
            if (content.includes('```json') || content.startsWith('[')) {
              try {
                // Clean up markdown code blocks
                let cleanContent = content.replace(/```json\s*/g, '').replace(/```/g, '').trim()
                const parsed = JSON.parse(cleanContent)
                
                if (Array.isArray(parsed)) {
                  // If we got an array of intentions, return the first one's description for this item
                  // and we'll handle the full array separately
                  content = parsed[index]?.description || parsed[0]?.description || content
                } else if (parsed.description) {
                  content = parsed.description
                }
              } catch (e) {
                console.warn('Failed to parse JSON content:', content)
                // Keep original content if parsing fails
              }
            }
            
            return {
              id: generateId(),
              content: content,
              selected: false,
              round: 1
            }
          })
          
          // Special handling: if we have a single intention containing JSON array, extract all intentions
          if (backendIntentions.length === 1 && backendIntentions[0].description) {
            const desc = backendIntentions[0].description
            if (desc.includes('```json') || desc.startsWith('[')) {
              try {
                let cleanContent = desc.replace(/```json\s*/g, '').replace(/```/g, '').trim()
                const parsed = JSON.parse(cleanContent)
                
                if (Array.isArray(parsed)) {
                  intentionsData = parsed.map((item: any, index: number) => ({
                    id: generateId(),
                    content: item.description || item.content || '',
                    selected: false,
                    round: 1
                  }))
                }
              } catch (e) {
                console.warn('Failed to parse JSON array from single intention:', desc)
              }
            }
          }
        }
      } else if (Array.isArray(response.data)) {
        // Fallback: direct array format
        intentionsData = response.data.map((intention: any, index: number) => ({
          id: generateId(),
          content: intention.description || intention.content || '',
          selected: false,
          round: 1
        }))
      } else {
        console.warn('ConsulterService.getIntentionSuggestions - Unexpected response format:', response.data)
        intentionsData = []
      }
      
      console.log('ConsulterService.getIntentionSuggestions - returning intentions:', intentionsData)
      return intentionsData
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

      // Backend returns: {success: true, data: {expression: {expression: "...", conversationId: "..."}}}
      if (response.data && typeof response.data === 'object' && (response.data as any).expression) {
        return (response.data as any).expression
      } else if (response.data && (response.data as any).expression && (response.data as any).conversationId) {
        // Direct format
        return response.data as GenerateExpressionResponse
      } else {
        throw new ServiceException('GENERATE_EXPRESSION_FAILED', 'Invalid response format from backend')
      }
    } catch (error) {
      console.error('ConsulterService.generateExpression error:', error)
      throw error
    }
  }

  /**
   * Mark a generated expression as accepted by the user
   */
  async acceptExpression(request: AcceptExpressionRequest): Promise<AcceptExpressionResponse> {
    try {
      if (apiClient.isMockMode()) {
        return { matched: 1, modified: 1 }
      }

      const response = await apiClient.post<AcceptExpressionResponse>('/consulter/accept', request)
      if (!response.success) {
        throw new ServiceException('ACCEPT_EXPRESSION_FAILED', response.message || 'Failed to accept expression')
      }

      return response.data
    } catch (error) {
      console.error('ConsulterService.acceptExpression error:', error)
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
    console.log('ConsulterService.mockGetIntentionSuggestions - Starting mock implementation with request:', request)
    
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 1500))

    // Generate mock intentions based on sample data
    const baseIntentions: IntentionSuggestion[] = [
      { id: 'intent1', content: 'Set up unit testing framework', selected: false, round: 1 },
      { id: 'intent2', content: 'Implement integration tests', selected: false, round: 1 },
      { id: 'intent3', content: 'Design performance benchmarks', selected: false, round: 1 },
      { id: 'intent4', content: 'Create documentation standards', selected: false, round: 1 }
    ]

    console.log('ConsulterService.mockGetIntentionSuggestions - Base intentions from sample data:', baseIntentions)

    // Enhance intentions with context-aware content
    const contextualIntentions = baseIntentions.map(intention => ({
      ...intention,
      content: this.generateContextualIntention(intention.content, request.question, request.context)
    }))

    console.log('ConsulterService.mockGetIntentionSuggestions - Returning contextual intentions:', contextualIntentions)
    return contextualIntentions
  }

  private async mockGenerateExpression(request: GenerateExpressionRequest): Promise<GenerateExpressionResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 2000))

    // Generate mock expression based on user input and selected intentions
    const intentionsText = request.selectedIntentions.join(', ')
    const expression = `Based on your question "${request.originalQuestion}" and selected intentions (${intentionsText}), here's my refined understanding: [AI-generated response would go here]`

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
