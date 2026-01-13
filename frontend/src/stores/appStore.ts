import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { 
  AppState, 
  Checkpoint, 
  Milestone, 
  Message, 
  IntentionSuggestion,
  ConsulterState,
  ConsulterConversation
} from '@/types'
import { storageManager } from '@/lib/storage'
import { useMilestoneEditorStore } from './milestoneEditorStore'
import { generateId } from '@/lib/utils'
import { calculateLayout, updateCheckpointPositions, calculateActiveCheckpoints } from '@/lib/layoutAlgorithm'

interface AppActions {
  // Initialization
  initializeApp: () => Promise<void>
  resetState: () => void
  setTaskName: (name: string) => void
  loadCheckpointPreferences: () => Promise<void>
  saveCheckpointPreferences: (dimensions: string[]) => Promise<void>
  
  // Message actions
  addMessage: (message: Omit<Message, 'id' | 'timestamp'>, targetCheckpointId?: string) => void
  sendMessage: (content: string) => Promise<void>
  handleFirstMessage: (content: string, userMessage: Message, aiMessageId: string) => Promise<void>
  handleRegularMessage: (content: string, checkpointId: string, userMessage: Message, aiMessageId: string) => Promise<void>
  
  // Checkpoint actions
  createCheckpoint: (checkpoint: Omit<Checkpoint, 'id' | 'timestamp'>) => void
  createCheckpointAsync: (title: string, description: string, type?: 'normal' | 'branch', parentId?: string) => Promise<Checkpoint>
  createBranchCheckpoint: (parentId: string, checkpoint: Omit<Checkpoint, 'id' | 'timestamp' | 'parentId' | 'branchId' | 'isActive' | 'position' | 'messages'>) => Promise<string>
  setCurrentCheckpoint: (checkpointId: string) => Promise<void>
  addCheckpointFromGeneration: (checkpoint: Checkpoint) => void
  recalculateLayout: () => void
  getAggregatedMessages: (checkpointId: string) => Message[]
  
  // Chat actions
  setChatInput: (input: string) => void
  setSendingMessage: (isSending: boolean) => void
  updateStreamingMessage: (messageId: string, content: string) => void
  setStreamingMessage: (messageId: string | null) => void
  
  // Milestone actions
  createMilestone: (milestone: Omit<Milestone, 'id' | 'timestamp'>) => void
  updateMilestone: (milestoneId: string, updates: Partial<Milestone>) => void
  updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string; type?: string; lineId?: string; orderIndex?: number }>) => void
  
  // Consulter actions  
  getCurrentConsulter: () => ConsulterState  // getter for current consulter state
  setConsulterInput: (input: string) => void
  addConsulterConversation: (userQuestion: string, aiIntentions: IntentionSuggestion[]) => void
  updateAllIntentions: (intentions: IntentionSuggestion[]) => void
  toggleIntentionSelection: (suggestionId: string) => void
  setSuggestedExpressionForConversation: (conversationId: string, expression: string, backendConversationId?: string, expressionCheckpointId?: string) => void
  setConsulterQuote: (quote: string | null, checkpointId?: string | null) => void
  setConsulterGenerating: (isGenerating: boolean) => void
  setExpressionAcceptedForConversation: (conversationId: string, isAccepted: boolean) => void
  incrementConsulterRound: () => void
  resetConsulter: () => void
  
  // Data synchronization
  syncAllData: (lineId?: string) => Promise<void>
  syncCheckpointContent: () => Promise<void>
  syncMilestonesWithPreservation: () => Promise<void>
  loadMessagesFromBackend: (checkpointId: string) => Promise<void>

  // Persistence
  saveToStorage: () => Promise<void>
  loadFromStorage: () => Promise<void>
  toggleMilestonesVisibility: () => void
}

const initialConsulterState: ConsulterState = {
  userInput: '',
  conversations: [],
  allIntentions: [],
  quote: undefined,
  quotedCheckpointId: undefined,
  isGenerating: false,
  round: 1,
  immediateQuestion: null,
  isAskingForAdvice: false,
  isGeneratingExpression: false
}

const initialState: AppState = {
  currentCheckpointId: null,
  checkpoints: {},
  checkpointDimensions: null,
  checkpointDimensionsLoaded: false,
  checkpointDimensionsHasPreferences: false,
  milestones: {},
  showMilestones: true,
  consulterStates: {},
  chatInput: '',
  isSendingMessage: false,
  immediateMessages: [], // Initialize empty immediate messages array
  streamingMessageId: null,  // 当前流式传输的消息 ID
  isInitialized: false,
  taskName: 'Task Name',
  isBranchCreating: false,
  branchCreationParentId: null
}

const applyMilestoneAchievements = (
  checkpoints: Record<string, Checkpoint>,
  milestones: Record<string, Milestone>
): Record<string, Checkpoint> => {
  const updated: Record<string, Checkpoint> = {}

  Object.entries(checkpoints).forEach(([checkpointId, checkpoint]) => {
    updated[checkpointId] = {
      ...checkpoint,
      achievesMilestone: false
    }
  })

  Object.values(milestones).forEach((milestone) => {
    const isCompleted = String(milestone.status || '').toLowerCase() === 'completed'
    if (!isCompleted) {
      return
    }
    const milestoneCheckpoints = milestone.checkpoints || []
    const lastCheckpointId = milestoneCheckpoints[milestoneCheckpoints.length - 1]
    if (lastCheckpointId && updated[lastCheckpointId]) {
      updated[lastCheckpointId] = {
        ...updated[lastCheckpointId],
        achievesMilestone: true
      }
    }
  })

  return updated
}

export const useAppStore = create<AppState & AppActions>()(
  subscribeWithSelector((set, get) => {
    const promptMilestoneEditor = (
      lineId?: string,
      generated?: Array<{ _id: string; title: string; description: string; status?: string; type?: string }>,
      draftId?: string,
      checkpointId?: string,
      isBranch?: boolean,
      action?: string
    ) => {
      if (!lineId || !generated || generated.length === 0 || !draftId || action !== 'pivot') {
        return
      }
      const { openEditor } = useMilestoneEditorStore.getState()
      openEditor({
        lineId,
        trigger: 'passive',
        draftId,
        checkpointId,
        isBranch,
        initialMilestones: generated,
        onApply: async (response) => {
          get().updateMilestonesFromGeneration(response.milestones)
          await get().syncMilestonesWithPreservation()
        }
      })
    }

    return {
    ...initialState,
    resetState: () => {
      set({ ...initialState })
    },

    getCurrentConsulter: () => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'
      const consulter = state.consulterStates[checkpointId] || initialConsulterState
      
      // Ensure round is always a number to prevent NaN in calculations
      // Ensure conversations is always an array to prevent iteration errors
      return {
        ...consulter,
        round: Number(consulter.round) || 1,
        conversations: Array.isArray(consulter.conversations) ? consulter.conversations : []
      }
    },

    initializeApp: async () => {
      await get().loadFromStorage()
      await get().loadCheckpointPreferences()
      // Reset any transient UI states on app initialization
      set({ 
        isInitialized: true,
        isSendingMessage: false, // Reset sending state on app start
        immediateMessages: [] // Clear any leftover immediate messages
      })
    },

    setTaskName: (name) => {
      set({ taskName: name })
      get().saveToStorage()
    },

    loadCheckpointPreferences: async () => {
      try {
        const { checkpointService } = await import('@/services')
        const response = await checkpointService.getCheckpointPreferences()
        set({
          checkpointDimensions: response.dimensions,
          checkpointDimensionsHasPreferences: response.hasPreferences,
          checkpointDimensionsLoaded: true
        })
      } catch (error) {
        console.error('Failed to load checkpoint preferences:', error)
        set({ checkpointDimensionsLoaded: true })
      }
    },

    saveCheckpointPreferences: async (dimensions) => {
      try {
        const { checkpointService } = await import('@/services')
        const response = await checkpointService.setCheckpointPreferences(dimensions)
        set({
          checkpointDimensions: response.dimensions,
          checkpointDimensionsHasPreferences: true,
          checkpointDimensionsLoaded: true
        })
        get().saveToStorage()
      } catch (error) {
        console.error('Failed to save checkpoint preferences:', error)
      }
    },

    setChatInput: (input) => {
      set({ chatInput: input })
    },

    toggleMilestonesVisibility: () => {
      set((state) => ({ showMilestones: !state.showMilestones }))
      get().saveToStorage()
    },

    setSendingMessage: (isSending) => {
      set({ isSendingMessage: isSending })
    },

    setStreamingMessage: (messageId) => {
      set({ streamingMessageId: messageId })
    },

    updateStreamingMessage: (messageId, content) => {
      const state = get()

      // Update checkpoint messages
      const updatedCheckpoints = { ...state.checkpoints }
      Object.keys(updatedCheckpoints).forEach(checkpointId => {
        const checkpoint = updatedCheckpoints[checkpointId]
        if (checkpoint.messages.some(msg => msg.id === messageId)) {
          updatedCheckpoints[checkpointId] = {
            ...checkpoint,
            messages: checkpoint.messages.map(msg =>
              msg.id === messageId ? { ...msg, content } : msg
            )
          }
        }
      })

      set({ checkpoints: updatedCheckpoints })
    },

    // Simplified addMessage - only used for specific cases where we know the target checkpoint
    addMessage: (messageData, targetCheckpointId?: string) => {
      const message: Message = (messageData as any).id && (messageData as any).timestamp ? {
        ...(messageData as Message)
      } : {
        ...messageData,
        id: generateId(),
        timestamp: new Date()
      }
      
      const state = get()
      const checkpointId = targetCheckpointId || state.currentCheckpointId
      
      if (!checkpointId || !state.checkpoints[checkpointId]) {
        return
      }
      
      set((currentState) => ({
        checkpoints: {
          ...currentState.checkpoints,
          [checkpointId]: {
            ...currentState.checkpoints[checkpointId],
            messages: [...(currentState.checkpoints[checkpointId].messages || []), message]
          }
        }
      }))
      
      get().saveToStorage()
    },

    sendMessage: async (content: string) => {
      const trimmedContent = content.trim()
      if (!trimmedContent) return

      const initialState = get()
      const checkpointId = initialState.currentCheckpointId
      const isFirstMessage = !checkpointId || Object.keys(initialState.checkpoints).length === 0

      get().setSendingMessage(true)

      // Immediately add user message to chat for better UX
      const userMessage: Message = {
        id: generateId(),
        type: 'user',
        content: trimmedContent,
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

      // Batch update: add user message, AI placeholder, and clear input
      set((state) => ({
        immediateMessages: [...state.immediateMessages, userMessage, aiPlaceholder],
        chatInput: '', // Clear input immediately
        streamingMessageId: aiMessageId // Track streaming message ID
      }))

      try {
        if (isFirstMessage) {
          await get().handleFirstMessage(trimmedContent, userMessage, aiMessageId)
        } else {
          await get().handleRegularMessage(trimmedContent, checkpointId!, userMessage, aiMessageId)
        }
      } catch (error) {
        console.error('Failed to send message:', error)
        // Clear immediate messages on error
        set({ immediateMessages: [] })
        // TODO: Add proper error handling UI
      } finally {
        get().setSendingMessage(false)
      }
    },

    handleFirstMessage: async (content: string, userMessage: Message, aiMessageId: string) => {
      const { serviceAdapter } = await import('@/services')
      try {
            // Step 1: Create root checkpoint
            const rootCheckpoint = await serviceAdapter.createCheckpoint(
              'Project Starting Point',
              undefined, // no description
              'normal',
              undefined // no parent
            )
            
            // Step 2: Create conversation checkpoint with root as parent
            const conversationCheckpoint = await serviceAdapter.createCheckpoint(
              'New Checkpoint',
              undefined, // no description
              'normal',
              rootCheckpoint.id
            )
            
            // Step 3: Generate initial milestones to get lineId for conversation checkpoint
            const initialMilestoneResponse = await serviceAdapter.generateMilestones(
              content.trim(),
              undefined, // No parent lineId for first milestone generation
              false, // Not a branch
              conversationCheckpoint.id, // Associate with conversation checkpoint
              rootCheckpoint.id // Link project-start milestone to root checkpoint
            )
            
            // Store lineId to checkpoints
            if (initialMilestoneResponse.id) {
              conversationCheckpoint.lineId = initialMilestoneResponse.id
              rootCheckpoint.lineId = initialMilestoneResponse.id
            }
            
            // Step 4: Add checkpoints to frontend state first (batch update)
            set((currentState) => ({
              checkpoints: {
                ...currentState.checkpoints,
                [rootCheckpoint.id]: {
                  ...rootCheckpoint,
                  messages: [], // Root checkpoint has no messages
                  hasBranchAncestor: false,
                  lineId: initialMilestoneResponse.id || '1' // Hardcode lineId to match first conversation line
                },
                [conversationCheckpoint.id]: {
                  ...conversationCheckpoint,
                  messages: [], // User message will be added in sendChatMessage callback
                  hasBranchAncestor: false
                }
              },
              currentCheckpointId: conversationCheckpoint.id,
              immediateMessages: currentState.immediateMessages.filter(m => m.type !== 'user') // Keep AI placeholder, remove user message
            }))
            
            const isDraft = initialMilestoneResponse.draftState === 'draft' && initialMilestoneResponse.draftId
            const shouldPromptEditor = isDraft && initialMilestoneResponse.action === 'pivot'
            if (!isDraft) {
              // Then update generated milestones to store (this will merge with existing milestones)
              get().updateMilestonesFromGeneration(initialMilestoneResponse.milestones)
            }
            if (shouldPromptEditor) {
              promptMilestoneEditor(
                initialMilestoneResponse.id,
                initialMilestoneResponse.milestones,
                initialMilestoneResponse.draftId,
                conversationCheckpoint.id,
                false,
                initialMilestoneResponse.action
              )
            } else if (
              !isDraft &&
              initialMilestoneResponse.action === 'created' &&
              initialMilestoneResponse.id &&
              initialMilestoneResponse.milestones?.length
            ) {
              const { openEditor } = useMilestoneEditorStore.getState()
              openEditor({
                lineId: initialMilestoneResponse.id,
                trigger: 'passive',
                checkpointId: conversationCheckpoint.id,
                isBranch: false,
                initialMilestones: initialMilestoneResponse.milestones,
                onApply: async (response) => {
                  get().updateMilestonesFromGeneration(response.milestones)
                  await get().syncMilestonesWithPreservation()
                }
              })
            }

            // Step 5: Move AI placeholder from immediateMessages to checkpoint
            // (AI placeholder was already created in sendMessage for instant typing indicator)
            const currentImmediateMessages = get().immediateMessages
            const aiPlaceholder = currentImmediateMessages.find(m => m.id === aiMessageId)

            if (aiPlaceholder) {
              set((state) => ({
                checkpoints: {
                  ...state.checkpoints,
                  [conversationCheckpoint.id]: {
                    ...state.checkpoints[conversationCheckpoint.id],
                    messages: [...(state.checkpoints[conversationCheckpoint.id].messages || []), aiPlaceholder]
                  }
                },
                immediateMessages: state.immediateMessages.filter(m => m.id !== aiMessageId)
              }))
            }

            // Step 6: Send message using the real conversation checkpoint ID with streaming
            await serviceAdapter.sendChatMessage(
              conversationCheckpoint.id,
              rootCheckpoint.lineId || '1', // Use root checkpoint lineId as sender
              content.trim(),
              (backendUserMessage) => {
                // Use backend userMessage (contains _id and processed content)
                // but preserve original timestamp to maintain correct message order
                const correctedUserMessage = {
                  ...backendUserMessage,
                  timestamp: userMessage.timestamp // Use frontend original timestamp
                }

                // Add corrected user message before AI placeholder in checkpoint
                set((state) => {
                  const currentMessages = state.checkpoints[conversationCheckpoint.id]?.messages || []
                  // Filter out AI placeholder temporarily, add user message, then add AI placeholder back
                  const aiMsg = currentMessages.find(m => m.id === aiMessageId)
                  const otherMessages = currentMessages.filter(m => m.id !== aiMessageId)

                  return {
                    checkpoints: {
                      ...state.checkpoints,
                      [conversationCheckpoint.id]: {
                        ...state.checkpoints[conversationCheckpoint.id],
                        messages: aiMsg ? [...otherMessages, correctedUserMessage, aiMsg] : [...otherMessages, correctedUserMessage]
                      }
                    }
                  }
                })
              },
              (aiResponse) => {
                // 流式传输完成，更新消息状态
                set((state) => ({
                  checkpoints: {
                    ...state.checkpoints,
                    [conversationCheckpoint.id]: {
                      ...state.checkpoints[conversationCheckpoint.id],
                      messages: state.checkpoints[conversationCheckpoint.id].messages.map(msg =>
                        msg.id === aiMessageId
                          ? { ...msg, content: aiResponse.content, isStreaming: false }
                          : msg
                      )
                    }
                  },
                  streamingMessageId: null  // 清除流式传输标记
                }))
                get().setSendingMessage(false) // Clear sending state when AI response arrives
              },
              (chunk) => {
                // 流式更新回调：逐步累积内容
                get().updateStreamingMessage(aiMessageId, (get().checkpoints[conversationCheckpoint.id]?.messages.find(m => m.id === aiMessageId)?.content || '') + chunk)
              }
            )
            
            // Step 6: Migrate exploration consulter state to root checkpoint
            const state = get()
            const explorationConsulterState = state.consulterStates['__exploration__']
            if (explorationConsulterState) {
              const newConsulterStates = { ...state.consulterStates }
              newConsulterStates[rootCheckpoint.id] = explorationConsulterState
              delete newConsulterStates['__exploration__']
              
              set((currentState) => ({
                consulterStates: newConsulterStates
              }))
            }
            
            // Step 7: Recalculate layout and save
            get().recalculateLayout()
            
      } catch (error) {
        console.error('Failed to handle first message:', error)
        throw error
      }
    },

    handleRegularMessage: async (content: string, checkpointId: string, userMessage: Message, aiMessageId: string) => {
      const { serviceAdapter } = await import('@/services')
      
      const currentState = get()
      const senderCheckpoint = currentState.checkpoints[checkpointId]
      const senderLineId = senderCheckpoint?.lineId

      // Step 1: Generate milestones first to decide checkpoint creation path
      let milestoneResponse = null as Awaited<ReturnType<typeof serviceAdapter.generateMilestones>> | null
      try {
        milestoneResponse = await serviceAdapter.generateMilestones(
          content.trim(),
          senderLineId,
          false,
          checkpointId
        )
        console.log(
          'Milestone generation result',
          { checkpointId, senderLineId, responseLineId: milestoneResponse?.id }
        )
        const isDraft = milestoneResponse.draftState === 'draft' && milestoneResponse.draftId
        if (!isDraft) {
          get().updateMilestonesFromGeneration(milestoneResponse.milestones)
        }
      } catch (error) {
        console.warn('Failed to generate milestones for message:', error)
      }

      const forceCreateCheckpoint = milestoneResponse?.action === 'completed' || milestoneResponse?.action === 'pivot'
      let createdCheckpoint: Checkpoint | null = null

      // Step 2: Create checkpoint based on milestone action or AI decision
      if (forceCreateCheckpoint) {
        createdCheckpoint = await serviceAdapter.createCheckpoint(
          'New Checkpoint',
          undefined,
          'normal',
          checkpointId
        )
      } else {
        const checkpointResponse = await serviceAdapter.createCheckpointFromMessage(content, checkpointId)
        createdCheckpoint = checkpointResponse.checkpoint
      }

      // Step 3: Determine target checkpoint (new one if created, otherwise current)
      const targetCheckpointId = createdCheckpoint ? createdCheckpoint.id : checkpointId
      
      // Step 4: If new checkpoint was created, add it to store first
      if (createdCheckpoint) {
        const lineId = milestoneResponse?.id || senderLineId
        if (lineId) {
          createdCheckpoint.lineId = lineId
        }
        get().addCheckpointFromGeneration(createdCheckpoint)

        if (milestoneResponse?.action === 'completed' && lineId) {
          try {
            const rebindResponse = await serviceAdapter.rebindMilestoneCheckpoint({
              lineId,
              checkpointId: createdCheckpoint.id,
              fromCheckpointId: checkpointId
            })
            const rebindMilestone = rebindResponse?.milestone
            const rebindMilestoneId = rebindMilestone?._id || rebindMilestone?.id
            if (rebindMilestoneId) {
              get().updateMilestone(rebindMilestoneId, {
                checkpoints: rebindMilestone.checkpoints || [],
                status: rebindMilestone.status,
                lineId: rebindMilestone.lineId
              })
            }
          } catch (error) {
            console.warn('Failed to rebind milestone checkpoint:', error)
          }
        }

        const isDraft = milestoneResponse?.draftState === 'draft' && milestoneResponse?.draftId
        const shouldPromptEditor = isDraft && milestoneResponse?.action === 'pivot'
        if (isDraft && milestoneResponse?.draftId) {
          try {
            await serviceAdapter.updateAiSuggestedCheckpoint({
              draftId: milestoneResponse.draftId,
              checkpointId: createdCheckpoint.id
            })
          } catch (error) {
            console.warn('Failed to update AI suggested checkpoint:', error)
          }
        }
        if (milestoneResponse && shouldPromptEditor) {
          promptMilestoneEditor(
            milestoneResponse.id,
            milestoneResponse.milestones,
            milestoneResponse.draftId,
            createdCheckpoint?.id || checkpointId,
            false,
            milestoneResponse.action
          )
        }

        if (lineId && !isDraft) {
          try {
            const attachResponse = await serviceAdapter.generateMilestones(
              '',
              lineId,
              false,
              createdCheckpoint.id
            )
            if (attachResponse?.milestones?.length) {
              get().updateMilestonesFromGeneration(attachResponse.milestones)
            }
          } catch (error) {
            console.warn('Failed to attach new checkpoint to in-progress milestone:', error)
          }
        }
      }
      
      // Step 5: Move AI placeholder from immediateMessages to checkpoint
      // (AI placeholder was already created in sendMessage for instant typing indicator)
      const currentImmediateMessages = get().immediateMessages
      const aiPlaceholder = currentImmediateMessages.find(m => m.id === aiMessageId)

      // Step 6: Send message to final target checkpoint with streaming
      const lineIdForChat = milestoneResponse?.id || senderLineId || '1'
      await serviceAdapter.sendChatMessage(
        targetCheckpointId,
        lineIdForChat, // Use current lineId for message context
        content,
        (backendUserMessage) => {
          // Use backend userMessage (contains _id and processed content)
          // but preserve original timestamp to maintain correct message order
          const correctedUserMessage = {
            ...backendUserMessage,
            timestamp: userMessage.timestamp // Use frontend original timestamp
          }

          set((state) => ({
            checkpoints: {
              ...state.checkpoints,
              [targetCheckpointId]: {
                ...state.checkpoints[targetCheckpointId],
                messages: [...(state.checkpoints[targetCheckpointId].messages || []), correctedUserMessage, aiPlaceholder!]
              }
            },
            immediateMessages: [], // Clear all immediate messages (both user and AI are now in checkpoint)
            streamingMessageId: aiMessageId
          }))
        },
        (aiResponse) => {
          // 流式传输完成，更新最终消息状态
          set((state) => ({
            checkpoints: {
              ...state.checkpoints,
              [targetCheckpointId]: {
                ...state.checkpoints[targetCheckpointId],
                messages: state.checkpoints[targetCheckpointId].messages.map(msg =>
                  msg.id === aiMessageId
                    ? { ...msg, content: aiResponse.content, isStreaming: false }
                    : msg
                )
              }
            },
            streamingMessageId: null
          }))
          get().setSendingMessage(false)

          // Update layout after all messages are in final position
          const updatedState = get()
          if (updatedState.currentCheckpointId) {
            const { updatedCheckpoints } = calculateActiveCheckpoints(
              updatedState.checkpoints,
              updatedState.currentCheckpointId
            )
            set({ checkpoints: updatedCheckpoints })
            get().recalculateLayout()
          }
        },
        (chunk) => {
          // 流式更新回调
          get().updateStreamingMessage(aiMessageId, (get().checkpoints[targetCheckpointId]?.messages.find(m => m.id === aiMessageId)?.content || '') + chunk)
        }
      )
      
      // Step 7: If new checkpoint was created, update parent checkpoint summary
      if (createdCheckpoint) {
        const parentCheckpointId = createdCheckpoint.parentId
        
        if (parentCheckpointId) {
          // Update parent checkpoint summary and refresh parent data
          const updatedParent = await serviceAdapter.updateCheckpointSummary(parentCheckpointId)
          if (updatedParent) {
            set((state) => {
              const existing = state.checkpoints[parentCheckpointId]
              if (!existing) return state
              return {
                checkpoints: {
                  ...state.checkpoints,
                  [parentCheckpointId]: {
                    ...existing,
                    title: updatedParent.title !== undefined ? updatedParent.title : existing.title,
                    summary: updatedParent.summary !== undefined ? updatedParent.summary : existing.summary,
                    description: updatedParent.description !== undefined ? updatedParent.description : existing.description,
                    lineId: updatedParent.lineId !== undefined ? updatedParent.lineId : existing.lineId
                  }
                }
              }
            })
          }
        }
      }
    },


    createCheckpoint: (checkpointData) => {
      const checkpointId = generateId()
      const state = get()
      
      // Calculate hasBranchAncestor based on parent and own type
      let hasBranchAncestor = checkpointData.type === 'branch'
      if (!hasBranchAncestor && checkpointData.parentId) {
        const parent = state.checkpoints[checkpointData.parentId]
        hasBranchAncestor = parent?.hasBranchAncestor || false
      }
      
      const checkpoint: Checkpoint = {
        ...checkpointData,
        id: checkpointId,
        timestamp: new Date(),
        hasBranchAncestor
      }
      
      set((currentState) => ({
        checkpoints: { ...currentState.checkpoints, [checkpointId]: checkpoint },
        currentCheckpointId: checkpointId
      }))
      
      // Immediately update active checkpoint states to sync with currentCheckpointId
      const updatedState = get()
      const { updatedCheckpoints } = calculateActiveCheckpoints(
        updatedState.checkpoints,
        checkpointId
      )
      set({ checkpoints: updatedCheckpoints })
      
      get().saveToStorage()
    },

    createCheckpointAsync: async (title: string, description: string, type: 'normal' | 'branch' = 'normal', parentId?: string) => {
      try {
        const { serviceAdapter } = await import('@/services')
        
        // Create checkpoint through service layer based on type
        const checkpoint = type === 'branch' && parentId
          ? await serviceAdapter.createBranchCheckpoint(parentId, description) // Use description as message for branch
          : await serviceAdapter.createCheckpoint(title, description, 'normal', parentId)
        
        // Add to store
        set((state) => ({
          checkpoints: { ...state.checkpoints, [checkpoint.id]: checkpoint },
          currentCheckpointId: checkpoint.id
        }))
        
        // Immediately update active checkpoint states to sync with currentCheckpointId
        const state = get()
        const { updatedCheckpoints } = calculateActiveCheckpoints(
          state.checkpoints,
          checkpoint.id
        )
        set({ checkpoints: updatedCheckpoints })
        
        get().recalculateLayout()
        get().saveToStorage()
        
        return checkpoint
      } catch (error) {
        console.error('Failed to create checkpoint:', error)
        throw error
      }
    },

    createBranchCheckpoint: async (parentId, checkpointData) => {
      const parentCheckpoint = get().checkpoints[parentId]
      
      if (!parentCheckpoint) return ''
      
      set({ isBranchCreating: true, branchCreationParentId: parentId })
      try {
        // Step 1: Create checkpoint in backend first and get real ID
        const { serviceAdapter } = await import('@/services')
        const backendCheckpoint = await serviceAdapter.createBranchCheckpoint(
          parentId, 
          checkpointData.description || 'Branch checkpoint'
        )
        
        // Step 2: Create frontend checkpoint using backend's real ID and data
        const frontendCheckpoint: Checkpoint = {
          ...backendCheckpoint,
          messages: [], // Frontend manages messages separately
          hasBranchAncestor: true // Branch nodes always have branch ancestry
        }
        
        // Step 3: Update frontend state with real backend ID
        set((state) => ({
          checkpoints: { ...state.checkpoints, [backendCheckpoint.id]: frontendCheckpoint },
          currentCheckpointId: backendCheckpoint.id // Use real backend ID
        }))
        
        // 立即同步isActive状态，确保整条路径显示为active
        const state = get()
        const { updatedCheckpoints } = calculateActiveCheckpoints(
          state.checkpoints,
          backendCheckpoint.id
        )
        set({ checkpoints: updatedCheckpoints })
        
        // Step 4: Generate milestones for branch checkpoint (always generate for branch checkpoints)
        try {
          // Get parent checkpoint's lineId to pass to backend
          const currentState = get()
          const parentCheckpoint = currentState.checkpoints[parentId]
          const parentLineId = parentCheckpoint?.lineId
          
          const milestoneResponse = await serviceAdapter.generateMilestones(
            checkpointData.description || 'Branch checkpoint',
            parentLineId, // Pass parent's lineId, backend will create new line for branch
            true, // isBranch = true for branch checkpoints
            backendCheckpoint.id // Pass checkpointId for auto-association
          )
          
          // Store the lineId returned from milestone generation into the branch checkpoint
          if (milestoneResponse.id) {
            set(state => ({
              checkpoints: {
                ...state.checkpoints,
                [backendCheckpoint.id]: {
                  ...state.checkpoints[backendCheckpoint.id],
                  lineId: milestoneResponse.id
                }
              }
            }))
          }
          
          // Update milestones
          const isDraft = milestoneResponse.draftState === 'draft' && milestoneResponse.draftId
          const shouldPromptEditor = isDraft && milestoneResponse.action === 'pivot'
          if (!isDraft) {
            get().updateMilestonesFromGeneration(milestoneResponse.milestones)
          } else if (shouldPromptEditor) {
            promptMilestoneEditor(
              milestoneResponse.id,
              milestoneResponse.milestones,
              milestoneResponse.draftId,
              backendCheckpoint.id,
              true,
              milestoneResponse.action
            )
          }
        } catch (error) {
          console.warn('Failed to generate milestones for branch checkpoint:', error)
          // Continue without failing the branch checkpoint creation
        }
        
        get().recalculateLayout()
        get().saveToStorage()
        
        // Step 5: Update parent checkpoint summary and refresh parent data
        const updatedParent = await serviceAdapter.updateCheckpointSummary(parentId)
        if (updatedParent) {
          set((state) => {
            const existing = state.checkpoints[parentId]
            if (!existing) return state
            return {
              checkpoints: {
                ...state.checkpoints,
                [parentId]: {
                  ...existing,
                  title: updatedParent.title !== undefined ? updatedParent.title : existing.title,
                  summary: updatedParent.summary !== undefined ? updatedParent.summary : existing.summary,
                  description: updatedParent.description !== undefined ? updatedParent.description : existing.description,
                  lineId: updatedParent.lineId !== undefined ? updatedParent.lineId : existing.lineId
                }
              }
            }
          })
        }
        
        // Return the real backend ID for message sending
        return backendCheckpoint.id
        
      } catch (error) {
        console.error('❌ Failed to create branch checkpoint:', error)
        return ''
      } finally {
        set({ isBranchCreating: false, branchCreationParentId: null })
      }
    },

    setCurrentCheckpoint: async (checkpointId) => {
      const stateBeforeSwitch = get()
      if (stateBeforeSwitch.isSendingMessage || stateBeforeSwitch.streamingMessageId) {
        console.warn('Checkpoint switch blocked while message is being generated.')
        return
      }
      // Clear immediate messages when switching checkpoints
      set({ immediateMessages: [] })

      try {
        const { serviceAdapter } = await import('@/services')
        serviceAdapter.logCheckpointClick(checkpointId).catch((error) => {
          console.warn('Failed to log checkpoint click:', error)
        })
      } catch (error) {
        console.warn('Failed to initialize checkpoint click logging:', error)
      }

      // Fine-grained sync: only update content, preserve frontend state
      await Promise.all([
        get().syncCheckpointContent(),
        get().syncMilestonesWithPreservation(),
        get().loadMessagesFromBackend(checkpointId)
      ])
      set((state) => {
        const { updatedCheckpoints } = calculateActiveCheckpoints(
          state.checkpoints,
          checkpointId
        )
        
        const previewMessage = state.checkpoints[checkpointId]?.previewMessage
        const nextCheckpoint = previewMessage
          ? null
          : Object.values(state.checkpoints).find(cp => cp.parentId === checkpointId) || null
        const fallbackMessage = nextCheckpoint?.messages?.[0]
        let updatedConsulterStates = state.consulterStates
        
        const quoteMessage = previewMessage && previewMessage.type === 'user'
          ? previewMessage
          : (fallbackMessage && fallbackMessage.type === 'user' ? fallbackMessage : null)

        if (quoteMessage) {
          // Auto-set quote for the new current checkpoint
          const existingConsulter = state.consulterStates[checkpointId]
          updatedConsulterStates = {
            ...state.consulterStates,
            [checkpointId]: {
              ...(existingConsulter || initialConsulterState),
              quote: quoteMessage.content,
              quotedCheckpointId: checkpointId
            }
          }
        } else {
          // Clear quote if no next checkpoint
          const existingConsulter = state.consulterStates[checkpointId]
          if (existingConsulter && existingConsulter.quote) {
            updatedConsulterStates = {
              ...state.consulterStates,
              [checkpointId]: {
                ...existingConsulter,
                quote: undefined,
                quotedCheckpointId: undefined
              }
            }
          }
        }
        
        return {
          currentCheckpointId: checkpointId,
          checkpoints: updatedCheckpoints,
          consulterStates: updatedConsulterStates
        }
      })
    },


    createMilestone: (milestoneData) => {
      const milestoneId = generateId()
      const milestone: Milestone = {
        ...milestoneData,
        id: milestoneId,
        timestamp: new Date(),
        type: milestoneData.type || 'normal', // Default to normal type
        orderIndex: milestoneData.orderIndex ?? Object.keys(get().milestones).length
      }
      
      set((state) => {
        const milestones = { ...state.milestones, [milestoneId]: milestone }
        return {
          milestones,
          checkpoints: applyMilestoneAchievements(state.checkpoints, milestones)
        }
      })
      get().saveToStorage()
    },


    recalculateLayout: () => {
      const state = get()
      
      // Consistency check: ensure currentCheckpointId has corresponding isActive checkpoint
      if (state.currentCheckpointId) {
        const currentCheckpoint = state.checkpoints[state.currentCheckpointId]
        if (currentCheckpoint && !currentCheckpoint.isActive) {
          console.log('⚠️ State inconsistency detected: currentCheckpointId exists but checkpoint is not active. Auto-fixing...')
          const { updatedCheckpoints } = calculateActiveCheckpoints(
            state.checkpoints,
            state.currentCheckpointId
          )
          set({ checkpoints: updatedCheckpoints })
        }
      }
      
      const currentState = get() // Get fresh state after potential consistency fix
      const layoutCheckpointId =
        currentState.isBranchCreating && currentState.branchCreationParentId
          ? currentState.branchCreationParentId
          : currentState.currentCheckpointId || undefined
      const layoutResult = calculateLayout(
        currentState.checkpoints,
        currentState.milestones,
        layoutCheckpointId,
        currentState.isBranchCreating
      )
      
      const updatedCheckpoints = updateCheckpointPositions(currentState.checkpoints, layoutResult)
      
      set({ checkpoints: updatedCheckpoints })
    },

    getAggregatedMessages: (checkpointId) => {
      const state = get()
      const checkpoint = state.checkpoints[checkpointId]
      if (!checkpoint) return []
      
      // Build path from root to target checkpoint
      const buildPathToCheckpoint = (targetId: string): string[] => {
        const path: string[] = []
        let currentId = targetId
        
        // Traverse up the parent chain
        while (currentId) {
          path.unshift(currentId)
          const current = state.checkpoints[currentId]
          if (!current || !current.parentId) break
          currentId = current.parentId
        }
        
        return path
      }
      
      const checkpointPath = buildPathToCheckpoint(checkpointId)
      
      // Collect messages only up to the target checkpoint
      // Do NOT include messages from child checkpoints beyond the target
      const allMessages: Message[] = []
      
      checkpointPath.forEach(cpId => {
        const cp = state.checkpoints[cpId]
        if (cp && cp.messages) {
          allMessages.push(...cp.messages)
        }
      })

      // Use backend preview if available; fallback to child checkpoint cache
      const previewMessage = state.checkpoints[checkpointId]?.previewMessage
      if (previewMessage && previewMessage.type === 'user') {
        allMessages.push({
          ...previewMessage,
          isDashed: true
        })
      } else {
        // Find next checkpoint (child of target checkpoint) for backtrack display
        const children = Object.values(state.checkpoints).filter(cp => cp.parentId === checkpointId)
        // For backtrack display, show the first child's first message as isDashed preview
        const nextCheckpoint = children.length > 0 ? children[0] : null
        
        if (nextCheckpoint && nextCheckpoint.messages && nextCheckpoint.messages.length > 0) {
          // Add the first user message from next checkpoint with isDashed flag
          const firstMessage = nextCheckpoint.messages[0]
          if (firstMessage.type === 'user') {
            allMessages.push({
              ...firstMessage,
              isDashed: true
            })
          }
        }
      }
      
      // Sort messages by timestamp
      return allMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    },

    updateMilestone: (milestoneId, updates) => {
      set((state) => {
        const existing = state.milestones[milestoneId]
        if (!existing) {
          return state
        }
        const milestones = {
          ...state.milestones,
          [milestoneId]: {
            ...existing,
            ...updates
          }
        }
        return {
          milestones,
          checkpoints: applyMilestoneAchievements(state.checkpoints, milestones)
        }
      })
      get().saveToStorage()
    },

    updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string; type?: string; lineId?: string; orderIndex?: number }>) => {
      const milestonesRecord: Record<string, Milestone> = {}
      const targetLineIds = new Set<string>()
      
      generatedMilestones.forEach((generated, index) => {
        const resolvedOrderIndex = typeof generated.orderIndex === 'number' ? generated.orderIndex : index
        if (generated.lineId) {
          targetLineIds.add(generated.lineId)
        }
        milestonesRecord[generated._id] = {
          id: generated._id,
          title: generated.title,
          description: generated.description,
          status: (generated.status as 'completed' | 'in_progress' | 'pending') || 'pending',
          checkpoints: generated.checkpoints || [], // Note: backend returns empty array, kept for type compatibility
          timestamp: generated.timestamp ? new Date(generated.timestamp) : new Date(),
          type: (generated.type as 'project-start' | 'normal') || 'normal', // Use backend type or default to normal
          lineId: generated.lineId, // Handle lineId field returned by backend
          orderIndex: resolvedOrderIndex
        }
      })
      
      set((state) => {
        const remainingMilestones: Record<string, Milestone> = { ...state.milestones }
        if (targetLineIds.size > 0) {
          Object.keys(remainingMilestones).forEach(id => {
            const existing = remainingMilestones[id]
            if (existing.lineId && targetLineIds.has(existing.lineId) && !milestonesRecord[id]) {
              delete remainingMilestones[id]
            }
          })
        }
        const mergedMilestones = {
          ...remainingMilestones,
          ...milestonesRecord
        }
        const checkpointsWithFlags = applyMilestoneAchievements(state.checkpoints, mergedMilestones)
        return {
          milestones: mergedMilestones,
          checkpoints: checkpointsWithFlags
        }
      })
      
      get().recalculateLayout()
      get().saveToStorage()
    },

    addCheckpointFromGeneration: (checkpoint: Checkpoint) => {
      set((state) => ({
        checkpoints: {
          ...state.checkpoints,
          [checkpoint.id]: checkpoint
        },
        currentCheckpointId: checkpoint.id // Set new AI-generated checkpoint as current
      }))
      
      // Immediately update active checkpoint states to sync with currentCheckpointId
      const state = get()
      const { updatedCheckpoints } = calculateActiveCheckpoints(
        state.checkpoints,
        checkpoint.id
      )
      set({ checkpoints: updatedCheckpoints })
      
      get().recalculateLayout()
      get().saveToStorage()
    },

    setConsulterInput: (input) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentState.consulterStates[checkpointId],
            userInput: input
          }
        }
      }))
    },

    addConsulterConversation: (userQuestion, aiIntentions) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      console.log('addConsulterConversation called with:', { userQuestion, aiIntentions, checkpointId })

      const conversation: ConsulterConversation = {
        id: generateId(),
        userQuestion,
        aiIntentions,
        timestamp: new Date()
      }
      
      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      console.log('addConsulterConversation - Current consulter before update:', currentConsulter)
      console.log('addConsulterConversation - conversations type:', typeof currentConsulter.conversations)
      console.log('addConsulterConversation - conversations value:', currentConsulter.conversations)
      console.log('addConsulterConversation - conversations isArray:', Array.isArray(currentConsulter.conversations))
      
      // Ensure conversations is always an array to prevent iteration errors
      const safeConversations = Array.isArray(currentConsulter.conversations) ? currentConsulter.conversations : []
      
      set((currentState) => {
        const newState = {
          consulterStates: {
            ...currentState.consulterStates,
            [checkpointId]: {
              ...currentConsulter,
              conversations: [...safeConversations, conversation]
            }
          }
        }
        console.log('addConsulterConversation - New state after update:', newState.consulterStates[checkpointId])
        return newState
      })
    },

    updateAllIntentions: (intentions) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      // Ensure new intentions are marked with current round
      const intentionsWithRound = intentions.map(intention => {
        // If intention already has a round (from history), keep it
        if (intention.round !== undefined) {
          return intention
        }
        // New intentions get current round
        return {
          ...intention,
          round: currentConsulter.round
        }
      })
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            allIntentions: intentionsWithRound,
            // DO NOT sync conversation intentions here - this causes selection state conflicts
            // Conversations should maintain their own intention states independently
            // The sync should only happen in toggleIntentionSelection
          }
        }
      }))
    },

    toggleIntentionSelection: (suggestionId) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => {
        // Update intentions for current consulter
        const updatedAllIntentions = currentConsulter.allIntentions.map(intention =>
          intention.id === suggestionId
            ? { ...intention, selected: !intention.selected }
            : intention
        )
        
        // Sync all conversations with the updated selection
        const safeConversations = Array.isArray(currentConsulter.conversations) ? currentConsulter.conversations : []
        const updatedConversations = safeConversations.map(conv => ({
          ...conv,
          aiIntentions: conv.aiIntentions.map(intention =>
            intention.id === suggestionId
              ? { ...intention, selected: !intention.selected }
              : intention
          )
        }))
        
        return {
          consulterStates: {
            ...currentState.consulterStates,
            [checkpointId]: {
              ...currentConsulter,
              allIntentions: updatedAllIntentions,
              conversations: updatedConversations
            }
          }
        }
      })
    },

    setSuggestedExpressionForConversation: (conversationId, expression, backendConversationId, expressionCheckpointId) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            conversations: currentConsulter.conversations.map(conv =>
              conv.id === conversationId
                ? {
                    ...conv,
                    suggestedExpression: expression,
                    isExpressionAccepted: false,
                    expressionConversationId: backendConversationId,
                    expressionCheckpointId: expressionCheckpointId
                  }
                : conv
            )
          }
        }
      }))
    },

    setConsulterQuote: (quote, checkpointId) => {
      const state = get()
      const targetCheckpointId = checkpointId || state.currentCheckpointId || '__exploration__'
      
      set((currentState) => {
        // Initialize or update consulter state for current checkpoint
        const existingConsulter = currentState.consulterStates[targetCheckpointId]
        
        return {
          consulterStates: {
            ...currentState.consulterStates,
            [targetCheckpointId]: {
              ...(existingConsulter || initialConsulterState),
              quote,
              quotedCheckpointId: targetCheckpointId
            }
          }
        }
      })
    },

    setConsulterGenerating: (isGenerating) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            isGenerating
          }
        }
      }))
    },

    setExpressionAcceptedForConversation: (conversationId, isAccepted) => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            conversations: currentConsulter.conversations.map(conv =>
              conv.id === conversationId
                ? { ...conv, isExpressionAccepted: isAccepted }
                : conv
            )
          }
        }
      }))
    },

    incrementConsulterRound: () => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      // Ensure round is always a number to prevent NaN
      const currentRound = Number(currentConsulter.round) || 1
      const nextRound = currentRound + 1
      
      console.log('incrementConsulterRound debug:', {
        currentRound,
        currentRoundType: typeof currentConsulter.round,
        nextRound
      })
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            round: nextRound
          }
        }
      }))
    },

    resetConsulter: () => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: initialConsulterState
        }
      }))
    },

    syncAllData: async (lineId?: string) => {
      try {
        const { serviceAdapter } = await import('@/services')
        const { checkpoints, milestones } = await serviceAdapter.loadInitialData(lineId)
        
        // Convert arrays to records for store compatibility
        const checkpointsRecord: Record<string, Checkpoint> = {}
        const milestonesRecord: Record<string, Milestone> = {}
        
        checkpoints.forEach(checkpoint => {
          checkpointsRecord[checkpoint.id] = checkpoint
        })
        
        milestones.forEach(milestone => {
          milestonesRecord[milestone.id] = milestone
        })
        
        // Update store with latest data
        set((state) => ({
          checkpoints: checkpointsRecord,
          milestones: milestonesRecord
        }))
        
        // Recalculate layout after sync
        get().recalculateLayout()
        
      } catch (error) {
        console.error('Failed to sync data:', error)
        // Silent failure to not disrupt user experience
      }
    },

    syncCheckpointContent: async () => {
      try {
        const { serviceAdapter } = await import('@/services')
        const backendCheckpoints = await serviceAdapter.loadInitialData().then(data => data.checkpoints)
        
        const state = get()
        const updatedCheckpoints: Record<string, Checkpoint> = {}
        
        // Merge backend data with frontend state
        Object.keys(state.checkpoints).forEach(id => {
          const frontendCheckpoint = state.checkpoints[id]
          const backendCheckpoint = backendCheckpoints.find(cp => cp.id === id)
          
          updatedCheckpoints[id] = {
            ...frontendCheckpoint, // Keep frontend state (isActive, messages, position, etc.)
            // Only update content fields from backend
            title: backendCheckpoint?.title || frontendCheckpoint.title,
            summary: backendCheckpoint?.summary || frontendCheckpoint.summary,
            description: backendCheckpoint?.description || frontendCheckpoint.description,
            lineId: backendCheckpoint?.lineId || frontendCheckpoint.lineId
          }
        })
        
        set({ checkpoints: updatedCheckpoints })
        console.log('Checkpoint content synced successfully')
        
      } catch (error) {
        console.error('Failed to sync checkpoint content:', error)
      }
    },

    syncMilestonesWithPreservation: async () => {
      try {
        const { serviceAdapter } = await import('@/services')
        const backendMilestones = await serviceAdapter.syncMilestones() // Get all milestones

        const state = get()
        const milestonesRecord: Record<string, Milestone> = {}

        // Preserve frontend-only milestones that still live purely on the client
        Object.values(state.milestones).forEach(milestone => {
          if (milestone.id.startsWith('frontend-')) {
            milestonesRecord[milestone.id] = milestone // Keep frontend-only milestones
          }
        })

        // Add/update backend milestones
        backendMilestones.forEach(milestone => {
          milestonesRecord[milestone.id] = milestone
        })

        set((state) => ({
          milestones: milestonesRecord,
          checkpoints: applyMilestoneAchievements(state.checkpoints, milestonesRecord)
        }))
        console.log('✅ Milestones synced with preservation')

      } catch (error) {
        console.error('Failed to sync milestones:', error)
      }
    },

    loadMessagesFromBackend: async (checkpointId: string) => {
      try {
        const { apiClient } = await import('@/services/apiClient')
        const response = await apiClient.get<any>(`/checkpoints/${checkpointId}/aggregated-messages`)

        if (!response.success || !response.data) {
          console.warn(`No messages data returned from backend for checkpoint ${checkpointId}`)
          return
        }

        // Extract messages from response
        const messages: Message[] = response.data.messages.map((msg: any) => ({
          ...msg,
          id: msg._id || msg.id,
          timestamp: new Date(msg.timestamp),
          _id: undefined
        }))

        const preview = response.data.preview
        const previewMessage: Message | undefined = preview ? {
          ...preview,
          id: preview._id || preview.id,
          timestamp: new Date(preview.timestamp),
          _id: undefined
        } : undefined

        // Update checkpoint messages from backend
        set((state) => {
          const checkpoint = state.checkpoints[checkpointId]
          if (!checkpoint) return state

          return {
            checkpoints: {
              ...state.checkpoints,
              [checkpointId]: {
                ...checkpoint,
                messages,
                previewMessage
              }
            }
          }
        })

        console.log(`✅ Loaded ${messages.length} messages from backend for checkpoint ${checkpointId}`)
      } catch (error) {
        console.error(`Failed to load messages from backend for checkpoint ${checkpointId}:`, error)
        // Fail silently - frontend data still works
      }
    },

    saveToStorage: async () => {
      try {
        const state = get()
        await storageManager.saveState({
          currentCheckpointId: state.currentCheckpointId,
          checkpoints: state.checkpoints,
          checkpointDimensions: state.checkpointDimensions,
          checkpointDimensionsLoaded: state.checkpointDimensionsLoaded,
          checkpointDimensionsHasPreferences: state.checkpointDimensionsHasPreferences,
          milestones: state.milestones,
          consulterStates: state.consulterStates,
          chatInput: state.chatInput,
          isSendingMessage: state.isSendingMessage,
          immediateMessages: state.immediateMessages,
          streamingMessageId: state.streamingMessageId,  // 保存流式消息状态
          isInitialized: state.isInitialized,
          taskName: state.taskName,
          showMilestones: state.showMilestones,
          isBranchCreating: state.isBranchCreating,
          branchCreationParentId: state.branchCreationParentId
        })
      } catch (error) {
        console.error('Failed to save state to storage:', error)
      }
    },

    loadFromStorage: async () => {
      try {
        const savedState = await storageManager.loadState()
        if (savedState) {
          // Migrate old consulter state to new structure if needed
          const savedStateAny = savedState as any
          const migratedState = {
            ...savedState,
            consulterStates: savedState.consulterStates || {},
            checkpointDimensions: savedStateAny.checkpointDimensions ?? null,
            checkpointDimensionsLoaded: savedStateAny.checkpointDimensionsLoaded ?? false,
            checkpointDimensionsHasPreferences: savedStateAny.checkpointDimensionsHasPreferences ?? false,
            isBranchCreating: savedStateAny.isBranchCreating ?? false,
            branchCreationParentId: savedStateAny.branchCreationParentId ?? null,
            // Migrate old single consulter state if exists
            ...(savedStateAny.consulter && !savedState.consulterStates && {
              consulterStates: {
                [savedState.currentCheckpointId || 'default']: {
                  ...initialConsulterState,
                  ...savedStateAny.consulter,
                  conversations: savedStateAny.consulter?.conversations ?? [],
                  allIntentions: savedStateAny.consulter?.allIntentions ?? []
                }
              }
            })
          }
          const checkpointsWithFlags = applyMilestoneAchievements(
            migratedState.checkpoints || {},
            migratedState.milestones || {}
          )

          set({
            ...migratedState,
            checkpoints: checkpointsWithFlags
          })
          // Recalculate layout after loading
          get().recalculateLayout()

          // Load messages from backend for current checkpoint
          if (migratedState.currentCheckpointId) {
            await get().loadMessagesFromBackend(migratedState.currentCheckpointId)
          }
        } else {
          // Load initial data through service layer
          // For now, don't pass lineId to load all data
          const { serviceAdapter } = await import('@/services')
          const { checkpoints, milestones } = await serviceAdapter.loadInitialData()
          
          // Convert arrays to records for store compatibility
          const checkpointsRecord: Record<string, Checkpoint> = {}
          const milestonesRecord: Record<string, Milestone> = {}
          
          checkpoints.forEach(cp => {
            checkpointsRecord[cp.id] = cp
          })
          
          milestones.forEach(ms => {
            milestonesRecord[ms.id] = ms
          })
          
          // Find the most recent checkpoint to set as current
          const checkpointIds = Object.keys(checkpointsRecord)
          const mostRecentCheckpointId = checkpointIds.length > 0 
            ? checkpointIds.reduce((latest, id) => {
                const current = checkpointsRecord[id]
                const latestCheckpoint = checkpointsRecord[latest]
                return current.timestamp > latestCheckpoint.timestamp ? id : latest
              })
            : null

          const checkpointsWithFlags = applyMilestoneAchievements(checkpointsRecord, milestonesRecord)

          set({
            checkpoints: checkpointsWithFlags,
            milestones: milestonesRecord,
            currentCheckpointId: mostRecentCheckpointId // Set most recent checkpoint as current
          })

          // Load messages from backend for current checkpoint
          if (mostRecentCheckpointId) {
            await get().loadMessagesFromBackend(mostRecentCheckpointId)
          }
        }
      } catch (error) {
        console.error('Failed to load state from storage:', error)
      }
    }
  }
  }
))

// Auto-save on state changes (selective fields to avoid infinite recursion)
let isAutoSaving = false

useAppStore.subscribe(
  (state) => ({
    checkpoints: state.checkpoints,
    milestones: state.milestones,
    currentCheckpointId: state.currentCheckpointId,
    consulterStates: state.consulterStates,
    taskName: state.taskName,
    showMilestones: state.showMilestones,
    checkpointDimensions: state.checkpointDimensions,
    checkpointDimensionsHasPreferences: state.checkpointDimensionsHasPreferences
  }),
  (state, prevState) => {
    // Only save when actual data changes and not during saving process
    if (!isAutoSaving && state !== prevState) {
      isAutoSaving = true
      useAppStore.getState().saveToStorage().finally(() => {
        isAutoSaving = false
      })
    }
  },
  { 
    fireImmediately: false,
    equalityFn: (a, b) => {
      // Deep comparison for key fields
      return JSON.stringify(a) === JSON.stringify(b)
    }
  }
)
