'use client'

import { useEffect } from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { CheckpointSummary } from '@/components/checkpoint/CheckpointSummary'
import { Consulter } from '@/components/consulter/Consulter'
import { MemoTree } from '@/components/memotree/MemoTree'
import { useAppStore } from '@/stores/appStore'

export default function Home() {
  const { initializeApp, isInitialized } = useAppStore()

  useEffect(() => {
    initializeApp()
  }, [initializeApp])

  if (!isInitialized) {
    return (
      <main className="relative w-screen h-screen bg-gray-100 overflow-hidden flex items-center justify-center">
        <div className="text-[#4B4B4B] font-inter text-lg">Loading AlignMate...</div>
      </main>
    )
  }

  return (
    <main className="h-screen bg-gray-100 p-2 grid grid-cols-[1fr_320px_420px] gap-2">
      {/* Left panel: Chat interface with scrollable messages */}
      <div className="h-full">
        <ChatPanel />
      </div>
      
      {/* Middle panel: Checkpoint summary and consulter interface */}
      <div className="h-full grid grid-rows-[300px_1fr] gap-2 overflow-hidden">
        {/* Top section: Checkpoint summary with fixed height */}
        <div>
          <CheckpointSummary />
        </div>
        
        {/* Bottom section: Consulter with flexible height and scrollable content */}
        <div className="min-h-0 overflow-hidden">
          <Consulter />
        </div>
      </div>
      
      {/* Right panel: Interactive tree visualization */}
      <div className="h-full">
        <MemoTree />
      </div>
    </main>
  )
}