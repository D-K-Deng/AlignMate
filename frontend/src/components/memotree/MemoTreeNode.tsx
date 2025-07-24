'use client'

import { Handle, Position } from 'reactflow'
import { Checkpoint, Milestone } from '@/types'

interface MemoTreeNodeProps {
  data: {
    checkpoint?: Checkpoint
    milestone?: Milestone
    type: 'checkpoint' | 'milestone'
    isActive?: boolean
    onClick?: () => void
  }
}

export function MemoTreeNode({ data }: MemoTreeNodeProps) {
  const { type, checkpoint, milestone, isActive, onClick } = data

  if (type === 'milestone') {
    return (
      <div
        className="relative cursor-pointer"
        onClick={onClick}
      >
        <Handle type="target" position={Position.Top} className="!bg-transparent !border-0" />
        
        {/* Milestone Circle */}
        <div className={`w-[16px] h-[16px] rounded-full border-2 ${
          milestone?.status === 'completed' 
            ? 'bg-gradient-to-r from-yellow-400 to-orange-400 border-yellow-400' 
            : milestone?.status === 'in_progress'
            ? 'bg-yellow-400 border-yellow-500'
            : 'bg-white border-yellow-400'
        } ${isActive ? 'ring-2 ring-blue-500' : ''}`}>
          {milestone?.status === 'completed' && (
            <div className="w-full h-full flex items-center justify-center text-white text-[10px] font-bold">
              ✓
            </div>
          )}
        </div>
        
        {/* Milestone Label */}
        <div className="absolute top-[25px] left-[-50px] w-[120px] text-center text-[10px] font-bold text-[#4B4B4B]">
          {milestone?.title}
        </div>
        
        <Handle type="source" position={Position.Bottom} className="!bg-transparent !border-0" />
      </div>
    )
  }

  return (
    <div
      className="relative cursor-pointer"
      onClick={onClick}
    >
      <Handle type="target" position={Position.Top} className="!bg-transparent !border-0" />
      
      {/* Checkpoint Circle */}
      <div className={`w-[12px] h-[12px] rounded-full ${
        checkpoint?.type === 'branch' 
          ? 'bg-green-400 border border-green-500' 
          : 'bg-[#CFCFCF] border border-gray-400'
      } ${isActive ? 'ring-2 ring-blue-500' : ''}`} />
      
      {/* Checkpoint Label */}
      <div className="absolute top-[15px] left-[-40px] w-[100px] text-center text-[8px] text-[#4B4B4B]">
        {checkpoint?.title}
      </div>
      
      <Handle type="source" position={Position.Bottom} className="!bg-transparent !border-0" />
    </div>
  )
}