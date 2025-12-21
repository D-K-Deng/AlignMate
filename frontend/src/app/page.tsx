'use client'

import { useEffect, useState } from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { CheckpointSummary } from '@/components/checkpoint/CheckpointSummary'
import { Consulter } from '@/components/consulter/Consulter'
import { MemoTree } from '@/components/memotree/MemoTree'
import { UserSessionControls } from '@/components/memotree/UserSessionControls'
import { StateBackup } from '@/components/backup'
import { LoginScreen } from '@/components/auth/LoginScreen'
import { MilestoneEditorModal } from '@/components/milestones/MilestoneEditorModal'
import { CheckpointDimensionModal } from '@/components/checkpoint/CheckpointDimensionModal'
import { useAppStore } from '@/stores/appStore'
import { useAuthStore } from '@/stores/authStore'

export default function Home() {
  const { initializeApp, isInitialized } = useAppStore()
  const { isAuthenticated } = useAuthStore((state) => ({
    isAuthenticated: state.isAuthenticated,
  }))
  const [showBackup, setShowBackup] = useState(false)

  useEffect(() => {
    if (isAuthenticated && !isInitialized) {
      initializeApp()
    }
  }, [isAuthenticated, isInitialized, initializeApp])

  if (!isAuthenticated) {
    return <LoginScreen />
  }

  if (!isInitialized) {
    return (
      <main className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-gray-100">
        <div className="font-inter text-lg text-[#4B4B4B]">Loading AlignMate...</div>
      </main>
    )
  }

  return (
    <main className="relative grid h-screen grid-cols-[5fr_3fr_4fr] gap-2 bg-gray-100 p-2">
      {/* Left panel: Chat interface with scrollable messages */}
      <div className="h-full">
        <ChatPanel />
        <UserSessionControls />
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
        {/* <button
          onClick={() => setShowBackup(!showBackup)}
          className="absolute top-1.5 right-2 z-10 p-1 bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow border border-gray-200"
          title="Data Backup & Restore"
        >
          <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3-3m0 0l-3 3m3-3v12" />
          </svg>
        </button> */}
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
      <MilestoneEditorModal />
      <CheckpointDimensionModal />
    </main>
  )
}
