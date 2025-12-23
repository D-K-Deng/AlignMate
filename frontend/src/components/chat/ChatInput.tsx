'use client'

import { useRef, useEffect, useState } from 'react'
import { useAppStore } from '@/stores/appStore'
import { generateId } from '@/lib/utils'
import { Message } from '@/types'

export function ChatInput() {
  const { 
    currentCheckpointId, 
    addMessage, 
    sendMessage,
    chatInput, 
    setChatInput, 
    checkpoints,
    createBranchCheckpoint,
    setConsulterQuote,
    isSendingMessage,
    setSendingMessage
  } = useAppStore()

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [isComposing, setIsComposing] = useState(false)
  
  // Helper function to add message to a specific checkpoint
  const addMessageToCheckpoint = (checkpointId: string, messageData: any) => {
    const message = {
      ...messageData,
      id: messageData.id || generateId(),
      timestamp: messageData.timestamp || new Date()
    }
    
    // Get current state and update
    const state = useAppStore.getState()
    const targetCheckpoint = state.checkpoints[checkpointId]
    
    if (targetCheckpoint) {
      // Use the store's setState directly
      useAppStore.setState((currentState) => ({
        checkpoints: {
          ...currentState.checkpoints,
          [checkpointId]: {
            ...currentState.checkpoints[checkpointId],
            messages: [...(currentState.checkpoints[checkpointId]?.messages || []), message]
          }
        }
      }))
    } else {
      console.error('Target checkpoint not found:', checkpointId)
    }
  }

  // Auto-resize textarea based on content
  useEffect(() => {
    const textarea = textareaRef.current
    if (textarea) {
      // Reset height to auto first to get accurate scrollHeight
      textarea.style.height = 'auto'
      // Set height based on content, with min height of 40px and max height limit
      const newHeight = Math.min(Math.max(textarea.scrollHeight, 40), 120)
      textarea.style.height = newHeight + 'px'
    }
  }, [chatInput])

  const handleSend = async () => {
    if (!chatInput.trim() || isSendingMessage) return

    const messageContent = chatInput.trim()
    
    // Clear input immediately for better UX
    setChatInput('')
    setConsulterQuote(null, null)
    
    if (!currentCheckpointId) {
      // First message - no checkpoint exists yet
      await sendMessage(messageContent)
    } else {
      // We have a current checkpoint
      const targetCheckpointId = currentCheckpointId
      
      // Check if we're in backtrack state (has next checkpoint)
      const isInBacktrackState = Object.values(checkpoints).some(cp => cp.parentId === targetCheckpointId)
      
      if (isInBacktrackState) {
        // Immediately show user message and typing indicator for better UX
        const userMessage: Message = {
          id: generateId(),
          type: 'user',
          content: messageContent.trim(),
          timestamp: new Date()
        }

        // Immediately create AI placeholder for instant typing indicator
        const aiMessageId = generateId()
        const aiPlaceholder: Message = {
          id: aiMessageId,
          type: 'ai',
          content: '',
          timestamp: new Date(Date.now() + 1), // +1ms to ensure it comes after user message
          isStreaming: true
        }

        // Add both messages to immediate messages for instant display
        useAppStore.setState((state) => ({
          immediateMessages: [...state.immediateMessages, userMessage, aiPlaceholder],
          chatInput: '', // Clear input immediately
          streamingMessageId: aiMessageId // Track streaming message
        }))

        // Set sending state for typing indicator
        setSendingMessage(true)
        
        // Create new branch checkpoint and get its real backend ID
        const newCheckpointId = await createBranchCheckpoint(targetCheckpointId, {
          title: `Branch from ${checkpoints[targetCheckpointId]?.title || 'Checkpoint'}`,
          type: 'branch',
          description: messageContent.trim()
        })
        
        console.log('Branch checkpoint created with ID:', newCheckpointId)
        
        // Send message to the new branch checkpoint with AI response
        if (newCheckpointId) {
          try {

            // Use service layer to send message and get AI response for branch checkpoint
            const { serviceAdapter } = await import('@/services')

            // Add user message and AI placeholder to branch checkpoint (reuse the ones we created earlier)
            addMessageToCheckpoint(newCheckpointId, userMessage)
            addMessageToCheckpoint(newCheckpointId, aiPlaceholder)

            // Clear immediate messages now that they're in checkpoint
            useAppStore.setState((state) => ({ immediateMessages: [] }))

            const stateAfterBranch = useAppStore.getState()
            const senderLineId = stateAfterBranch.checkpoints[newCheckpointId]?.lineId
              || checkpoints[targetCheckpointId]?.lineId
              || '1'
            const result = await serviceAdapter.sendChatMessage(
              newCheckpointId,
              senderLineId, // Prefer branch lineId; fallback to parent lineId
              messageContent.trim(),
              () => {}, // Skip user message callback since we already added it above
              (aiResponse) => {
                // 流式传输完成，更新最终消息状态
                useAppStore.setState((state) => {
                  const checkpoint = state.checkpoints[newCheckpointId]
                  if (!checkpoint) return state

                  return {
                    ...state,
                    checkpoints: {
                      ...state.checkpoints,
                      [newCheckpointId]: {
                        ...checkpoint,
                        messages: checkpoint.messages.map(msg =>
                          msg.id === aiMessageId
                            ? { ...msg, content: aiResponse.content, isStreaming: false }
                            : msg
                        )
                      }
                    },
                    streamingMessageId: null
                  }
                })

                // Clear sending state when AI response arrives
                setSendingMessage(false)
                console.log('Branch AI response added successfully')
              },
              (chunk) => {
                // 流式更新回调：逐步累积内容
                useAppStore.setState((state) => {
                  const checkpoint = state.checkpoints[newCheckpointId]
                  if (!checkpoint) return state

                  const currentMessage = checkpoint.messages.find(m => m.id === aiMessageId)
                  const currentContent = currentMessage?.content || ''

                  return {
                    ...state,
                    checkpoints: {
                      ...state.checkpoints,
                      [newCheckpointId]: {
                        ...checkpoint,
                        messages: checkpoint.messages.map(msg =>
                          msg.id === aiMessageId
                            ? { ...msg, content: currentContent + chunk }
                            : msg
                        )
                      }
                    }
                  }
                })
              }
            )
            
          } catch (error) {
            console.error('Failed to send branch message:', error)
            // Clear immediate messages on error and add user message to current checkpoint as fallback
            useAppStore.setState((state) => ({ immediateMessages: [] }))
            addMessage(userMessage)
            setSendingMessage(false)
          }
        } else {
          // If checkpoint creation failed, clear immediate messages and reset state
          useAppStore.setState((state) => ({ immediateMessages: [] }))
          setSendingMessage(false)
        }
      } else {
        // Use service layer for normal message sending with AI response
        await sendMessage(messageContent)
      }
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !isComposing) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleCompositionStart = () => {
    setIsComposing(true)
  }

  const handleCompositionEnd = () => {
    setIsComposing(false)
  }

  return (
    <div className="p-2 border-t border-[#E6E6E6]/30">
      <div className="flex items-center gap-3">
        {/* Input Box */}
        <div className="flex-1 min-h-[40px] bg-white shadow-inner rounded-[15px] flex items-center px-3 py-2">
          <textarea
            ref={textareaRef}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            placeholder="Enter your question..."
            className="w-full min-h-[24px] text-[12px] text-[#333] placeholder:text-[#9F9F9F] placeholder:italic bg-transparent border-none outline-none resize-none overflow-y-auto"
            rows={1}
          />
        </div>

        {/* Send Button */}
        <button
          onClick={handleSend}
          disabled={!chatInput.trim() || isSendingMessage}
          className="w-[110px] h-[40px] bg-gradient-to-br from-[#7029FE] via-[#5E2DE9] to-[#3B67D5] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] rounded-[15px] flex items-center justify-center text-white text-[14px] leading-[24px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {isSendingMessage ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  )
}
