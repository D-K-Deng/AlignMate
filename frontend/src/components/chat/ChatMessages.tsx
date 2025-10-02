'use client'

import { useEffect, RefObject } from 'react'
import { useAppStore } from '@/stores/appStore'
import { MessageBubble } from './MessageBubble'

interface ChatMessagesProps {
  scrollRef: RefObject<HTMLDivElement>
}

export function ChatMessages({ scrollRef }: ChatMessagesProps) {
  const currentCheckpointId = useAppStore((state) => state.currentCheckpointId)
  const isSendingMessage = useAppStore((state) => state.isSendingMessage)
  const getAggregatedMessages = useAppStore((state) => state.getAggregatedMessages)
  const immediateMessages = useAppStore((state) => state.immediateMessages)
  
  // Retrieve messages from current checkpoint's path (including parent checkpoints)
  const checkpointMessages = currentCheckpointId ? getAggregatedMessages(currentCheckpointId) : []
  
  // Combine immediate messages (for instant display) with checkpoint messages
  const allMessages = [...immediateMessages, ...checkpointMessages]
  
  // Remove duplicates based on id (more reliable than content+type)
  // If no id, fall back to content+type+timestamp combination
  const uniqueMessages = allMessages.filter((message, index, arr) => {
    if (message.id) {
      return arr.findIndex(m => m.id === message.id) === index
    }
    // Fallback for messages without id
    return arr.findIndex(m => 
      m.content === message.content && 
      m.type === message.type && 
      new Date(m.timestamp).getTime() === new Date(message.timestamp).getTime()
    ) === index
  })
  
  // Sort all messages by timestamp to ensure correct order
  const messages = uniqueMessages.sort((a, b) => 
    new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  )

  // Auto-scroll to bottom when messages change
  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }

  // Check if we should scroll (only when the latest message is from user)
  const shouldScrollToBottom = () => {
    if (messages.length === 0) return false
    const lastMessage = messages[messages.length - 1]
    return lastMessage.type === 'user'
  }

  // Scroll to bottom only when user sends a message (not when AI replies)
  useEffect(() => {
    if (shouldScrollToBottom()) {
      scrollToBottom()
    }
  }, [messages.length])

  // Also scroll when typing indicator appears (user just sent a message)
  useEffect(() => {
    if (isSendingMessage) {
      scrollToBottom()
    }
  }, [isSendingMessage])

  // Auto-scroll during streaming content generation
  useEffect(() => {
    if (messages.length > 0) {
      const lastMessage = messages[messages.length - 1]
      if (lastMessage.isStreaming && lastMessage.content) {
        scrollToBottom()
      }
    }
  }, [messages.map(m => m.content).join('')])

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
      {messages.map((message) => (
        <MessageBubble
          key={message.id}
          message={message}
          isLastUserMessage={message.id === lastDashedMessageId}
        />
      ))}
    </>
  )
}