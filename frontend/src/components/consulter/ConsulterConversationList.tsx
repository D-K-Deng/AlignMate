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
  
  // Ensure conversations is always an array
  const validConversations = conversations || []
  const hasContent = validConversations.length > 0 || consulter.immediateQuestion
  
  if (!hasContent) {
    return null
  }

  return (
    <div className="space-y-4">
      {/* Show regular conversations */}
      {validConversations.map((conversation, index) => {
        // Infer which round this conversation is (based on conversation order)
        const conversationRound = index + 1
        const isLatestConversation = index === validConversations.length - 1
        
        // Debug logging for round calculation
        console.log('ConsulterConversationList Round Debug:', {
          conversationIndex: index,
          conversationRound,
          intentionsWithRounds: conversation.aiIntentions.map(i => ({ id: i.id, round: i.round })),
          firstIntentionRound: conversation.aiIntentions[0]?.round
        })
        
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
                
                {/* Only show historical intention management for latest conversation and not first round */}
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
      
      {/* Show immediate question while waiting for response */}
      {consulter.immediateQuestion && (
        <div className="space-y-2">
          {/* User Question - Right aligned */}
          <div className="flex justify-end">
            <div className="max-w-[314px] bg-white border border-[#E5E5E5] rounded-[10px] px-[10px] py-[8px] text-[12px] break-words">
              {consulter.immediateQuestion}
            </div>
          </div>
          
          {/* Show typing indicator while asking for advice */}
          {consulter.isAskingForAdvice && (
            <div className="flex justify-start">
              <div className="max-w-full">
                {/* Typing bubble matching user message style */}
                <div className="max-w-[314px] bg-white border border-[#E5E5E5] rounded-[10px] px-[10px] py-[8px] text-[12px] break-words flex items-center">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}