import { Message } from '@/types'
import { generateId } from '@/lib/utils'
import { apiClient, getAuthContext } from './apiClient'
import { 
  SendMessageRequest, 
  SendMessageResponse, 
  ChatHistoryRequest,
  ServiceException 
} from './types'

export class ChatService {
  /**
   * Send a message and get AI response
   */
  async sendMessage(checkpointId: string, lineId: string, content: string): Promise<SendMessageResponse> {
    const request: SendMessageRequest = {
      checkpointId,
      lineId,
      content,
      timestamp: new Date()
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockSendMessage(request)
      }

      const response = await apiClient.post<any>('/chat/send', request)
      
      if (!response.success) {
        throw new ServiceException('SEND_MESSAGE_FAILED', response.message || 'Failed to send message')
      }

      // Backend returns wrapped format: {success: true, data: {userMessage, aiResponse}}
      // Map _id to id for frontend compatibility
      const { userMessage, aiResponse } = response.data
      
      const userTimestamp = new Date(userMessage.timestamp)
      const aiTimestamp = new Date(aiResponse.timestamp)
      
      // Ensure AI response timestamp is after user message
      const correctedAiTimestamp = aiTimestamp.getTime() > userTimestamp.getTime() 
        ? aiTimestamp 
        : new Date(userTimestamp.getTime() + 2000)
      
      return {
        userMessage: {
          ...userMessage,
          id: userMessage._id,
          timestamp: userTimestamp
        },
        aiResponse: {
          ...aiResponse,
          id: aiResponse._id,
          timestamp: correctedAiTimestamp
        }
      } as SendMessageResponse
    } catch (error) {
      console.error('ChatService.sendMessage error:', error)
      throw error
    }
  }

  /**
   * Get chat history for a checkpoint
   */
  async getChatHistory(checkpointId: string, limit?: number, offset?: number): Promise<Message[]> {
    const request: ChatHistoryRequest = {
      checkpointId,
      limit,
      offset
    }

    try {
      if (apiClient.isMockMode()) {
        return this.mockGetChatHistory(request)
      }

      const response = await apiClient.get<Message[]>('/chat/history', request)
      
      if (!response.success) {
        throw new ServiceException('GET_HISTORY_FAILED', response.message || 'Failed to get chat history')
      }

      return response.data
    } catch (error) {
      console.error('ChatService.getChatHistory error:', error)
      throw error
    }
  }

  /**
   * Send message with streaming response (for real-time AI responses)
   */
  async sendMessageStream(
    checkpointId: string,
    lineId: string,
    content: string,
    onChunk: (chunk: string) => void,
    onComplete?: (fullResponse: string) => void
  ): Promise<Message> {
    try {
      if (apiClient.isMockMode()) {
        return this.mockSendMessageStream(checkpointId, content, onChunk, onComplete)
      }

      // 实现真正的 SSE 流式传输
      const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000/api'
      const url = `${baseUrl}/chat/send`

      const request: SendMessageRequest = {
        checkpointId,
        lineId,
        content,
        timestamp: new Date()
      }

      const auth = getAuthContext()
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      }
      if (auth.username) {
        headers['X-Align-User'] = auth.username
        if (auth.pin) {
          headers['X-Align-Pin'] = auth.pin
        }
      }

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(request)
      })

      if (!response.ok) {
        throw new ServiceException('STREAM_FAILED', `HTTP ${response.status}: ${response.statusText}`)
      }

      if (!response.body) {
        throw new ServiceException('STREAM_FAILED', 'No response body')
      }

      // 使用 ReadableStream API 处理 SSE
      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let accumulatedContent = ''
      let buffer = ''

      try {
        while (true) {
          const { done, value } = await reader.read()

          if (done) break

          // 解码数据块
          buffer += decoder.decode(value, { stream: true })

          // 按行分割（SSE 格式）
          const lines = buffer.split('\n')
          // 保留最后一个不完整的行
          buffer = lines.pop() || ''

          for (const line of lines) {
            const trimmedLine = line.trim()
            if (!trimmedLine) continue

            // 解析 SSE 事件
            if (trimmedLine.startsWith('event:')) {
              const eventType = trimmedLine.substring(6).trim()
              continue  // 事件类型行，继续读取下一行的 data
            }

            if (trimmedLine.startsWith('data:')) {
              const dataStr = trimmedLine.substring(5).trim()

              try {
                const data = JSON.parse(dataStr)

                // 处理 delta 事件（文本片段）
                if (typeof data === 'string') {
                  // 直接的字符串片段
                  accumulatedContent += data
                  onChunk(data)
                } else if (data.message) {
                  // 错误消息
                  throw new ServiceException('STREAM_ERROR', data.message)
                }
              } catch (parseError) {
                // 如果不是 JSON，可能是纯文本片段
                if (dataStr !== '{}' && dataStr !== '') {
                  console.warn('Failed to parse SSE data:', dataStr)
                }
              }
            }
          }
        }
      } finally {
        reader.releaseLock()
      }

      // 调用完成回调
      onComplete?.(accumulatedContent)

      // 返回完整的 AI 消息
      return {
        id: generateId(),
        type: 'ai',
        content: accumulatedContent,
        timestamp: new Date()
      }
    } catch (error) {
      console.error('ChatService.sendMessageStream error:', error)
      throw error
    }
  }

  // ===== MOCK IMPLEMENTATIONS =====

  private async mockSendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000))

    const userMessage: Message = {
      id: generateId(),
      type: 'user',
      content: request.content,
      timestamp: request.timestamp || new Date()
    }

    // Generate mock AI response with proper timestamp
    const userTimestamp = new Date(userMessage.timestamp).getTime()
    const aiResponse: Message = {
      id: generateId(),
      type: 'ai',
      content: this.generateMockAIResponse(request.content),
      timestamp: new Date(userTimestamp + 2000) // 2 seconds after user message for clear ordering
    }

    return {
      userMessage,
      aiResponse
    }
  }

  private async mockGetChatHistory(request: ChatHistoryRequest): Promise<Message[]> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500))

    // Return empty array for mock - actual history is managed by frontend state
    // In real implementation, this would fetch from backend
    return []
  }

  private async mockSendMessageStream(
    checkpointId: string,
    content: string,
    onChunk: (chunk: string) => void,
    onComplete?: (fullResponse: string) => void
  ): Promise<Message> {
    const fullResponse = this.generateMockAIResponse(content)
    const words = fullResponse.split(' ')

    // Simulate streaming response
    let accumulatedResponse = ''
    for (let i = 0; i < words.length; i++) {
      const word = i === 0 ? words[i] : ' ' + words[i]
      accumulatedResponse += word
      onChunk(word)
      
      // Random delay between words to simulate real streaming
      await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 200))
    }

    onComplete?.(fullResponse)

    return {
      id: generateId(),
      type: 'ai',
      content: fullResponse,
      timestamp: new Date()
    }
  }

  private generateMockAIResponse(userContent: string): string {
    // Simple mock responses based on content
    const responses = [
      `Based on your question about "${userContent}", I can help you with that. Here's my analysis...`,
      `That's an interesting point about "${userContent}". Let me break this down for you.`,
      `I understand you're asking about "${userContent}". Here are some key considerations:`,
      `Thank you for your question regarding "${userContent}". Here's what I think:`,
    ]

    const randomResponse = responses[Math.floor(Math.random() * responses.length)]
    
    // Add some additional mock content
    const additionalContent = [
      "\n\n1. First, we should consider the context and background information.",
      "\n2. Next, let's look at the available options and their implications.",
      "\n3. Finally, I recommend taking a structured approach to address this.",
      "\n\nWould you like me to elaborate on any of these points?"
    ].join('')

    return randomResponse + additionalContent
  }
}

// Singleton instance
export const chatService = new ChatService()
