'use client'

import { useEffect, useState } from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { CheckpointSummary } from '@/components/checkpoint/CheckpointSummary'
import { Consulter } from '@/components/consulter/Consulter'
import { MemoTree } from '@/components/memotree/MemoTree'
import { UserSessionControls } from '@/components/memotree/UserSessionControls'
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
  const [showOverlay, setShowOverlay] = useState(false)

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
    <main className="relative grid h-screen grid-cols-[5fr_8fr] gap-2 bg-gray-100 p-2">
      {/* Left panel: Chat interface with scrollable messages */}
      <div className="h-full">
        <ChatPanel />
        <UserSessionControls
          onToggleOverlay={() => setShowOverlay(!showOverlay)}
          isOverlayOn={showOverlay}
        />
      </div>

      <div className="relative grid h-full grid-cols-[3fr_5fr] gap-2">
        {/* Middle panel: Checkpoint summary and consulter interface */}
        <div className="h-full grid grid-rows-[1fr_2fr] gap-2 overflow-hidden">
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
        </div>

        {/* Overlay covers middle+right only */}
        {showOverlay && (
          <div className="absolute inset-0 z-40 bg-[linear-gradient(to_bottom,white_0%,#F9F5FF_60%,#F2EFFF_100%)]" />
        )}
      </div>
      <MilestoneEditorModal />
      <CheckpointDimensionModal />
    </main>
  )
}
