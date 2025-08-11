'use client'

import { useRef, useEffect } from 'react'
import { useAppStore } from '@/stores/appStore'
import { generateId } from '@/lib/utils'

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
            // Set sending state for typing indicator
            setSendingMessage(true)
            
            // Use service layer to send message and get AI response for branch checkpoint
            const { serviceAdapter } = await import('@/services')
            // First add user message to branch checkpoint
            const userMessageId = generateId()
            const userMessageTimestamp = new Date()
            addMessageToCheckpoint(newCheckpointId, {
              type: 'user',
              content: messageContent,
              id: userMessageId,
              timestamp: userMessageTimestamp
            })
            
            const result = await serviceAdapter.sendChatMessage(
              newCheckpointId,
              messageContent.trim(),
              () => {}, // Skip user message callback since we already added it above
              (aiResponse) => {
                // Ensure AI response timestamp is after user message
                const aiResponseWithCorrectTime = {
                  ...aiResponse,
                  timestamp: new Date(Math.max(
                    new Date(aiResponse.timestamp).getTime(),
                    userMessageTimestamp.getTime() + 1000 // Add 1 second after user message
                  ))
                }
                
                // Add AI response to the specific branch checkpoint (not current)
                addMessageToCheckpoint(newCheckpointId, aiResponseWithCorrectTime)
                // Clear sending state when AI response arrives
                setSendingMessage(false)
                console.log('Branch AI response added successfully')
              }
            )
            
          } catch (error) {
            // Fallback: just add user message
            addMessage({
              type: 'user',
              content: messageContent
            })
          }
        }
      } else {
        // Use service layer for normal message sending with AI response
        await sendMessage(messageContent)
      }
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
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