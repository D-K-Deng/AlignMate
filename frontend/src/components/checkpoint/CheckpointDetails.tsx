'use client'

interface CheckpointDetailsProps {
  summary?: string
}

export function CheckpointDetails({ summary }: CheckpointDetailsProps) {
  if (!summary) {
    return null
  }

  return (
    <div className="h-full font-inter text-[12px] text-[#424242] leading-[17px] overflow-y-auto">
      <div className="whitespace-pre-wrap">
        {summary}
      </div>
    </div>
  )
}