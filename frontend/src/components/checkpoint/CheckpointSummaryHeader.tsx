'use client'

import { useAppStore } from '@/stores/appStore'

export function CheckpointSummaryHeader() {

  return (
    <div className="w-full h-[40px] bg-[rgba(255,255,255,0.42)] shadow-[0_0_13.7px_rgba(0,0,0,0.25)] backdrop-blur-[2.5px] rounded-t-[15px] flex items-center px-[27px]">
        <div className="font-inter font-semibold text-[12px] text-[#4B4B4B]">
        Checkpoint Summary
        </div>
    </div>
  )
}