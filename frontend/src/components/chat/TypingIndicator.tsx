'use client'

interface TypingIndicatorProps {
  className?: string
}

export function TypingIndicator({ className = "" }: TypingIndicatorProps) {
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      {/* Avatar */}
      <div className="w-[30px] h-[30px] bg-[#D9D9D9] rounded-full flex-shrink-0" />
      
      {/* Typing Bubble */}
      <div className="max-w-[514px] min-h-[40px] rounded-[10px] flex items-center px-3 py-2 bg-white shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)]">
        <div className="flex space-x-1">
          <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
          <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
          <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
        </div>
      </div>
    </div>
  )
}