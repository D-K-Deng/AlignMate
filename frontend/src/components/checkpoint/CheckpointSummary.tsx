'use client'

import { useAppStore } from '@/stores/appStore'
import { CheckpointSummaryHeader } from './CheckpointSummaryHeader'
import { CheckpointIcon } from './CheckpointIcon'
import { CheckpointDetails } from './CheckpointDetails'
import { CheckpointTaskGoal } from './CheckpointTaskGoal'
import { CheckpointEmptyState } from './CheckpointEmptyState'

export function CheckpointSummary() {
  const { currentCheckpointId, checkpoints } = useAppStore()
  
  const currentCheckpoint = currentCheckpointId ? checkpoints[currentCheckpointId] : null
  const summary = currentCheckpoint?.summary

  return (
    <div className="w-full h-full bg-[#E9E8FF] border border-[#E6E6E6] shadow-[0_0_13.1px_-7px_rgba(0,0,0,0.25)] rounded-[15px] flex flex-col">
      {/* Header - Fixed (52px) */}
      <CheckpointSummaryHeader />

      {currentCheckpoint ? (
        <div className="flex-1 px-[23px] pb-[23px] pt-[10px] flex flex-col min-h-0">
          {/* Checkpoint Icon and Title - Fixed */}
          <div className="flex-shrink-0 mb-2">
            <CheckpointIcon checkpoint={currentCheckpoint} />
          </div>

          {/* Summary Details - Scrollable */}
          <div className="flex-1 min-h-0 mb-2">
            <CheckpointDetails summary={summary} />
          </div>

          {/* Task Goal Section - Fixed (80px) */}
          <div className="flex-shrink-0">
            <CheckpointTaskGoal taskGoal={summary?.taskGoal} />
          </div>
        </div>
      ) : (
        // Empty state
        <CheckpointEmptyState />
      )}
    </div>
  )
}