import { openDB, DBSchema, IDBPDatabase } from 'idb'
import { AppState } from '@/types'
import { FrontendBackupData, BackupValidationResult } from '@/components/backup/types'

interface AlignMateDB extends DBSchema {
  appState: {
    key: string
    value: AppState
  }
}

class StorageManager {
  private db: IDBPDatabase<AlignMateDB> | null = null
  private readonly DB_NAME = 'alignmate-db'
  private readonly DB_VERSION = 1
  private readonly STORE_NAME = 'appState'
  private activeKey = 'current'

  async init(): Promise<void> {
    if (this.db) return

    this.db = await openDB<AlignMateDB>(this.DB_NAME, this.DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('appState')
      },
    })
  }

  setActiveUser(username?: string | null): void {
    this.activeKey = username ? `user:${username}` : 'current'
  }

  async saveState(state: AppState): Promise<void> {
    if (!this.db) await this.init()
    
    await this.db!.put(this.STORE_NAME, state, this.activeKey)
  }

  async loadState(): Promise<AppState | null> {
    if (!this.db) await this.init()
    
    return await this.db!.get(this.STORE_NAME, this.activeKey) || null
  }

  async clearState(): Promise<void> {
    if (!this.db) await this.init()
    
    await this.db!.delete(this.STORE_NAME, this.activeKey)
  }

  // Export current state as backup data
  async exportState(): Promise<FrontendBackupData> {
    const currentState = await this.loadState()
    
    if (!currentState) {
      throw new Error('No state data found to export')
    }

    // Convert Date objects to ISO strings for JSON serialization
    const serializableData = this.serializeState(currentState)
    
    const backupData: FrontendBackupData = {
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      appName: 'AlignMate',
      data: serializableData,
      metadata: {
        checkpointsCount: Object.keys(currentState.checkpoints || {}).length,
        milestonesCount: Object.keys(currentState.milestones || {}).length,
        consulterStatesCount: Object.keys(currentState.consulterStates || {}).length,
        exportDate: new Date().toLocaleDateString(),
      }
    }

    return backupData
  }

  // Import and validate backup data
  async importState(backupData: FrontendBackupData): Promise<void> {
    // Validate backup data
    const validation = this.validateBackupData(backupData)
    if (!validation.isValid) {
      throw new Error(validation.error?.message || 'Invalid backup data')
    }

    // Clear existing data
    await this.clearState()

    // Deserialize and restore state
    const restoredState = this.deserializeState(backupData.data)
    
    // Fix milestone lineId issues after import
    const fixedMilestones = { ...restoredState.milestones }
    let milestonesFixed = 0
    
    Object.values(fixedMilestones).forEach(milestone => {
      // Fix missing lineId for non-project-start milestones
      if (!milestone.lineId && milestone.type !== 'project-start') {
        // Assign default lineId based on the first available checkpoint lineId
        const checkpointWithLineId = Object.values(restoredState.checkpoints || {})
          .find(cp => cp.lineId)
        
        milestone.lineId = checkpointWithLineId?.lineId || '1'
        milestonesFixed++
      }
    })
    
    if (milestonesFixed > 0) {
      console.log(`Fixed lineId for ${milestonesFixed} milestones during import`)
      restoredState.milestones = fixedMilestones
    }
    
    // Save restored state
    await this.saveState(restoredState)
  }

  // Serialize state for JSON export (convert Date objects to strings)
  private serializeState(state: AppState): any {
    return JSON.parse(JSON.stringify(state, (key, value) => {
      // Convert Date objects to ISO strings
      if (value instanceof Date) {
        return value.toISOString()
      }
      return value
    }))
  }

  // Deserialize state from JSON import (convert date strings back to Date objects)
  private deserializeState(data: any): AppState {
    return JSON.parse(JSON.stringify(data), (key, value) => {
      // Convert ISO date strings back to Date objects
      if (typeof value === 'string' && key === 'timestamp') {
        const date = new Date(value)
        return isNaN(date.getTime()) ? value : date
      }
      return value
    })
  }

  // Validate backup data structure and version
  private validateBackupData(data: any): BackupValidationResult {
    try {
      // Check basic structure
      if (!data || typeof data !== 'object') {
        return {
          isValid: false,
          error: { code: 'INVALID_FORMAT', message: 'Invalid backup file format' }
        }
      }

      // Check required fields
      const requiredFields = ['version', 'timestamp', 'appName', 'data', 'metadata']
      for (const field of requiredFields) {
        if (!(field in data)) {
          return {
            isValid: false,
            error: { code: 'MISSING_FIELD', message: `Missing required field: ${field}` }
          }
        }
      }

      // Check app name
      if (data.appName !== 'AlignMate') {
        return {
          isValid: false,
          error: { code: 'WRONG_APP', message: 'This backup file is not for AlignMate' }
        }
      }

      // Check version compatibility (for now, accept 1.0.0)
      if (data.version !== '1.0.0') {
        return {
          isValid: false,
          error: { 
            code: 'VERSION_MISMATCH', 
            message: `Unsupported backup version: ${data.version}` 
          }
        }
      }

      // Check data structure
      const requiredDataFields = ['checkpoints', 'milestones', 'consulterStates']
      for (const field of requiredDataFields) {
        if (!(field in data.data) || typeof data.data[field] !== 'object') {
          return {
            isValid: false,
            error: { 
              code: 'INVALID_DATA_STRUCTURE', 
              message: `Invalid or missing data field: ${field}` 
            }
          }
        }
      }

      return { isValid: true }

    } catch (error) {
      return {
        isValid: false,
        error: { 
          code: 'VALIDATION_ERROR', 
          message: 'Failed to validate backup data', 
          details: error 
        }
      }
    }
  }
}

export const storageManager = new StorageManager()
