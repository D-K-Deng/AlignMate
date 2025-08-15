'use client'

import { useState } from 'react'
import { IntentionSuggestion } from '@/types'
import { useAppStore } from '@/stores/appStore'

interface ConsulterHistoryIntentionsProps {
  currentRound: number
}

export function ConsulterHistoryIntentions({ currentRound }: ConsulterHistoryIntentionsProps) {
  const { getCurrentConsulter, toggleIntentionSelection } = useAppStore()
  const consulter = getCurrentConsulter()
  const [showAllHistory, setShowAllHistory] = useState(false)

  // Get historical round intentions (excluding current round)
  const historyIntentions = consulter.allIntentions.filter(
    intention => intention.round && intention.round < currentRound
  )

  // Selected historical intentions
  const selectedHistory = historyIntentions.filter(intention => intention.selected)
  
  // Unselected historical intentions
  const unselectedHistory = historyIntentions.filter(intention => !intention.selected)

  if (selectedHistory.length === 0 && !showAllHistory) {
    return null
  }

  return (
    <div className="mt-4 space-y-3">
      {/* Selected historical intentions */}
      {selectedHistory.length > 0 && (
        <div>
          <div className="text-[#9F9F9F] text-[10px] font-normal mb-2">
            Selected Historical Intentions
          </div>
          <div className="space-y-[6px]">
            {selectedHistory.map((intention) => (
              <div
                key={intention.id}
                className="w-full min-h-[30px] bg-[#E8F5E8] border border-[#4CAF50] shadow-[0_0_8px_-3px_rgba(48,48,48,0.15)] rounded-[12px] flex items-center justify-between px-[10px] py-[4px] text-[11px]"
              >
                <div className="flex-1 mr-3">
                  <span className="text-[#333] font-medium">{intention.content}</span>
                </div>
                <button
                  onClick={() => toggleIntentionSelection(intention.id)}
                  className="w-[18px] h-[18px] bg-[#4CAF50] rounded-full flex items-center justify-center cursor-pointer flex-shrink-0 hover:bg-[#45a049] transition-colors"
                >
                  <span className="text-white text-[10px] font-bold">✓</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Expand/collapse button */}
      {unselectedHistory.length > 0 && (
        <button
          onClick={() => setShowAllHistory(!showAllHistory)}
          className="text-[#29FEDE] text-[11px] font-medium hover:underline"
        >
          {showAllHistory ? 'Hide history options' : `View more history options (${unselectedHistory.length})`}
        </button>
      )}

      {/* Unselected historical intentions */}
      {showAllHistory && unselectedHistory.length > 0 && (
        <div>
          <div className="text-[#9F9F9F] text-[10px] font-normal mb-2">
            Other history options
          </div>
          <div className="space-y-[6px]">
            {unselectedHistory.map((intention) => (
              <div
                key={intention.id}
                className="w-full min-h-[30px] bg-[#F5F5F5] border border-[#E0E0E0] shadow-[0_0_8px_-3px_rgba(48,48,48,0.1)] rounded-[12px] flex items-center justify-between px-[10px] py-[4px] text-[11px]"
              >
                <div className="flex-1 mr-3">
                  <span className="text-[#666] font-medium">{intention.content}</span>
                </div>
                <div
                  onClick={() => toggleIntentionSelection(intention.id)}
                  className="w-[18px] h-[18px] bg-[#E0E0E0] rounded-full flex items-center justify-center cursor-pointer flex-shrink-0 hover:bg-[#D0D0D0] transition-colors"
                >
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}