'use client'

import { useState } from 'react'
import { useAppStore } from '@/stores/appStore'
import { getIntentionsForRound, sampleExpression } from '@/lib/sampleData'
import { ConsulterHeader } from './ConsulterHeader'
import { ConsulterConversationList } from './ConsulterConversationList'
import { ConsulterGenerateButton } from './ConsulterGenerateButton'
import { ConsulterQuote } from './ConsulterQuote'
import { ConsulterNewQuestionInput } from './ConsulterNewQuestionInput'

export function Consulter() {
  const {
    getCurrentConsulter,
    setConsulterInput,
    addConsulterConversation,
    updateAllIntentions,
    setSuggestedExpressionForConversation,
    setConsulterGenerating,
    setExpressionAcceptedForConversation,
    incrementConsulterRound,
    resetConsulter,
    setChatInput
  } = useAppStore()

  const consulter = getCurrentConsulter()

  const [adviceInput, setAdviceInput] = useState('')

  const handleAskForAdvice = async () => {
    if (!adviceInput.trim()) return

    setConsulterGenerating(true)
    
    // Simulate API call for intention suggestions
    setTimeout(() => {
      // Get fresh intentions for current round with unique IDs
      const currentRoundIntentions = getIntentionsForRound(consulter.round)
      
      // Keep ALL existing intentions for global state management
      const existingIntentions = consulter.allIntentions ?? []
      
      // For conversation display: current round (all) + selected from history
      const selectedFromHistory = existingIntentions.filter(
        intention => intention.selected && intention.round && intention.round < consulter.round
      )
      const conversationIntentions = [...selectedFromHistory, ...currentRoundIntentions]
      
      // Update global intentions state with all intentions (existing + new)
      const updatedAllIntentions = [...existingIntentions, ...currentRoundIntentions]
      updateAllIntentions(updatedAllIntentions)
      
      // Add conversation with filtered intention list for this round
      addConsulterConversation(adviceInput, conversationIntentions)
      
      setConsulterInput(adviceInput)
      setConsulterGenerating(false)
      
      // Clear input field
      setAdviceInput('')
      
      // Increment round for next time
      incrementConsulterRound()
    }, 1000)
  }

  const handleGenerate = async () => {
    const selectedSuggestions = consulter.allIntentions?.filter(s => s.selected) ?? []
    if (selectedSuggestions.length === 0) return

    // Find the latest conversation that doesn't have an expression yet
    const latestConversation = consulter.conversations
      .slice()
      .reverse()
      .find(conv => !conv.suggestedExpression)
    
    if (!latestConversation) return

    setConsulterGenerating(true)

    // Simulate API call for suggested expression
    setTimeout(() => {
      const expression = sampleExpression.replace('{userInput}', latestConversation.userQuestion)
      setSuggestedExpressionForConversation(latestConversation.id, expression)
      
      setConsulterGenerating(false)
    }, 1000)
  }

  const handleAcceptAsInput = (conversationId: string, expression: string) => {
    // Set the suggested expression to chat input (will go to current checkpoint)
    setChatInput(expression)

    // Mark this conversation's expression as accepted
    setExpressionAcceptedForConversation(conversationId, true)
  }

  const handleClean = () => {
    resetConsulter()
    setAdviceInput('')
  }

  return (
    <div className="w-full h-full bg-white bg-gradient-to-b from-[rgba(186,230,255,0)] to-[rgba(186,255,214,0.2)] border border-[#E6E6E6] shadow-[0_0_13.1px_-7px_rgba(0,0,0,0.25)] rounded-[15px] flex flex-col overflow-hidden">
      {/* Fixed Header */}
      <div className="flex-shrink-0">
        <ConsulterHeader onClean={handleClean} />
      </div>

      {/* Scrollable Middle Content */}
      <div className="flex-1 px-[27px] pb-[23px] pt-[10px] flex flex-col min-h-0 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-hidden">
          <div className="h-full overflow-y-auto space-y-4">
            {/* Conversation history display */}
            <ConsulterConversationList 
              conversations={consulter.conversations} 
              onAcceptExpression={handleAcceptAsInput}
            />
          </div>
        </div>
      </div>

      {/* Quote section - Fixed above input */}
      <div className="flex-shrink-0 px-[20px]">
        <ConsulterQuote quote={consulter.quote} />
      </div>

      {/* Fixed Bottom Input */}
      <div className="flex-shrink-0 pb-[16px] pt-0 px-[20px]">
        <ConsulterNewQuestionInput 
          value={adviceInput}
          onChange={setAdviceInput}
          onAskForAdvice={handleAskForAdvice}
          isGenerating={consulter.isGenerating}
          generateButton={
            <ConsulterGenerateButton 
              onGenerate={handleGenerate}
              isGenerating={consulter.isGenerating}
              hasSelectedIntentions={consulter.allIntentions?.some(s => s.selected) ?? false}
            />
          }
        />
      </div>
    </div>
  )
}