'use client'

import { useState } from 'react'
import { storageManager } from '@/lib/storage'
import { useAppStore } from '@/stores/appStore'
import { FrontendBackupData } from './types'

interface StateBackupProps {
  className?: string
}

export function StateBackup({ className = '' }: StateBackupProps) {
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [stats, setStats] = useState<{ checkpoints: number; milestones: number; consulterStates: number } | null>(null)
  
  const { loadFromStorage, recalculateLayout } = useAppStore()

  // Generate filename with current timestamp
  const generateFilename = (): string => {
    const now = new Date()
    const timestamp = now.toISOString().slice(0, 19).replace(/[:]/g, '-')
    return `alignmate-backup-${timestamp}.json`
  }

  // Handle export functionality
  const handleExport = async () => {
    try {
      setIsExporting(true)
      setMessage({ type: 'info', text: 'Preparing backup data...' })

      const backupData = await storageManager.exportState()
      
      // Update stats
      setStats({
        checkpoints: backupData.metadata.checkpointsCount,
        milestones: backupData.metadata.milestonesCount,
        consulterStates: backupData.metadata.consulterStatesCount
      })

      // Create and download file
      const jsonString = JSON.stringify(backupData, null, 2)
      const blob = new Blob([jsonString], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      
      const link = document.createElement('a')
      link.href = url
      link.download = generateFilename()
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      
      URL.revokeObjectURL(url)
      
      setMessage({ 
        type: 'success', 
        text: `Backup exported successfully! File size: ${(blob.size / 1024).toFixed(1)} KB` 
      })

    } catch (error) {
      console.error('Export failed:', error)
      setMessage({ 
        type: 'error', 
        text: error instanceof Error ? error.message : 'Export failed' 
      })
    } finally {
      setIsExporting(false)
    }
  }

  // Handle import functionality
  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      setIsImporting(true)
      setMessage({ type: 'info', text: 'Reading backup file...' })

      // Read file content
      const fileContent = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (e) => resolve(e.target?.result as string)
        reader.onerror = () => reject(new Error('Failed to read file'))
        reader.readAsText(file)
      })

      // Parse JSON
      let backupData: FrontendBackupData
      try {
        backupData = JSON.parse(fileContent)
      } catch (error) {
        throw new Error('Invalid JSON format')
      }

      setMessage({ type: 'info', text: 'Validating backup data...' })

      // Import data through storage manager (includes validation)
      await storageManager.importState(backupData)

      setMessage({ type: 'info', text: 'Restoring application state...' })

      // Reload state from storage and recalculate layout
      await loadFromStorage()
      recalculateLayout()

      // Update stats
      setStats({
        checkpoints: backupData.metadata.checkpointsCount,
        milestones: backupData.metadata.milestonesCount,
        consulterStates: backupData.metadata.consulterStatesCount
      })

      // Verify milestone restoration
      const currentState = useAppStore.getState()
      const restoredMilestonesCount = Object.keys(currentState.milestones).length
      const expectedMilestonesCount = backupData.metadata.milestonesCount
      
      let successMessage = `Backup imported successfully! Restored ${backupData.metadata.checkpointsCount} checkpoints, ${restoredMilestonesCount} milestones.`
      
      if (restoredMilestonesCount < expectedMilestonesCount) {
        successMessage += ` Note: ${expectedMilestonesCount - restoredMilestonesCount} milestones may have lineId issues that were auto-fixed.`
      }

      setMessage({ 
        type: 'success', 
        text: successMessage
      })

    } catch (error) {
      console.error('Import failed:', error)
      setMessage({ 
        type: 'error', 
        text: error instanceof Error ? error.message : 'Import failed' 
      })
    } finally {
      setIsImporting(false)
      // Clear file input
      event.target.value = ''
    }
  }

  // Clear message after delay
  const clearMessage = () => {
    setTimeout(() => setMessage(null), 5000)
  }

  if (message && message.type !== 'info') {
    clearMessage()
  }

  return (
    <div className={`p-6 bg-white rounded-lg shadow-sm border border-gray-200 ${className}`}>
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-gray-900 mb-2">
          Data Backup & Restore
        </h3>
        <p className="text-sm text-gray-600">
          Export your current app state to a JSON file or restore from a backup file.
        </p>
      </div>

      {/* Action buttons */}
      <div className="flex flex-col sm:flex-row gap-4 mb-4">
        <button
          onClick={handleExport}
          disabled={isExporting || isImporting}
          className="flex items-center justify-center px-4 py-2 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
        >
          {isExporting ? (
            <>
              <svg className="animate-spin -ml-1 mr-3 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Exporting...
            </>
          ) : (
            <>
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
              </svg>
              Export Backup
            </>
          )}
        </button>

        <label className="flex items-center justify-center px-4 py-2 bg-green-600 text-white font-medium rounded-md hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors cursor-pointer">
          {isImporting ? (
            <>
              <svg className="animate-spin -ml-1 mr-3 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Importing...
            </>
          ) : (
            <>
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
              </svg>
              Import Backup
            </>
          )}
          <input
            type="file"
            accept=".json"
            onChange={handleImport}
            disabled={isExporting || isImporting}
            className="hidden"
          />
        </label>
      </div>

      {/* Status messages */}
      {message && (
        <div className={`p-3 rounded-md mb-4 ${
          message.type === 'success' ? 'bg-green-50 text-green-800 border border-green-200' :
          message.type === 'error' ? 'bg-red-50 text-red-800 border border-red-200' :
          'bg-blue-50 text-blue-800 border border-blue-200'
        }`}>
          <div className="flex items-center">
            {message.type === 'success' && (
              <svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            )}
            {message.type === 'error' && (
              <svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            )}
            {message.type === 'info' && (
              <svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
            )}
            <span className="text-sm font-medium">{message.text}</span>
          </div>
        </div>
      )}

      {/* Data statistics */}
      {stats && (
        <div className="bg-gray-50 rounded-md p-3">
          <h4 className="text-sm font-medium text-gray-900 mb-2">Data Statistics</h4>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-lg font-bold text-blue-600">{stats.checkpoints}</div>
              <div className="text-xs text-gray-600">Checkpoints</div>
            </div>
            <div>
              <div className="text-lg font-bold text-green-600">{stats.milestones}</div>
              <div className="text-xs text-gray-600">Milestones</div>
            </div>
            <div>
              <div className="text-lg font-bold text-purple-600">{stats.consulterStates}</div>
              <div className="text-xs text-gray-600">Consulter States</div>
            </div>
          </div>
        </div>
      )}

      {/* Usage instructions */}
      <div className="mt-4 text-xs text-gray-500 bg-gray-50 rounded p-3">
        <p><strong>Note:</strong> This backup only includes frontend UI state (checkpoints layout, consulter conversations, etc.).</p>
      </div>
    </div>
  )
}