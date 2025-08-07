'use client'

import { ConsulterConversation } from '@/types'
import { ConsulterIntentionList } from './ConsulterIntentionList'
import { ConsulterSuggestedExpression } from './ConsulterSuggestedExpression'
import { ConsulterHistoryIntentions } from './ConsulterHistoryIntentions'
import { useAppStore } from '@/stores/appStore'

interface ConsulterConversationListProps {
  conversations: ConsulterConversation[]
  onAcceptExpression: (conversationId: string, expression: string) => void
}

export function ConsulterConversationList({ conversations, onAcceptExpression }: ConsulterConversationListProps) {
  const { getCurrentConsulter } = useAppStore()
  const consulter = getCurrentConsulter()
  
  console.log('ConsulterConversationList - Received conversations:', conversations)
  console.log('ConsulterConversationList - Conversations length:', conversations?.length || 0)
  
  if (!conversations || conversations.length === 0) {
    console.log('ConsulterConversationList - No conversations to display')
    return null
  }

  return (
    <div className="space-y-4">
      {conversations.map((conversation, index) => {
        // 推断这个对话是第几轮（基于对话顺序）
        const conversationRound = index + 1
        const isLatestConversation = index === conversations.length - 1
        
        return (
          <div key={conversation.id} className="space-y-2">
            {/* User Question - Right aligned */}
            <div className="flex justify-end">
              <div className="max-w-[314px] bg-white border border-[#E5E5E5] rounded-[10px] px-[10px] py-[8px] text-[12px] break-words">
                {conversation.userQuestion}
              </div>
            </div>
            
            {/* AI Response - Left aligned intentions */}
            <div className="flex justify-start">
              <div className="max-w-full">
                <ConsulterIntentionList 
                  suggestions={conversation.aiIntentions} 
                  currentRound={conversationRound}
                />
                
                {/* 只在最新对话且不是第一轮时显示历史intention管理 */}
                {isLatestConversation && conversationRound > 1 && (
                  <ConsulterHistoryIntentions currentRound={conversationRound} />
                )}
              </div>
            </div>

            {/* Suggested expression for this conversation - if exists */}
            {conversation.suggestedExpression && (
              <div className="mt-4">
                <ConsulterSuggestedExpression 
                  expression={conversation.suggestedExpression}
                  isAccepted={conversation.isExpressionAccepted || false}
                  onAccept={() => onAcceptExpression(conversation.id, conversation.suggestedExpression!)}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}