'use client'

import { CheckpointSummary } from '@/types'

interface CheckpointDetailsProps {
  summary?: CheckpointSummary
}

export function CheckpointDetails({ summary }: CheckpointDetailsProps) {
  if (!summary) {
    return null
  }

  return (
    <div className="h-full font-inter text-[12px] text-[#424242] leading-[12px] space-y-2 overflow-y-auto">
      <div>
        <span className="font-bold">Current Milestone:</span> {summary.currentMilestone}
      </div>
      <div>
        <span className="font-bold">User intent:</span> {summary.userIntent}
      </div>
      <div>
        <span className="font-bold">Key discussions:</span> {summary.keyDiscussions?.join(', ')}
      </div>
      <div>
        <span className="font-bold">Obstacle:</span> {summary.obstacle}
      </div>
      <div>
        <span className="font-bold">Expected User Input:</span> {summary.expectedUserInput}
      </div>
      <div>
        <span className="font-bold">Next Step:</span> {summary.nextStepRecommendation}
      </div>
    </div>
  )
}