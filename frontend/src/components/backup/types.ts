import { AppState, Checkpoint, Milestone, Message, ConsulterState } from '@/types'

export interface FrontendBackupData {
  version: string
  timestamp: string
  appName: string
  data: {
    currentCheckpointId: string | null
    checkpoints: Record<string, Checkpoint>
    milestones: Record<string, Milestone>
    consulterStates: Record<string, ConsulterState>
    chatInput: string
    immediateMessages: Message[]
    isInitialized: boolean
    taskName: string
  }
  metadata: {
    checkpointsCount: number
    milestonesCount: number
    consulterStatesCount: number
    exportDate: string
    fileSize?: string
  }
}

export interface BackupError {
  code: string
  message: string
  details?: any
}

export interface BackupValidationResult {
  isValid: boolean
  error?: BackupError
  warnings?: string[]
}