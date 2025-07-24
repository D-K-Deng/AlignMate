'use client'

interface ConsulterGenerateButtonProps {
  onGenerate: () => void
  isGenerating: boolean
  hasSelectedIntentions: boolean
}

export function ConsulterGenerateButton({ 
  onGenerate, 
  isGenerating, 
  hasSelectedIntentions 
}: ConsulterGenerateButtonProps) {
  if (!hasSelectedIntentions) {
    return null
  }

  return (
    <div className="flex justify-center">
      <button
        onClick={onGenerate}
        disabled={isGenerating}
        className="w-[118px] h-[23px] bg-gradient-to-r from-[#29FEDE] via-[#95E8C3] to-[#B2F9F9] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] rounded-[15px] text-white text-[14px] font-normal hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        Generate
      </button>
    </div>
  )
}