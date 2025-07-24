'use client'

interface ConsulterQuestionDisplayProps {
  questions: string[]
}

export function ConsulterQuestionDisplay({ questions }: ConsulterQuestionDisplayProps) {
  if (!questions || questions.length === 0) {
    return null
  }

  return (
    <div className="space-y-2">
      {questions.map((question, index) => (
        <div 
          key={index}
          className="flex justify-end"
        >
          <div className="max-w-[314px] bg-white border border-[#E5E5E5] rounded-[10px] px-[10px] py-[8px] text-[12px] break-words">
            {question}
          </div>
        </div>
      ))}
    </div>
  )
}