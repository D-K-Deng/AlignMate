'use client'

import { useState, useRef, useEffect } from 'react'
import { useAppStore } from '@/stores/appStore'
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
    setChatInput,
    currentCheckpointId
  } = useAppStore()

  const consulter = getCurrentConsulter()

  const [adviceInput, setAdviceInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when conversations change
  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }

  // Scroll to bottom when user asks a question (start of asking for advice)
  useEffect(() => {
    if (consulter.isAskingForAdvice) {
      scrollToBottom()
    }
  }, [consulter.isAskingForAdvice])

  // Scroll to bottom when expression generation completes (but not when getting intentions)
  useEffect(() => {
    // When isGeneratingExpression changes from true to false, scroll to bottom
    if (!consulter.isGeneratingExpression) {
      // Check if we have conversations with suggested expressions
      const hasNewExpression = consulter.conversations?.some(conv => conv.suggestedExpression) ?? false
      if (hasNewExpression) {
        scrollToBottom()
      }
    }
  }, [consulter.isGeneratingExpression])

  // Debug: Log consulter state

  const handleAskForAdvice = async () => {
    if (!adviceInput.trim()) return

    const originalInput = adviceInput.trim() // Save original input before clearing
    
    // Immediately show user question and clear input
    const checkpointId = currentCheckpointId || '__exploration__'
    useAppStore.setState((state) => ({
      consulterStates: {
        ...state.consulterStates,
        [checkpointId]: {
          ...state.consulterStates[checkpointId],
          immediateQuestion: originalInput,
          isAskingForAdvice: true
        }
      }
    }))
    
    // Clear input immediately
    setAdviceInput('')
    setConsulterGenerating(true) // Keep for backward compatibility
    
    try {
      // Use service adapter for consulter workflow
      const { serviceAdapter } = await import('@/services')
      const result = await serviceAdapter.processConsulterWorkflow(
        originalInput,
        getCurrentConsulter().quotedCheckpointId || '__initial__',
        undefined, // context
        consulter.quote || undefined // quotedMessage
      )
      
      console.log('Consulter: Received result from service:', result)
      
      // Ensure result.intentions is an array
      if (!result || !Array.isArray(result.intentions)) {
        console.error('Consulter: Invalid result format - intentions is not an array:', result)
        setConsulterGenerating(false)
        return
      }
      
      // Keep ALL existing intentions for global state management
      const existingIntentions = consulter.allIntentions ?? []
      
      // IMPORTANT: Use current round for storing intentions, then increment after storage
      const currentRoundForStorage = Number(consulter.round) || 1
      
      console.log('Consulter handleAskForAdvice round debug:', {
        originalRound: consulter.round,
        originalRoundType: typeof consulter.round,
        currentRoundForStorage,
        storageRoundType: typeof currentRoundForStorage
      })
      
      // Assign current round to new intentions and ensure they start unselected
      const newIntentionsWithRound = result.intentions.map(intention => ({
        ...intention,
        round: currentRoundForStorage, // Use consistent round number
        selected: false // Ensure new intentions start unselected
      }))
      
      // For conversation display: current round (all new) + selected from history
      const selectedFromHistory = existingIntentions.filter(
        intention => intention.selected && intention.round && intention.round < currentRoundForStorage
      )
      const conversationIntentions = [...selectedFromHistory, ...newIntentionsWithRound]
      
      // Update global intentions state with all intentions (existing + new with correct round)
      const updatedAllIntentions = [...existingIntentions, ...newIntentionsWithRound]
      updateAllIntentions(updatedAllIntentions)
      
      // Clear immediate question and add real conversation
      const checkpointId = currentCheckpointId || '__exploration__'
      useAppStore.setState((state) => ({
        consulterStates: {
          ...state.consulterStates,
          [checkpointId]: {
            ...state.consulterStates[checkpointId],
            immediateQuestion: null,
            isAskingForAdvice: false
          }
        }
      }))
      
      // Add conversation with filtered intention list for this round
      addConsulterConversation(originalInput, conversationIntentions)
      
      console.log('Consulter: Updated state with conversation:', {
        newIntentionsWithRound,
        conversationIntentions,
        allIntentions: updatedAllIntentions,
        currentRoundForStorage,
        nextRound: currentRoundForStorage + 1
      })
      
      setConsulterInput(originalInput)
      setConsulterGenerating(false)
      
      // Increment round AFTER storing conversation and intentions to ensure consistency
      incrementConsulterRound()
    } catch (error) {
      console.error('Failed to get advice:', error)
      
      // Clear immediate question on error
      const checkpointId = currentCheckpointId || '__exploration__'
      useAppStore.setState((state) => ({
        consulterStates: {
          ...state.consulterStates,
          [checkpointId]: {
            ...state.consulterStates[checkpointId],
            immediateQuestion: null,
            isAskingForAdvice: false
          }
        }
      }))
      
      setConsulterGenerating(false)
      // TODO: Add proper error handling UI
    }
  }

  const handleGenerate = async () => {
    const selectedSuggestions = consulter.allIntentions?.filter(s => s.selected) ?? []
    if (selectedSuggestions.length === 0) return

    // Find the latest conversation (allow regenerating expressions)
    const latestConversation = consulter.conversations
      ?.slice()
      .reverse()[0]
    
    if (!latestConversation) return

    // Use separate state for Generate
    const checkpointId = currentCheckpointId || '__exploration__'
    useAppStore.setState((state) => ({
      consulterStates: {
        ...state.consulterStates,
        [checkpointId]: {
          ...state.consulterStates[checkpointId],
          isGeneratingExpression: true
        }
      }
    }))
    
    setConsulterGenerating(true) // Keep for backward compatibility

    try {
      // Use service adapter for expression generation
      const { serviceAdapter } = await import('@/services')
      const response = await serviceAdapter.generateConsulterExpression(
        selectedSuggestions.map(s => s.content),
        latestConversation.userQuestion,
        getCurrentConsulter().quotedCheckpointId || '__initial__',
        undefined, // context
        consulter.quote || undefined // quotedMessage
      )
      
      setSuggestedExpressionForConversation(
        latestConversation.id,
        response.expression,
        response.conversationId,
        getCurrentConsulter().quotedCheckpointId || '__initial__'
      )
      
      // Clear generating state
      useAppStore.setState((state) => ({
        consulterStates: {
          ...state.consulterStates,
          [checkpointId]: {
            ...state.consulterStates[checkpointId],
            isGeneratingExpression: false
          }
        }
      }))
      setConsulterGenerating(false)
    } catch (error) {
      console.error('Failed to generate expression:', error)
      
      // Clear generating state on error
      useAppStore.setState((state) => ({
        consulterStates: {
          ...state.consulterStates,
          [checkpointId]: {
            ...state.consulterStates[checkpointId],
            isGeneratingExpression: false
          }
        }
      }))
      setConsulterGenerating(false)
      // TODO: Add proper error handling UI
    }
  }

  const handleAcceptAsInput = async (conversationId: string, expression: string) => {
    // Copy expression instead of injecting into chat input
    try {
      await navigator.clipboard.writeText(expression)
    } catch (error) {
      console.error('Failed to copy expression:', error)
    }

    // Mark this conversation's expression as accepted
    setExpressionAcceptedForConversation(conversationId, true)

    try {
      const { serviceAdapter } = await import('@/services')
      const conversation = consulter.conversations.find(conv => conv.id === conversationId)
      if (conversation?.expressionConversationId) {
        await serviceAdapter.acceptConsulterExpression({
          conversationId: conversation.expressionConversationId,
          checkpointId: conversation.expressionCheckpointId || getCurrentConsulter().quotedCheckpointId || '__initial__',
          accepted: true
        })
      }
    } catch (error) {
      console.error('Failed to record expression acceptance:', error)
    }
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
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-[27px] pb-[23px] pt-[10px]"
      >
        {/* Conversation history display */}
        <ConsulterConversationList 
          conversations={consulter.conversations} 
          onAcceptExpression={handleAcceptAsInput}
        />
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
          isAskingForAdvice={consulter.isAskingForAdvice}
          generateButton={
            <ConsulterGenerateButton 
              onGenerate={handleGenerate}
              isGenerating={consulter.isGenerating}
              isGeneratingExpression={consulter.isGeneratingExpression}
              hasSelectedIntentions={consulter.allIntentions?.some(s => s.selected) ?? false}
            />
          }
        />
      </div>
    </div>
  )
}
