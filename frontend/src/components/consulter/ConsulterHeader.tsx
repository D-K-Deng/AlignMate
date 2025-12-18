"use client";

interface ConsulterHeaderProps {
  onClean?: () => void;
}

export function ConsulterHeader({ onClean }: ConsulterHeaderProps) {
  return (
    <div className="w-full h-[40px] bg-[rgba(255,255,255,0.42)] flex items-center justify-between px-[27px] font-inter font-semibold border-b border-[#E6E6E6] text-[12px] text-[#4B4B4B]">
      <span>Consultor</span>
      {onClean && (
        <button
          onClick={onClean}
          className="text-[10px] text-[#9F9F9F] hover:text-[#666] transition-colors px-2 py-1 rounded"
        >
          Clean
        </button>
      )}
    </div>
  );
}
