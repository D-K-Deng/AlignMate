'use client'

import { useRef, useEffect } from 'react'
import { useAppStore } from '@/stores/appStore'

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
    isSendingMessage
  } = useAppStore()

  const textareaRef = useRef<HTMLTextAreaElement>(null)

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
    if (!chatInput.trim() || !currentCheckpointId || isSendingMessage) return

    const messageContent = chatInput.trim()
    
    // Always send to current checkpoint
    const targetCheckpointId = currentCheckpointId
    
    // Check if we're in backtrack state (has next checkpoint)
    const isInBacktrackState = Object.values(checkpoints).some(cp => cp.parentId === targetCheckpointId)
    
    if (isInBacktrackState) {
      // Create new branch checkpoint and get its ID
      const newCheckpointId = createBranchCheckpoint(targetCheckpointId, {
        title: `Branch from ${checkpoints[targetCheckpointId]?.title || 'Checkpoint'}`,
        type: 'branch',
        description: 'New branch created from backtrack'
      })
      
      // Send message to the new branch checkpoint using explicit ID
      if (newCheckpointId) {
        // For branch checkpoints, use the old addMessage method for now
        addMessage({
          type: 'user',
          content: messageContent
        })
        // TODO: Integrate AI response for branch checkpoints
      }
    } else {
      // Use service layer for normal message sending with AI response
      await sendMessage(messageContent)
    }

    // Clear input and quote state
    setChatInput('')
    setConsulterQuote(null, null)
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
          disabled={!chatInput.trim() || !currentCheckpointId || isSendingMessage}
          className="w-[110px] h-[40px] bg-gradient-to-br from-[#7029FE] via-[#5E2DE9] to-[#3B67D5] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] rounded-[15px] flex items-center justify-center text-white text-[14px] leading-[24px] font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {isSendingMessage ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  )
}