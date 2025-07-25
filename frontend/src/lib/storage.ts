import { openDB, DBSchema, IDBPDatabase } from 'idb'
import { AppState } from '@/types'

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

  async init(): Promise<void> {
    if (this.db) return

    this.db = await openDB<AlignMateDB>(this.DB_NAME, this.DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('appState')
      },
    })
  }

  async saveState(state: AppState): Promise<void> {
    if (!this.db) await this.init()
    
    await this.db!.put('appState', state, 'current')
  }

  async loadState(): Promise<AppState | null> {
    if (!this.db) await this.init()
    
    return await this.db!.get('appState', 'current') || null
  }

  async clearState(): Promise<void> {
    if (!this.db) await this.init()
    
    await this.db!.clear('appState')
  }
}

export const storageManager = new StorageManager()