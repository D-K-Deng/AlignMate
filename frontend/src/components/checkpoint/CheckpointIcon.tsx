'use client'

import { Checkpoint } from '@/types'

interface CheckpointIconProps {
  checkpoint: Checkpoint
}

export function CheckpointIcon({ checkpoint }: CheckpointIconProps) {
  return (
    <div className="flex items-center">
      <div className="w-[25px] h-[25px] rounded-full bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]" />
      <div className="ml-4 font-inter font-bold text-[12px] text-[#9A7BFF]">
        {checkpoint.title}
      </div>
    </div>
  )
}