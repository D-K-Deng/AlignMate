'use client'

interface ConsulterQuoteProps {
  quote?: string | null
}

export function ConsulterQuote({ quote }: ConsulterQuoteProps) {
  if (!quote) {
    return null
  }

  return (
    <div className="mb-2">
      <div className="flex items-start">
        <div className="w-[2px] bg-[#9E9E9E] mr-2 flex-shrink-0" style={{height: 'auto', minHeight: '40px'}}></div>
        <div className="flex-1">
          <div className="text-[#9F9F9F] text-[12px] font-bold">
            Quote
          </div>
          <div className="text-[#9F9F9F] text-[10px] font-normal leading-[16px]">
            {quote}
          </div>
        </div>
      </div>
    </div>
  )
}