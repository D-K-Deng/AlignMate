'use client'

import { useAppStore } from '@/stores/appStore'
import { MessageBubble } from './MessageBubble'

export function ChatMessages() {
  const { currentCheckpointId, getAggregatedMessages } = useAppStore()
  
  // Retrieve messages from current checkpoint's path (including parent checkpoints)
  const messages = currentCheckpointId ? getAggregatedMessages(currentCheckpointId) : []

  // Find the last message with isDashed flag (for Quote functionality in backtrack state)
  const lastDashedMessageId = messages.length > 0 && messages[messages.length - 1].isDashed
    ? messages[messages.length - 1].id 
    : null

  // Debug logging for troubleshooting
  console.log('ChatMessages Debug:', {
    currentCheckpointId,
    messageCount: messages.length,
    lastDashedMessageId,
    messages: messages.map(m => ({ id: m.id, type: m.type, isDashed: m.isDashed, contentLength: m.content.length }))
  })

  return (
    <>
      {/* Development debug information */}
      <div className="text-xs text-gray-400 mb-2">
        Debug: Checkpoint {currentCheckpointId} | Messages: {messages.length}
      </div>
      
      {messages.map((message) => (
        <MessageBubble
          key={message.id}
          message={message}
          isLastUserMessage={message.id === lastDashedMessageId}
        />
      ))}
      
      {/* Fallback when no messages are available */}
      {messages.length === 0 && (
        <div className="text-gray-500 text-center">
          <p>Select a checkpoint to view conversation content</p>
        </div>
      )}
      
    </>
  )
}