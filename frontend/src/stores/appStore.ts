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
import { generateId } from '@/lib/utils'
import { calculateLayout, updateCheckpointPositions, calculateActiveCheckpoints } from '@/lib/layoutAlgorithm'

interface AppActions {
  // Initialization
  initializeApp: () => Promise<void>
  setTaskName: (name: string) => void
  
  // Message actions
  addMessage: (message: Omit<Message, 'id' | 'timestamp'>, targetCheckpointId?: string) => void
  sendMessage: (content: string) => Promise<void>
  handleFirstMessage: (content: string, userMessage: Message) => Promise<void>
  handleRegularMessage: (content: string, checkpointId: string, userMessage: Message) => Promise<void>
  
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
  
  // Milestone actions
  createMilestone: (milestone: Omit<Milestone, 'id' | 'timestamp'>) => void
  updateMilestone: (milestoneId: string, updates: Partial<Milestone>) => void
  updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string; type?: string; lineId?: string }>) => void
  
  // Consulter actions  
  getCurrentConsulter: () => ConsulterState  // getter for current consulter state
  setConsulterInput: (input: string) => void
  addConsulterConversation: (userQuestion: string, aiIntentions: IntentionSuggestion[]) => void
  updateAllIntentions: (intentions: IntentionSuggestion[]) => void
  toggleIntentionSelection: (suggestionId: string) => void
  setSuggestedExpressionForConversation: (conversationId: string, expression: string) => void
  setConsulterQuote: (quote: string | null, checkpointId?: string | null) => void
  setConsulterGenerating: (isGenerating: boolean) => void
  setExpressionAcceptedForConversation: (conversationId: string, isAccepted: boolean) => void
  incrementConsulterRound: () => void
  resetConsulter: () => void
  
  // Data synchronization
  syncAllData: (lineId?: string) => Promise<void>
  syncCheckpointContent: () => Promise<void>
  syncMilestonesWithPreservation: () => Promise<void>
  
  // Initial checkpoint creation
  createInitialCheckpoints: (firstMessage: string, userMessage: Message, aiResponse: Message) => Promise<{ rootId: string; conversationId: string }>
  
  // Persistence
  saveToStorage: () => Promise<void>
  loadFromStorage: () => Promise<void>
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
  milestones: {},
  consulterStates: {},
  chatInput: '',
  isSendingMessage: false,
  immediateMessages: [], // Initialize empty immediate messages array
  isInitialized: false,
  taskName: 'Task Name'
}

export const useAppStore = create<AppState & AppActions>()(
  subscribeWithSelector((set, get) => ({
    ...initialState,

    getCurrentConsulter: () => {
      const state = get()
      const checkpointId = state.currentCheckpointId || '__exploration__'
      return state.consulterStates[checkpointId] || initialConsulterState
    },

    initializeApp: async () => {
      await get().loadFromStorage()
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

    setChatInput: (input) => {
      set({ chatInput: input })
    },

    setSendingMessage: (isSending) => {
      set({ isSendingMessage: isSending })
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
      
      // Batch update: add message and clear input
      set((state) => ({
        immediateMessages: [...state.immediateMessages, userMessage],
        chatInput: '' // Clear input immediately
      }))

      try {
        if (isFirstMessage) {
          await get().handleFirstMessage(trimmedContent, userMessage)
        } else {
          await get().handleRegularMessage(trimmedContent, checkpointId!, userMessage)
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

    handleFirstMessage: async (content: string, userMessage: Message) => {
      const { serviceAdapter } = await import('@/services')
      try {
            // Step 1: Create root checkpoint
            const rootCheckpoint = await serviceAdapter.createCheckpoint(
              'Starting Point',
              'Initial state of the MemoTree for recording initial thoughts and consultations',
              'normal',
              undefined // no parent
            )
            
            // Step 2: Create conversation checkpoint with root as parent
            const conversationCheckpoint = await serviceAdapter.createCheckpoint(
              'First Conversation',
              content.trim(),
              'normal',
              rootCheckpoint.id
            )
            
            // Step 3: Generate initial milestones to get lineId for conversation checkpoint
            const initialMilestoneResponse = await serviceAdapter.generateMilestones(
              content.trim(),
              undefined, // No parent lineId for first milestone generation
              false, // Not a branch
              conversationCheckpoint.id // Associate with conversation checkpoint
            )
            
            // Store lineId to conversation checkpoint
            if (initialMilestoneResponse.id) {
              conversationCheckpoint.lineId = initialMilestoneResponse.id
            }
            
            // Step 4: Create project start milestone (bind to root checkpoint as it should be)
            const projectStartMilestone: Milestone = {
              id: generateId(),
              title: 'Project Launch',
              description: 'Project officially started with clear objectives',
              status: 'completed', // Mark as completed since we've started
              checkpoints: [rootCheckpoint.id], // Bind to root checkpoint where project starts
              timestamp: new Date(),
              type: 'project-start' // Special type for sorting priority
            }
            
            // Step 5: Add checkpoints and initial milestone to frontend state first (batch update)
            set((currentState) => ({
              checkpoints: {
                ...currentState.checkpoints,
                [rootCheckpoint.id]: {
                  ...rootCheckpoint,
                  messages: [], // Root checkpoint has no messages
                  hasBranchAncestor: false,
                  achievesMilestone: true, // Mark that root checkpoint achieves the project start milestone
                  lineId: initialMilestoneResponse.id || '1' // Hardcode lineId to match first conversation line
                },
                [conversationCheckpoint.id]: {
                  ...conversationCheckpoint,
                  messages: [userMessage], // Add the user message we created earlier
                  hasBranchAncestor: false
                }
              },
              milestones: {
                ...currentState.milestones,
                [projectStartMilestone.id]: projectStartMilestone
              },
              currentCheckpointId: conversationCheckpoint.id,
              immediateMessages: [] // Clear immediate messages since they're now in the checkpoint
            }))
            
            // Then update generated milestones to store (this will merge with existing milestones)
            get().updateMilestonesFromGeneration(initialMilestoneResponse.milestones)
            
            // Step 5: Send message using the real conversation checkpoint ID
            await serviceAdapter.sendChatMessage(
              conversationCheckpoint.id,
              content.trim(),
              () => {}, // Skip user message callback since we already added it
              (aiResponse) => {
                // Add AI response directly to conversation checkpoint
                set((state) => ({
                  checkpoints: {
                    ...state.checkpoints,
                    [conversationCheckpoint.id]: {
                      ...state.checkpoints[conversationCheckpoint.id],
                      messages: [...(state.checkpoints[conversationCheckpoint.id].messages || []), aiResponse]
                    }
                  }
                }))
                get().setSendingMessage(false) // Clear sending state when AI response arrives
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

    handleRegularMessage: async (content: string, checkpointId: string, userMessage: Message) => {
      const { serviceAdapter } = await import('@/services')
      
      // Step 1: Try to generate new checkpoint first to determine final destination
      const checkpointResponse = await serviceAdapter.createCheckpointFromMessage(content, checkpointId)
      
      // Step 2: Determine target checkpoint (new one if AI created it, otherwise current)
      const targetCheckpointId = checkpointResponse.checkpoint ? checkpointResponse.checkpoint.id : checkpointId
      
      // Step 3: If new checkpoint was created, add it to store first
      if (checkpointResponse.checkpoint) {
        get().addCheckpointFromGeneration(checkpointResponse.checkpoint)
        
        // Generate milestone for new checkpoint
        try {
          const newCheckpoint = checkpointResponse.checkpoint
          const isBranch = newCheckpoint.type === 'branch'
          
          const currentState = get()
          const parentCheckpoint = newCheckpoint.parentId ? currentState.checkpoints[newCheckpoint.parentId] : null
          const parentLineId = parentCheckpoint?.lineId
          
          const milestoneResponse = await serviceAdapter.generateMilestones(
            content.trim(), 
            parentLineId,
            isBranch, 
            newCheckpoint.id
          )
          
          if (milestoneResponse.id) {
            set(state => ({
              checkpoints: {
                ...state.checkpoints,
                [newCheckpoint.id]: {
                  ...state.checkpoints[newCheckpoint.id],
                  lineId: milestoneResponse.id
                }
              }
            }))
          }
          
          get().updateMilestonesFromGeneration(milestoneResponse.milestones)
        } catch (error) {
          console.warn('Failed to generate milestones after checkpoint creation:', error)
        }
      }
      
      // Step 4: Send message to final target checkpoint (add messages directly to final destination)
      await serviceAdapter.sendChatMessage(
        targetCheckpointId,
        content,
        (userMessage) => {
          // Add user message directly to final target checkpoint and clear immediate messages
          set((state) => ({
            checkpoints: {
              ...state.checkpoints,
              [targetCheckpointId]: {
                ...state.checkpoints[targetCheckpointId],
                messages: [...(state.checkpoints[targetCheckpointId].messages || []), userMessage]
              }
            },
            immediateMessages: []
          }))
        },
        (aiResponse) => {
          // Add AI response directly to final target checkpoint
          set((state) => ({
            checkpoints: {
              ...state.checkpoints,
              [targetCheckpointId]: {
                ...state.checkpoints[targetCheckpointId],
                messages: [...(state.checkpoints[targetCheckpointId].messages || []), aiResponse]
              }
            }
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
        }
      )
      
      // Step 5: If new checkpoint was created, update parent checkpoint summary
      if (checkpointResponse.checkpoint) {
        const newCheckpoint = checkpointResponse.checkpoint
        const parentCheckpointId = newCheckpoint.parentId
        
        if (parentCheckpointId) {
          // Fire and forget - update parent checkpoint summary 
          await serviceAdapter.updateCheckpointSummary(parentCheckpointId)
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
          get().updateMilestonesFromGeneration(milestoneResponse.milestones)
        } catch (error) {
          console.warn('Failed to generate milestones for branch checkpoint:', error)
          // Continue without failing the branch checkpoint creation
        }
        
        get().recalculateLayout()
        get().saveToStorage()
        
        // Step 5: Update parent checkpoint summary (fire and forget)
        await serviceAdapter.updateCheckpointSummary(parentId)
        
        // Return the real backend ID for message sending
        return backendCheckpoint.id
        
      } catch (error) {
        console.error('❌ Failed to create branch checkpoint:', error)
        return ''
      }
    },

    setCurrentCheckpoint: async (checkpointId) => {
      // Fine-grained sync: only update content, preserve frontend state
      await Promise.all([
        get().syncCheckpointContent(),
        get().syncMilestonesWithPreservation()
      ])
      
      set((state) => {
        const { updatedCheckpoints } = calculateActiveCheckpoints(
          state.checkpoints,
          checkpointId
        )
        
        // Auto-set quote if there's a next checkpoint with messages
        const findNextCheckpoint = (targetId: string): Checkpoint | null => {
          return Object.values(state.checkpoints).find(cp => cp.parentId === targetId) || null
        }
        
        const nextCheckpoint = findNextCheckpoint(checkpointId)
        let updatedConsulterStates = state.consulterStates
        
        if (nextCheckpoint && nextCheckpoint.messages && nextCheckpoint.messages.length > 0) {
          const firstMessage = nextCheckpoint.messages[0]
          if (firstMessage.type === 'user') {
            // Auto-set quote for the new current checkpoint
            const existingConsulter = state.consulterStates[checkpointId]
            updatedConsulterStates = {
              ...state.consulterStates,
              [checkpointId]: {
                ...(existingConsulter || initialConsulterState),
                quote: firstMessage.content,
                quotedCheckpointId: checkpointId
              }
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
        type: milestoneData.type || 'normal' // Default to normal type
      }
      
      set((state) => ({
        milestones: { ...state.milestones, [milestoneId]: milestone }
      }))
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
      const layoutResult = calculateLayout(
        currentState.checkpoints,
        currentState.milestones,
        currentState.currentCheckpointId || undefined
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
      
      // Sort messages by timestamp
      return allMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    },

    updateMilestone: (milestoneId, updates) => {
      set((state) => ({
        milestones: {
          ...state.milestones,
          [milestoneId]: {
            ...state.milestones[milestoneId],
            ...updates
          }
        }
      }))
      get().saveToStorage()
    },

    updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string; type?: string; lineId?: string }>) => {
      const milestonesRecord: Record<string, Milestone> = {}
      
      generatedMilestones.forEach(generated => {
        milestonesRecord[generated._id] = {
          id: generated._id,
          title: generated.title,
          description: generated.description,
          status: (generated.status as 'completed' | 'in_progress' | 'pending') || 'pending',
          checkpoints: generated.checkpoints || [], // Note: backend returns empty array, kept for type compatibility
          timestamp: generated.timestamp ? new Date(generated.timestamp) : new Date(),
          type: (generated.type as 'project-start' | 'normal') || 'normal', // Use backend type or default to normal
          lineId: generated.lineId // Handle lineId field returned by backend
        }
      })
      
      set((state) => ({
        milestones: {
          ...state.milestones,
          ...milestonesRecord
        }
      }))
      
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
      
      set((currentState) => {
        const newState = {
          consulterStates: {
            ...currentState.consulterStates,
            [checkpointId]: {
              ...currentConsulter,
              conversations: [...currentConsulter.conversations, conversation]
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
            conversations: (currentConsulter.conversations || []).map(conv => ({
              ...conv,
              aiIntentions: conv.aiIntentions.map(intention => {
                const globalIntention = intentionsWithRound.find(gi => gi.id === intention.id)
                return globalIntention ? { ...intention, selected: globalIntention.selected } : intention
              })
            }))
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
        const updatedConversations = currentConsulter.conversations.map(conv => ({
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

    setSuggestedExpressionForConversation: (conversationId, expression) => {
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
                ? { ...conv, suggestedExpression: expression, isExpressionAccepted: false }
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
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            round: currentConsulter.round + 1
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
            description: backendCheckpoint?.description || frontendCheckpoint.description
          }
        })
        
        set({ checkpoints: updatedCheckpoints })
        console.log('✅ Checkpoint content synced successfully')
        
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
        
        // Preserve frontend-created milestones (like Project Launch)
        Object.values(state.milestones).forEach(milestone => {
          if (milestone.type === 'project-start' || milestone.id.startsWith('frontend-')) {
            milestonesRecord[milestone.id] = milestone // Keep frontend milestone
          }
        })
        
        // Add/update backend milestones
        backendMilestones.forEach(milestone => {
          milestonesRecord[milestone.id] = milestone
        })
        
        set({ milestones: milestonesRecord })
        console.log('✅ Milestones synced with preservation')
        
      } catch (error) {
        console.error('Failed to sync milestones:', error)
      }
    },

    createInitialCheckpoints: async (firstMessage: string, userMessage: Message, aiResponse: Message) => {
      console.log('createInitialCheckpoints CALLED!')
      try {
        console.log('Creating initial checkpoints...', { firstMessage, userMessage, aiResponse })
        const { serviceAdapter } = await import('@/services')
        
        // Create initial milestone first (so we have the ID for the checkpoint)
        console.log('STARTING MILESTONE CREATION...')
        
        // For now, let's create a simple frontend-only milestone
        const initialMilestone: Milestone = {
          id: generateId(),
          title: 'Project Launch',
          description: 'Project officially started with clear objectives',
          status: 'pending',
          checkpoints: [], // Will add checkpoint id after checkpoint creation
          timestamp: new Date()
        }
        
        console.log('Created initial milestone:', initialMilestone)
        
        // Create root checkpoint with milestone ID
        console.log('Creating root checkpoint with milestone ID...')
        const rootCheckpoint = await serviceAdapter.createCheckpoint(
          'Starting Point',
          'Initial state of the MemoTree for recording initial thoughts and consultations',
          'normal',
          undefined // no parent
        )
        console.log('Root checkpoint created:', rootCheckpoint)
        
        // Now update milestone with checkpoint ID
        initialMilestone.checkpoints = [rootCheckpoint.id]
        console.log('Updated milestone with checkpoint ID:', initialMilestone)
        
        // Migrate virtual consulter state to root checkpoint
        const state = get()
        const virtualConsulterState = state.consulterStates['__initial__']
        if (virtualConsulterState) {
          const newConsulterStates = { ...state.consulterStates }
          newConsulterStates[rootCheckpoint.id] = virtualConsulterState
          delete newConsulterStates['__initial__']
          
          set((currentState) => ({
            consulterStates: newConsulterStates
          }))
        }
        
        // Always create a basic conversation checkpoint for the first message
        // Skip AI analysis for now to ensure it works
        console.log('Creating conversation checkpoint...')
        const conversationCheckpoint = await serviceAdapter.createCheckpoint(
          'First Conversation',
          firstMessage,
          'normal',
          rootCheckpoint.id
        )
        console.log('Conversation checkpoint created:', conversationCheckpoint)
        
        // Messages are already provided as parameters
        
        // Add checkpoints and initial milestone to store
        set((currentState) => ({
          checkpoints: {
            ...currentState.checkpoints,
            [rootCheckpoint.id]: {
              ...rootCheckpoint,
              messages: [], // Root checkpoint has no messages
              hasBranchAncestor: false, // Root checkpoint has no branch ancestry
              achievesMilestone: true // Mark that this checkpoint achieves the initial milestone
            },
            [conversationCheckpoint.id]: {
              ...conversationCheckpoint,
              messages: [userMessage, aiResponse],
              hasBranchAncestor: false // Normal checkpoint from root has no branch ancestry
            }
          },
          milestones: {
            ...currentState.milestones,
            [initialMilestone.id]: initialMilestone
          },
          currentCheckpointId: conversationCheckpoint.id
        }))
        
        // Immediately update active checkpoint states to sync with currentCheckpointId
        const updatedState = get()
        const { updatedCheckpoints } = calculateActiveCheckpoints(
          updatedState.checkpoints,
          conversationCheckpoint.id
        )
        set({ checkpoints: updatedCheckpoints })
        
        get().recalculateLayout()
        get().saveToStorage()
        
        return {
          rootId: rootCheckpoint.id,
          conversationId: conversationCheckpoint.id
        }
        
      } catch (error) {
        console.error('Failed to create initial checkpoints:', error)
        throw error
      }
    },

    saveToStorage: async () => {
      try {
        const state = get()
        await storageManager.saveState({
          currentCheckpointId: state.currentCheckpointId,
          checkpoints: state.checkpoints,
          milestones: state.milestones,
          consulterStates: state.consulterStates,
          chatInput: state.chatInput,
          isSendingMessage: state.isSendingMessage,
          immediateMessages: state.immediateMessages, // Add missing field
          isInitialized: state.isInitialized,
          taskName: state.taskName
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
          set(migratedState)
          // Recalculate layout after loading
          get().recalculateLayout()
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

          set({
            checkpoints: checkpointsRecord,
            milestones: milestonesRecord,
            currentCheckpointId: mostRecentCheckpointId // Set most recent checkpoint as current
          })
        }
      } catch (error) {
        console.error('Failed to load state from storage:', error)
      }
    }
  }))
)

// Auto-save on state changes (selective fields to avoid infinite recursion)
let isAutoSaving = false

useAppStore.subscribe(
  (state) => ({
    checkpoints: state.checkpoints,
    milestones: state.milestones,
    currentCheckpointId: state.currentCheckpointId,
    consulterStates: state.consulterStates,
    taskName: state.taskName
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