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
  createBranchCheckpoint: (parentId: string, checkpoint: Omit<Checkpoint, 'id' | 'timestamp' | 'parentId' | 'branchId' | 'isActive' | 'position' | 'messages'>) => string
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
  updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string }>) => void
  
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
  createInitialCheckpoints: (firstMessage: string, aiResponse: Message) => Promise<{ rootId: string; conversationId: string }>
  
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
      const checkpointId = state.currentCheckpointId || '__initial__'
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
      const message: Message = {
        ...messageData,
        id: generateId(),
        timestamp: new Date()
      }
      
      const state = get()
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return
      
      const checkpoint = state.checkpoints[checkpointId]
      if (!checkpoint) return
      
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
      if (!content.trim()) return

      get().setSendingMessage(true)

      try {
        const { serviceAdapter } = await import('@/services')
        
        // Check if this is the first message (no valid checkpoint exists)
        const isFirstMessage = !checkpointId || Object.keys(state.checkpoints).length === 0
        
        if (isFirstMessage) {
          // First message - get AI response and create initial checkpoints
          const response = await serviceAdapter.sendChatMessage(
            '__initial__', // Use virtual ID for first message
            content.trim(),
            () => {}, // We'll handle messages ourselves
            () => {}
          )
          
          // Create initial checkpoints with actual AI response
          await get().createInitialCheckpoints(content.trim(), response.aiResponse)
          
        } else {
          // Regular message sending
          await serviceAdapter.sendChatMessage(
            checkpointId,
            content.trim(),
            (userMessage) => {
              // Add user message to store immediately
              get().addMessage(userMessage)
            },
            (aiResponse) => {
              // Add AI response to store when received
              get().addMessage(aiResponse)
            }
          )
          
          // Generate milestones and create checkpoint based on message content
          try {
            const [milestoneResponse, checkpointResponse] = await Promise.all([
              serviceAdapter.generateMilestones(content.trim()),
              serviceAdapter.createCheckpointFromMessage(content.trim(), checkpointId)
            ])
            
            // Update milestones
            get().updateMilestonesFromGeneration(milestoneResponse.milestones)
            
            // Update checkpoint if AI created one
            if (checkpointResponse.checkpoint) {
              get().addCheckpointFromGeneration(checkpointResponse.checkpoint)
            }
          } catch (error) {
            console.warn('Failed to generate milestones or checkpoint:', error)
            // Fallback to sync if generation fails
            await get().syncAllData()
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
        
        get().recalculateLayout()
        get().saveToStorage()
        
        return checkpoint
      } catch (error) {
        console.error('Failed to create checkpoint:', error)
        throw error
      }
    },

    createBranchCheckpoint: (parentId, checkpointData) => {
      const checkpointId = generateId()
      const parentCheckpoint = get().checkpoints[parentId]
      
      if (!parentCheckpoint) return ''
      
      const checkpoint: Checkpoint = {
        ...checkpointData,
        id: checkpointId,
        timestamp: new Date(),
        parentId,
        type: 'branch', // Set type to 'branch'
        isActive: false,
        position: { x: 0, y: 0 }, // Will be calculated by layout
        messages: [],
        hasBranchAncestor: true // Branch nodes always have branch ancestry
      }
      
      set((state) => ({
        checkpoints: { ...state.checkpoints, [checkpointId]: checkpoint },
        currentCheckpointId: checkpointId
      }))
      
      get().recalculateLayout()
      get().saveToStorage()
      
      return checkpointId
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
        timestamp: new Date()
      }
      
      set((state) => ({
        milestones: { ...state.milestones, [milestoneId]: milestone }
      }))
      get().saveToStorage()
    },


    recalculateLayout: () => {
      const state = get()
      const layoutResult = calculateLayout(
        state.checkpoints,
        state.milestones
      )
      
      const updatedCheckpoints = updateCheckpointPositions(state.checkpoints, layoutResult)
      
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

    updateMilestonesFromGeneration: (generatedMilestones: Array<{ _id: string; title: string; description: string }>) => {
      const milestonesRecord: Record<string, Milestone> = {}
      
      generatedMilestones.forEach(generated => {
        milestonesRecord[generated._id] = {
          id: generated._id,
          title: generated.title,
          description: generated.description,
          status: 'pending',
          checkpoints: [],
          timestamp: new Date()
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
      
      get().recalculateLayout()
      get().saveToStorage()
    },

    setConsulterInput: (input) => {
      const state = get()
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return
      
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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

      const conversation: ConsulterConversation = {
        id: generateId(),
        userQuestion,
        aiIntentions,
        timestamp: new Date()
      }
      
      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            conversations: [...currentConsulter.conversations, conversation]
          }
        }
      }))
    },

    updateAllIntentions: (intentions) => {
      const state = get()
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

      const currentConsulter = state.consulterStates[checkpointId] || initialConsulterState
      
      set((currentState) => ({
        consulterStates: {
          ...currentState.consulterStates,
          [checkpointId]: {
            ...currentConsulter,
            allIntentions: intentions,
            conversations: currentConsulter.conversations.map(conv => ({
              ...conv,
              aiIntentions: conv.aiIntentions.map(intention => {
                const globalIntention = intentions.find(gi => gi.id === intention.id)
                return globalIntention ? { ...intention, selected: globalIntention.selected } : intention
              })
            }))
          }
        }
      }))
    },

    toggleIntentionSelection: (suggestionId) => {
      const state = get()
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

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
      const targetCheckpointId = checkpointId || state.currentCheckpointId
      if (!targetCheckpointId) return
      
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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return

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
      const checkpointId = state.currentCheckpointId
      if (!checkpointId) return
      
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

    createInitialCheckpoints: async (firstMessage: string, aiResponse: Message) => {
      try {
        const { serviceAdapter } = await import('@/services')
        
        // Create empty root checkpoint
        const rootCheckpoint = await serviceAdapter.createCheckpoint(
          'Starting Point',
          'Initial state of the MemoTree for recording initial thoughts and consultations',
          'normal'
        )
        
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
        
        // Create first conversation checkpoint with the message
        const conversationCheckpoint = await serviceAdapter.createCheckpoint(
          '', // Temporary title - will be generated by AI when next checkpoint is created
          firstMessage, // Use first message as temporary description
          'normal',
          rootCheckpoint.id
        )
        
        // Add messages to conversation checkpoint
        const userMessage: Message = {
          id: generateId(),
          type: 'user',
          content: firstMessage,
          timestamp: new Date()
        }
        
        // Add both checkpoints to store
        set((currentState) => ({
          checkpoints: {
            ...currentState.checkpoints,
            [rootCheckpoint.id]: {
              ...rootCheckpoint,
              messages: [], // Root checkpoint has no messages
              hasBranchAncestor: false // Root checkpoint has no branch ancestry
            },
            [conversationCheckpoint.id]: {
              ...conversationCheckpoint,
              messages: [userMessage, aiResponse],
              hasBranchAncestor: false // Normal checkpoint from root has no branch ancestry
            }
          },
          currentCheckpointId: conversationCheckpoint.id
        }))
        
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