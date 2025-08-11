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
  addMessage: (message: Omit<Message, 'id' | 'timestamp'>) => void
  sendMessage: (content: string) => Promise<void>
  
  // Checkpoint actions
  createCheckpoint: (checkpoint: Omit<Checkpoint, 'id' | 'timestamp'>) => void
  createCheckpointAsync: (title: string, description: string, type?: 'normal' | 'branch', parentId?: string, milestoneId?: string) => Promise<Checkpoint>
  createBranchCheckpoint: (parentId: string, checkpoint: Omit<Checkpoint, 'id' | 'timestamp' | 'parentId' | 'branchId' | 'isActive' | 'position' | 'messages'>) => Promise<string>
  setCurrentCheckpoint: (checkpointId: string) => Promise<void>
  updateCheckpointSummary: (checkpointId: string, summary: Partial<Checkpoint['summary']>) => void
  addCheckpointFromGeneration: (checkpoint: Checkpoint) => void
  recalculateLayout: () => void
  getAggregatedMessages: (checkpointId: string) => Message[]
  
  // Chat actions
  setChatInput: (input: string) => void
  setSendingMessage: (isSending: boolean) => void
  
  // Milestone actions
  createMilestone: (milestone: Omit<Milestone, 'id' | 'timestamp'>) => void
  updateMilestone: (milestoneId: string, updates: Partial<Milestone>) => void
  updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string }>) => void
  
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
  syncAllData: () => Promise<void>
  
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
  round: 1
}

const initialState: AppState = {
  currentCheckpointId: null,
  checkpoints: {},
  milestones: {},
  consulterStates: {},
  chatInput: '',
  isSendingMessage: false,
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
      set({ isInitialized: true })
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

    addMessage: (messageData) => {
      console.log('addMessage called with:', messageData)
      
      // Check if messageData is already a complete Message (from service layer) or needs id/timestamp
      const message: Message = (messageData as any).id && (messageData as any).timestamp ? {
        ...(messageData as Message)
      } : {
        ...messageData,
        id: generateId(),
        timestamp: new Date()
      }
      
      const state = get()
      const checkpointId = state.currentCheckpointId
      console.log('Current checkpointId:', checkpointId)
      
      if (!checkpointId) {
        console.log('No checkpointId, returning')
        return
      }
      
      const checkpoint = state.checkpoints[checkpointId]
      console.log('Found checkpoint:', checkpoint)
      
      if (!checkpoint) {
        console.log('No checkpoint found, returning')
        return
      }
      
      // Add message to current checkpoint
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
      const state = get()
      const checkpointId = state.currentCheckpointId
      
      if (!content.trim()) {
        return
      }

      get().setSendingMessage(true)
      
      // Immediately add user message to chat for better UX
      const userMessage: Message = {
        id: generateId(),
        type: 'user',
        content: content.trim(),
        timestamp: new Date()
      }
      
      // Add user message immediately if we have a valid checkpoint (not first message)
      if (checkpointId && Object.keys(state.checkpoints).length > 0) {
        get().addMessage(userMessage)
      }

      try {
        const { serviceAdapter } = await import('@/services')
        
        // Check if this is the first message (no valid checkpoint exists)
        const isFirstMessage = !checkpointId || Object.keys(state.checkpoints).length === 0
        
        if (isFirstMessage) {
          // First message - create initial checkpoints first, then send message with correct ID
          try {
            // Step 1: Create root checkpoint
            console.log('Creating root checkpoint...')
            const rootCheckpoint = await serviceAdapter.createCheckpoint(
              'Starting Point',
              'Initial state of the MemoTree for recording initial thoughts and consultations',
              'normal',
              undefined, // no parent
              undefined // no milestone ID yet
            )
            
            // Step 2: Create conversation checkpoint with root as parent
            const conversationCheckpoint = await serviceAdapter.createCheckpoint(
              'First Conversation',
              content.trim(),
              'normal',
              rootCheckpoint.id
            )
            
            // Step 3: Create project start milestone (bind to root checkpoint as it should be)
            const projectStartMilestone: Milestone = {
              id: generateId(),
              title: 'Project Launch',
              description: 'Project officially started with clear objectives',
              status: 'completed', // Mark as completed since we've started
              checkpoints: [rootCheckpoint.id], // Bind to root checkpoint where project starts
              timestamp: new Date(),
              type: 'project-start' // Special type for sorting priority
            }
            
            // Step 4: Add checkpoints and initial milestone to frontend state
            set((currentState) => ({
              checkpoints: {
                ...currentState.checkpoints,
                [rootCheckpoint.id]: {
                  ...rootCheckpoint,
                  messages: [], // Root checkpoint has no messages
                  hasBranchAncestor: false,
                  milestoneId: projectStartMilestone.id, // Connect milestone to root checkpoint as it should be
                  achievesMilestone: true // Mark that root checkpoint achieves the project start milestone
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
              currentCheckpointId: conversationCheckpoint.id
            }))
            
            // Step 5: Send message using the real conversation checkpoint ID
            await serviceAdapter.sendChatMessage(
              conversationCheckpoint.id,
              content.trim(),
              () => {}, // Skip user message callback since we already added it
              (aiResponse) => {
                get().addMessage(aiResponse)
                get().setSendingMessage(false) // Clear sending state when AI response arrives
              }
            )
            
            // Step 6: Migrate exploration consulter state to conversation checkpoint
            const state = get()
            const explorationConsulterState = state.consulterStates['__exploration__']
            if (explorationConsulterState) {
              console.log('Migrating exploration consulter state to conversation checkpoint')
              const newConsulterStates = { ...state.consulterStates }
              newConsulterStates[conversationCheckpoint.id] = explorationConsulterState
              delete newConsulterStates['__exploration__']
              
              set((currentState) => ({
                consulterStates: newConsulterStates
              }))
            }
            
            // Step 7: Recalculate layout and save
            get().recalculateLayout()
            
            console.log('Created initial checkpoints:', { 
              rootId: rootCheckpoint.id, 
              conversationId: conversationCheckpoint.id 
            })
            
          } catch (error) {
            console.error('Failed to handle first message:', error)
            throw error
          }
        } else {
          // Regular message sending - skip user message callback since we already added it immediately
          await serviceAdapter.sendChatMessage(
            checkpointId,
            content.trim(),
            () => {}, // Skip user message callback since we already added it immediately above
            (aiResponse) => {
              get().addMessage(aiResponse)
              get().setSendingMessage(false) // Clear sending state when AI response arrives
              
              // Ensure current checkpoint is properly activated and milestone positions are updated
              const currentState = get()
              if (currentState.currentCheckpointId) {
                const { updatedCheckpoints } = calculateActiveCheckpoints(
                  currentState.checkpoints,
                  currentState.currentCheckpointId
                )
                set({ checkpoints: updatedCheckpoints })
                get().recalculateLayout()
              }
            }
          )
        }
        
        // Generate milestones based on message content (for all messages)
        try {
          console.log('Generating milestones for message:', content.trim())
          const milestoneResponse = await serviceAdapter.generateMilestones(content.trim())
          console.log('Milestone generation response:', milestoneResponse)
          
          // Update milestones
          get().updateMilestonesFromGeneration(milestoneResponse.milestones)
          console.log('Updated milestones in store, count:', milestoneResponse.milestones.length)
        } catch (error) {
          console.warn('Failed to generate milestones:', error)
          // Continue without failing the entire message send
        }
        
        // Generate additional checkpoints based on message content (if not first message)
        if (checkpointId && !isFirstMessage) {
          try {
            const checkpointResponse = await serviceAdapter.createCheckpointFromMessage(content.trim(), checkpointId)
            
            // Update checkpoint if AI created one
            if (checkpointResponse.checkpoint) {
              get().addCheckpointFromGeneration(checkpointResponse.checkpoint)
            }
          } catch (error) {
            console.warn('Failed to create checkpoint from message:', error)
            // Continue without failing the entire message send
          }
        }
        
      } catch (error) {
        console.error('Failed to send message:', error)
        // TODO: Add proper error handling UI
      } finally {
        get().setSendingMessage(false)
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

    createCheckpointAsync: async (title: string, description: string, type: 'normal' | 'branch' = 'normal', parentId?: string, milestoneId?: string) => {
      try {
        const { serviceAdapter } = await import('@/services')
        
        // Create checkpoint through service layer based on type
        const checkpoint = type === 'branch' && parentId
          ? await serviceAdapter.createBranchCheckpoint(parentId, description) // Use description as message for branch
          : await serviceAdapter.createCheckpoint(title, description, 'normal', parentId, milestoneId)
        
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
        
        get().recalculateLayout()
        get().saveToStorage()
        
        // Return the real backend ID for message sending
        return backendCheckpoint.id
        
      } catch (error) {
        console.error('❌ Failed to create branch checkpoint:', error)
        return ''
      }
    },

    setCurrentCheckpoint: async (checkpointId) => {
      // Skip sync when no backend is available (temporary solution)
      // TODO: Re-enable when backend is ready
      // await get().syncAllData()
      
      const state = get()
      const { updatedCheckpoints } = calculateActiveCheckpoints(
        state.checkpoints,
        checkpointId
      )
      
      // Auto-set quote if there's a next checkpoint with messages
      const findNextCheckpoint = (targetId: string): Checkpoint | null => {
        return Object.values(state.checkpoints).find(cp => cp.parentId === targetId) || null
      }
      
      const nextCheckpoint = findNextCheckpoint(checkpointId)
      if (nextCheckpoint && nextCheckpoint.messages && nextCheckpoint.messages.length > 0) {
        const firstMessage = nextCheckpoint.messages[0]
        if (firstMessage.type === 'user') {
          // Auto-set quote for the new current checkpoint
          get().setConsulterQuote(firstMessage.content, checkpointId)
        }
      } else {
        // Clear quote if no next checkpoint
        get().setConsulterQuote(null, checkpointId)
      }
      
      set({ 
        currentCheckpointId: checkpointId,
        checkpoints: updatedCheckpoints
      })
    },

    updateCheckpointSummary: (checkpointId, summaryUpdates) => {
      set((state) => ({
        checkpoints: {
          ...state.checkpoints,
          [checkpointId]: {
            ...state.checkpoints[checkpointId],
            summary: {
              ...(state.checkpoints[checkpointId].summary || {}),
              ...summaryUpdates
            }
          }
        }
      }))
      get().saveToStorage()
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
        currentState.milestones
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
      
      // Collect all messages from checkpoints in the path
      const allMessages: Message[] = []
      
      checkpointPath.forEach(cpId => {
        const cp = state.checkpoints[cpId]
        if (cp && cp.messages) {
          allMessages.push(...cp.messages)
        }
      })

      // Find next checkpoint (child of target checkpoint) for backtrack display
      const findNextCheckpoint = (targetId: string): Checkpoint | null => {
        return Object.values(state.checkpoints).find(cp => cp.parentId === targetId) || null
      }

      const nextCheckpoint = findNextCheckpoint(checkpointId)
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

    updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string; status?: string; checkpoints?: string[]; timestamp?: string; type?: string }>) => {
      const milestonesRecord: Record<string, Milestone> = {}
      
      generatedMilestones.forEach(generated => {
        milestonesRecord[generated._id] = {
          id: generated._id,
          title: generated.title,
          description: generated.description,
          status: (generated.status as 'completed' | 'in_progress' | 'pending') || 'pending',
          checkpoints: generated.checkpoints || [],
          timestamp: generated.timestamp ? new Date(generated.timestamp) : new Date(),
          type: (generated.type as 'project-start' | 'normal') || 'normal' // Use backend type or default to normal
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
            conversations: currentConsulter.conversations.map(conv => ({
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

    syncAllData: async () => {
      try {
        const { serviceAdapter } = await import('@/services')
        const { checkpoints, milestones } = await serviceAdapter.loadInitialData()
        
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
          undefined, // no parent
          initialMilestone.id // set milestone ID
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

// Auto-save on state changes
useAppStore.subscribe(
  (state) => state,
  () => {
    useAppStore.getState().saveToStorage()
  },
  { fireImmediately: false }
)