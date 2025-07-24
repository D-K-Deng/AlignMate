'use client'

import { IntentionSuggestion as IntentionSuggestionType } from '@/types'
import { useAppStore } from '@/stores/appStore'

interface IntentionSuggestionProps {
  suggestion: IntentionSuggestionType
}

export function IntentionSuggestion({ suggestion }: IntentionSuggestionProps) {
  const { toggleIntentionSelection } = useAppStore()

  return (
    <div className="w-[298px] h-[30px] bg-[#EBFFFC] border border-[#29FEDE] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] rounded-[15px] flex items-center justify-between px-[16px] text-[12px]">
      <span className="text-[#333] font-medium">{suggestion.content}</span>
      <input
        type="checkbox"
        checked={suggestion.selected}
        onChange={() => toggleIntentionSelection(suggestion.id)}
        className="w-[22px] h-[22px] bg-[#A1EFD8] rounded-full cursor-pointer"
      />
    </div>
  )
}