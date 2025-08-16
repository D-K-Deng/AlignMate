'use client'

import { useRef } from 'react'
import { ChatHeader } from './ChatHeader'
import { ChatMessages } from './ChatMessages'
import { ChatInput } from './ChatInput'

export function ChatPanel() {
  const scrollRef = useRef<HTMLDivElement>(null)

  return (
    <div className="w-full h-full bg-[linear-gradient(to_bottom,white_0%,#F9F5FF_60%,#F2EFFF_100%)] border border-[#E6E6E6] shadow-[0_0_13.7px_rgba(0,0,0,0.25)] rounded-[15px] flex flex-col overflow-hidden">      
      {/* Chat header section */}
      <div className="flex-shrink-0">
        <ChatHeader />
      </div>
      
      {/* Messages area - Use absolute positioning for reliable height */}
      <div className="flex-1 relative">
        <div ref={scrollRef} className="absolute inset-0 overflow-y-auto px-4 pt-4 pb-2">
          <div className="space-y-4">
            <ChatMessages scrollRef={scrollRef} />
          </div>
        </div>
      </div>
      
      {/* Input area - fixed at bottom */}
      <div className="flex-shrink-0">
        <ChatInput />
      </div>
    </div>
  )
}