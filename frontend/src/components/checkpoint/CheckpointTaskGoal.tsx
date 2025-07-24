'use client'

interface CheckpointTaskGoalProps {
  taskGoal?: string
}

export function CheckpointTaskGoal({ taskGoal }: CheckpointTaskGoalProps) {
  return (
    <>
      {/* Divider */}
      <div className="w-full border-t-2 border-dashed border-white my-0 mb-1" />

      {/* Task Goal Section */}
      <div className="mt-auto">
        <div className="text-[#FF9900] font-inter font-bold text-[12px] mb-1">Task Goal</div>
        <div className="text-[#9F9F9F] font-inter text-[12px] leading-[12px]">
          {taskGoal}
        </div>
      </div>
    </>
  )
}