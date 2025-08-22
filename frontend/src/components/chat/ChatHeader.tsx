'use client'

import { useAppStore } from '@/stores/appStore'

export function ChatHeader() {
  const { taskName } = useAppStore()

  return (
    <div className="w-full h-[40px] bg-white/40 backdrop-blur-sm shadow-[0_0_13.7px_rgba(0,0,0,0.25)] rounded-t-[15px] flex items-center px-[30px] border-b border-[#E6E6E6]/30">
      <span className="text-[#4B4B4B] font-semibold text-[12px] leading-[19px]">
        Chat Panel
      </span>
    </div>
  )
}