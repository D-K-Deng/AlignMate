'use client'

import { useAppStore } from '@/stores/appStore'
import { MessageBubble } from './MessageBubble'
import { TypingIndicator } from './TypingIndicator'

export function ChatMessages() {
  const currentCheckpointId = useAppStore((state) => state.currentCheckpointId)
  const isSendingMessage = useAppStore((state) => state.isSendingMessage)
  const getAggregatedMessages = useAppStore((state) => state.getAggregatedMessages)
  
  // Retrieve messages from current checkpoint's path (including parent checkpoints)
  const messages = currentCheckpointId ? getAggregatedMessages(currentCheckpointId) : []

  // Find the last message with isDashed flag (for Quote functionality in backtrack state)  
  const lastDashedMessageId = messages.length > 0 && messages[messages.length - 1].isDashed
    ? messages[messages.length - 1].id 
    : null

  // Only log when there are actual messages to avoid spam
  if (messages.length > 0) {
    console.log('ChatMessages - currentCheckpointId:', currentCheckpointId)
    console.log('ChatMessages - messages count:', messages.length)
  }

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
      
      {/* Typing indicator when AI is responding */}
      {isSendingMessage && (
        <TypingIndicator className="mt-4" />
      )}
      
      {/* Fallback when no messages are available */}
      {messages.length === 0 && !isSendingMessage && (
        <div className="text-gray-500 text-center">
          <p>Select a checkpoint to view conversation content</p>
        </div>
      )}
      
    </>
  )
}