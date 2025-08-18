'use client'

import { useRef, useEffect, useState } from 'react'

interface ConsulterNewQuestionInputProps {
  value: string
  onChange: (value: string) => void
  onAskForAdvice: () => void
  isGenerating: boolean
  isAskingForAdvice: boolean  // Separate state for Ask for Advice
  generateButton?: React.ReactNode
}

export function ConsulterNewQuestionInput({ 
  value, 
  onChange, 
  onAskForAdvice, 
  isGenerating,
  isAskingForAdvice,
  generateButton
}: ConsulterNewQuestionInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [isComposing, setIsComposing] = useState(false)

  // Auto-resize textarea based on content
  useEffect(() => {
    const textarea = textareaRef.current
    if (textarea) {
      // Reset height to auto first to get accurate scrollHeight
      textarea.style.height = 'auto'
      // Set height based on content, with min height of 32px and max height limit
      const newHeight = Math.min(Math.max(textarea.scrollHeight, 32), 100)
      textarea.style.height = newHeight + 'px'
    }
  }, [value])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !isComposing) {
      e.preventDefault()
      if (!isAskingForAdvice && value.trim()) {
        onAskForAdvice()
      }
    }
  }

  const handleCompositionStart = () => {
    setIsComposing(true)
  }

  const handleCompositionEnd = () => {
    setIsComposing(false)
  }

  return (
    <div>
      <div className="w-full bg-white shadow-inner rounded-[10px] p-[8px]">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
          placeholder="Ask anything"
          className="w-full min-h-[16px] text-[12px] text-[#333] placeholder:text-[#9F9F9F] placeholder:italic bg-transparent border-none outline-none resize-none overflow-y-auto"
          rows={1}
        />
      </div>
      <div className="mt-4 flex justify-center gap-3">
        <button
          onClick={onAskForAdvice}
          disabled={!value.trim() || isAskingForAdvice}
          className="w-[138px] h-[23px] bg-gradient-to-r from-[#29FEDE] via-[#95E8C3] to-[#B2F9F9] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] rounded-[15px] text-white text-[12px] hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {isAskingForAdvice ? 'Asking...' : 'Ask for Advice'}
        </button>
        {generateButton}
      </div>
    </div>
  )
}