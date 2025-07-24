'use client'


interface ConsulterSuggestedExpressionProps {
  expression: string
  isAccepted: boolean
  onAccept: () => void
}

export function ConsulterSuggestedExpression({ 
  expression, 
  isAccepted,
  onAccept 
}: ConsulterSuggestedExpressionProps) {

  if (!expression) {
    return null
  }

  const handleAccept = () => {
    onAccept()
  }

  return (
    <div className="space-y-3">
      <div className="text-[#9F9F9F] text-[12px] font-normal">I think you can try entering it this way:</div>
      <div className="w-full min-h-[69px] border border-[#9A7BFF] bg-white bg-opacity-20 rounded-[10px] p-[8px] text-[12px] text-[#333] italic">
        {expression}
      </div>
      <div className="flex items-center justify-center gap-3">
        {isAccepted && (
          <>
            <div className="text-white bg-green-500 rounded-full w-6 h-6 flex items-center justify-center text-xs">✓</div>
            <span className="text-[#9A7BFF] bg-[#E8E4FF] px-3 py-1 rounded-full text-[12px] ">Copied to Chat Panel</span>
          </>
        )}
        {!isAccepted && (
          <button
            onClick={handleAccept}
            className="w-[120px] h-[23px] bg-gradient-to-r from-[#7029FE] via-[#5E2DE9] to-[#3B67D5] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] text-white text-[12px] rounded-[15px] hover:opacity-90 transition-opacity"
          >
            Accept as Input
          </button>
        )}
      </div>
    </div>
  )
}