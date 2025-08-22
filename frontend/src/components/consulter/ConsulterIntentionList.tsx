"use client";

import { IntentionSuggestion } from "@/types";
import { useAppStore } from "@/stores/appStore";

interface ConsulterIntentionListProps {
  suggestions: IntentionSuggestion[];
  currentRound?: number;  // Used to distinguish current round and historical intentions
}

export function ConsulterIntentionList({
  suggestions,
  currentRound,
}: ConsulterIntentionListProps) {
  const { toggleIntentionSelection } = useAppStore();

  if (suggestions.length === 0) {
    return null;
  }

  // Separate current round and historical intentions
  const currentRoundSuggestions = suggestions.filter(s => s.round === currentRound)
  
  // Debug logging
  console.log('ConsulterIntentionList Debug:', {
    allSuggestions: suggestions,
    currentRound,
    currentRoundSuggestions,
    suggestionsWithRounds: suggestions.map(s => ({ id: s.id, content: s.content, round: s.round })),
    // Additional debug info
    matchingRounds: suggestions.filter(s => s.round === currentRound).length,
    uniqueRounds: [...new Set(suggestions.map(s => s.round))].sort()
  })

  return (
    <>
      {/* Advice request text */}
      <div className="text-[#9F9F9F] text-[12px] font-normal pb-[6px]">
        Based on your description, I assume that you want to do:
      </div>

      {/* Current round intentions */}
      {currentRoundSuggestions.length > 0 && (
        <div className="space-y-[6px] mb-4">
          {currentRoundSuggestions.map((suggestion) => (
            <div
              key={suggestion.id}
              className="w-full min-h-[30px] bg-[#EBFFFC] rounded-[15px] flex items-center justify-between px-[10px] py-[4px] text-[12px]"
            >
              <span className="text-[#333] font-medium flex-1 mr-3">
                {suggestion.content}
              </span>
              <div
                className="w-[22px] h-[22px] bg-[#A1EFD8] rounded-full flex items-center justify-center cursor-pointer flex-shrink-0"
                onClick={() => toggleIntentionSelection(suggestion.id)}
              >
                {suggestion.selected && (
                  <span className="text-[#333] text-[14px] font-bold">✓</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

    </>
  );
}
