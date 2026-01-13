import { create } from 'zustand'
import { generateId } from '@/lib/utils'
import type { GenerateMilestonesResponse } from '@/services/types'

type MilestoneStatus = 'completed' | 'in_progress' | 'pending'
type EditorTrigger = 'passive' | 'active'

type RawMilestone = {
  _id?: string
  id?: string
  title: string
  description?: string
  status?: string
  type?: string
  lineId?: string
}

type EditorItem = {
  key: string
  id?: string
  title: string
  description: string
  status: MilestoneStatus
  type?: string
  isProjectStart: boolean
  isImmutable: boolean
}

interface OpenEditorOptions {
  lineId: string
  trigger: EditorTrigger
  draftId?: string
  checkpointId?: string
  isBranch?: boolean
  initialMilestones?: RawMilestone[]
  onApply?: (response: { id: string; milestones: GenerateMilestonesResponse['milestones'] }) => void | Promise<void>
}

interface MilestoneEditorState {
  isOpen: boolean
  loading: boolean
  saving: boolean
  trigger?: EditorTrigger
  lineId?: string
  draftId?: string
  checkpointId?: string
  isBranch?: boolean
  items: EditorItem[]
  deleteIds: string[]
  error?: string
  onApply?: (response: { id: string; milestones: GenerateMilestonesResponse['milestones'] }) => void | Promise<void>
  openEditor: (options: OpenEditorOptions) => Promise<void> | void
  closeEditor: () => void
  cancelDraft: () => Promise<void>
  updateField: (key: string, field: 'title' | 'description', value: string) => void
  moveItem: (key: string, direction: 'up' | 'down') => void
  insertAfter: (key?: string) => void
  deleteItem: (key: string) => void
  saveChanges: () => Promise<void>
  resetError: () => void
}

const normalizeStatus = (status?: string): MilestoneStatus => {
  if (status === 'completed' || status === 'in_progress' || status === 'pending') {
    return status
  }
  return 'pending'
}

const toEditorItems = (milestones: RawMilestone[]): EditorItem[] => {
  return milestones.map((milestone) => {
    const id = milestone._id || milestone.id
    const status = normalizeStatus(milestone.status)
    const isProjectStart = milestone.type === 'project-start'

    return {
      key: id || `temp-${generateId()}`,
      id,
      title: milestone.title || '',
      description: milestone.description || '',
      status,
      type: milestone.type,
      isProjectStart,
      isImmutable: isProjectStart || status === 'completed'
    }
  })
}

export const useMilestoneEditorStore = create<MilestoneEditorState>((set, get) => ({
  isOpen: false,
  loading: false,
  saving: false,
  trigger: undefined,
  lineId: undefined,
  draftId: undefined,
  items: [],
  deleteIds: [],
  error: undefined,
  onApply: undefined,

  async openEditor({ lineId, trigger, draftId, checkpointId, isBranch, initialMilestones, onApply }: OpenEditorOptions) {
    set({
      isOpen: true,
      loading: !initialMilestones,
      trigger,
      lineId,
      draftId,
      checkpointId,
      isBranch,
      deleteIds: [],
      error: undefined,
      onApply,
      items: initialMilestones ? toEditorItems(initialMilestones) : []
    })
    if (!initialMilestones) {
      try {
        const { serviceAdapter } = await import('@/services')
        const fetched = await serviceAdapter.syncMilestones(lineId)
        const ordered = fetched
        set({
          items: toEditorItems(
            ordered.map((milestone) => ({
              _id: milestone.id,
              title: milestone.title,
              description: milestone.description,
              status: milestone.status,
              type: milestone.type,
              lineId: milestone.lineId
            }))
          ),
          loading: false
        })
      } catch (error) {
        console.error('Failed to load milestones for editor:', error)
        set({
          loading: false,
          error: 'Failed to load milestones for editing.'
        })
      }
    }
  },

  closeEditor() {
    set({
      isOpen: false,
      loading: false,
      saving: false,
      items: [],
      deleteIds: [],
      error: undefined,
      onApply: undefined,
      lineId: undefined,
      draftId: undefined,
      checkpointId: undefined,
      isBranch: undefined,
      trigger: undefined
    })
  },

  async cancelDraft() {
    const { draftId, closeEditor, lineId, checkpointId, isBranch } = get()
    if (!draftId) {
      closeEditor()
      return
    }
    try {
      const { serviceAdapter } = await import('@/services')
      await serviceAdapter.cancelAiSuggested({ draftId })
    } catch (error) {
      console.error('Failed to cancel AI suggested draft:', error)
    } finally {
      if (lineId && checkpointId) {
        try {
          const { serviceAdapter } = await import('@/services')
          await serviceAdapter.generateMilestones('', lineId, false, checkpointId)
        } catch (error) {
          console.error('Failed to rebind milestones after cancel:', error)
        }
      }
      closeEditor()
      if (lineId) {
        try {
          const { useAppStore } = await import('@/stores/appStore')
          await useAppStore.getState().syncMilestonesWithPreservation()
        } catch (error) {
          console.error('Failed to sync milestones after cancel:', error)
        }
      }
    }
  },

  updateField(key, field, value) {
    set((state) => {
      const items = state.items.map((item) => {
        if (item.key !== key || item.isImmutable) return item
        return { ...item, [field]: value }
      })
      return { items }
    })
  },

  moveItem(key, direction) {
    set((state) => {
      const index = state.items.findIndex((item) => item.key === key)
      if (index === -1) return state
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= state.items.length) return state
      const targetItem = state.items[targetIndex]
      if (targetItem.isImmutable || state.items[index].isImmutable) return state
      const newItems = [...state.items]
      const temp = newItems[index]
      newItems[index] = newItems[targetIndex]
      newItems[targetIndex] = temp
      return { items: newItems }
    })
  },

  insertAfter(key) {
    set((state) => {
      const baseIndex = key
        ? state.items.findIndex((item) => item.key === key)
        : state.items.length - 1
      const insertIndex = Math.max(baseIndex, -1)
      const newItem: EditorItem = {
        key: `temp-${generateId()}`,
        title: '',
        description: '',
        status: 'pending',
        type: 'normal',
        isProjectStart: false,
        isImmutable: false
      }
      const items = [...state.items]
      items.splice(insertIndex + 1, 0, newItem)
      return { items }
    })
  },

  deleteItem(key) {
    set((state) => {
      const target = state.items.find((item) => item.key === key)
      if (!target || target.isImmutable) return state
      const nonProjectCount = state.items.filter(item => !item.isProjectStart).length
      if (!target.isProjectStart && nonProjectCount <= 1) {
        return { error: 'At least one milestone (besides Project Launch) must remain.' }
      }
      let deleteIds = state.deleteIds
      if (target.id && !state.deleteIds.includes(target.id)) {
        deleteIds = [...state.deleteIds, target.id]
      }
      const items = state.items.filter((item) => item.key !== key)
      return { items, deleteIds }
    })
  },

  async saveChanges() {
    const { lineId, items, deleteIds, onApply, draftId } = get()
    if (!lineId) return

    set({ saving: true, error: undefined })

    try {
      const { serviceAdapter } = await import('@/services')
      const payloadItems = items
        .filter((item) => !item.isImmutable)
        .map((item) => ({
          _id: item.id,
          title: item.title?.trim() || 'Untitled Milestone',
          description: item.description?.trim() || '',
          type: item.type
        }))

      const response = draftId
        ? await serviceAdapter.applyAiSuggested({
            draftId,
            items: payloadItems,
            deleteIds
          })
        : await serviceAdapter.editMilestones({
            lineId,
            items: payloadItems,
            deleteIds
          })

      if (onApply) {
        await onApply({ id: response.id, milestones: response.milestones })
      }
      set({ saving: false })
      get().closeEditor()
    } catch (error) {
      console.error('Failed to save milestone edits:', error)
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to save changes.'
      })
    }
  },

  resetError() {
    set({ error: undefined })
  }
}))
