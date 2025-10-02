'use client'

import { Message } from '@/types'
import { cn } from '@/lib/utils'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { tomorrow } from 'react-syntax-highlighter/dist/cjs/styles/prism'

interface MessageBubbleProps {
  message: Message
  isLastUserMessage?: boolean
}

export function MessageBubble({ message, isLastUserMessage = false }: MessageBubbleProps) {
  const isUser = message.type === 'user'
  
  const bubbleClasses = cn(
    "min-h-[40px] rounded-[10px] flex items-center px-3 py-2 bg-white shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] w-fit",
    "max-w-[calc(100%-85px)]", // limit max width: 100% - avatar(30px) - gap(85px)
    {
      // Highlighted AI message
      "border border-[#D4FFA6] shadow-[0_1px_32.4px_-10px_rgba(188,255,141,0.89),0_0_11.4px_-4px_rgba(48,48,48,0.25)]": !isUser && message.isHighlighted,
      
      // Dashed suggestion bubble
      "bg-[#F2F2F2] border border-dashed border-[#9B9B9B]": message.isDashed
    }
  )
  
  const textClasses = cn(
    "text-[12px] leading-[17px]",
    {
      "text-[#333]": !message.isDashed,
      "text-[#9F9F9F]": message.isDashed
    }
  )

  return (
    <div className={cn("flex items-start gap-3", {
      "flex-row-reverse": isUser,
      "flex-row": !isUser
    })}>
      {/* Avatar */}
      <div className="w-[30px] h-[30px] bg-[#D9D9D9] rounded-full flex-shrink-0" />
      
      {/* Message Bubble */}
      <div className={bubbleClasses}>
        <div className={cn(textClasses, "max-w-full overflow-hidden break-words")}>
          {!isUser ? (
            <>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children, ...props }: any) {
                    const match = /language-(\w+)/.exec(className || '')
                    const isInline = !match || (props as any).inline
                    return !isInline ? (
                      <SyntaxHighlighter
                        style={tomorrow}
                        language={match[1]}
                        PreTag="div"
                        className="text-[11px] rounded-md"
                        {...props}
                      >
                        {String(children).replace(/\n$/, '')}
                      </SyntaxHighlighter>
                    ) : (
                      <code className="bg-gray-100 px-1 py-0.5 rounded text-[11px]" {...props}>
                        {children}
                      </code>
                    )
                  },
                  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                  ul: ({ children }) => <ul className="list-disc list-inside mb-2 last:mb-0 space-y-1">{children}</ul>,
                  ol: ({ children }) => <ol className="list-decimal list-inside mb-2 last:mb-0 space-y-1">{children}</ol>,
                  li: ({ children }) => <li className="text-[12px]">{children}</li>,
                  h1: ({ children }) => <h1 className="text-[14px] font-bold mb-2">{children}</h1>,
                  h2: ({ children }) => <h2 className="text-[13px] font-bold mb-2">{children}</h2>,
                  h3: ({ children }) => <h3 className="text-[12px] font-bold mb-1">{children}</h3>,
                  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                  em: ({ children }) => <em className="italic">{children}</em>,
                  blockquote: ({ children }) => <blockquote className="border-l-2 border-gray-300 pl-3 italic text-gray-600 my-2">{children}</blockquote>
                }}
              >
                {message.content}
              </ReactMarkdown>

              {message.isStreaming && (
                <span
                  className="inline-block w-[8px] h-[8px] bg-black rounded-full ml-1 animate-blink"
                  style={{ verticalAlign: 'middle' }}
                />
              )}
            </>
          ) : (
            <span>{message.content}</span>
          )}
        </div>
      </div>
    </div>
  )
}