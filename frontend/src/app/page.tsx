'use client'

import { useEffect, useState } from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { CheckpointSummary } from '@/components/checkpoint/CheckpointSummary'
import { Consulter } from '@/components/consulter/Consulter'
import { MemoTree } from '@/components/memotree/MemoTree'
import { StateBackup } from '@/components/backup'
import { useAppStore } from '@/stores/appStore'

export default function Home() {
  const { initializeApp, isInitialized } = useAppStore()
  const [showBackup, setShowBackup] = useState(false)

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
    <main className="h-screen bg-gray-100 p-2 grid grid-cols-[1fr_320px_420px] gap-2 relative">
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
      <div className="h-full relative">
        <MemoTree />
        
        {/* Backup toggle button */}
        <button
          onClick={() => setShowBackup(!showBackup)}
          className="absolute top-2 right-2 z-10 p-2 bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow border border-gray-200"
          title="Data Backup & Restore"
        >
          <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3-3m0 0l-3 3m3-3v12" />
          </svg>
        </button>
      </div>

      {/* Backup panel overlay */}
      {showBackup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="relative max-w-md w-full mx-4">
            <button
              onClick={() => setShowBackup(false)}
              className="absolute top-2 right-2 z-10 p-1 text-gray-400 hover:text-gray-600"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <StateBackup />
          </div>
        </div>
      )}
    </main>
  )
}