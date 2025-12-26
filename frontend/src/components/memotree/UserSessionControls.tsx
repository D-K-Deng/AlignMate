"use client";

import { useAuthStore } from "@/stores/authStore";

type UserSessionControlsProps = {
  onToggleOverlay?: () => void;
  isOverlayOn?: boolean;
};

export function UserSessionControls({ onToggleOverlay, isOverlayOn = false }: UserSessionControlsProps) {
  const { username, logout } = useAuthStore((state) => ({
    username: state.username,
    logout: state.logout,
  }));

  return (
    <div className="absolute right-4 bottom-4 z-50 flex items-center gap-2 rounded-xl bg-grew/90 backdrop-blur-sm px-1.5 pb-1 shadow-md hover:shadow-lg transition-all">
      {username && (
        <span className="rounded-md bg-gray-50 px-2 py-1 text-gray-700 text-xs font-medium shadow-inner">
          👤: {username}
        </span>
      )}
      {onToggleOverlay && (
        <button
          onClick={onToggleOverlay}
          type="button"
          className={`rounded-md bg-white/80 border px-2.5 py-1 text-xs hover:shadow-sm hover:bg-white transition-all duration-200 ${
            isOverlayOn ? 'text-[#5E2DE9] border-[#5E2DE9]' : 'text-gray-700 border-gray-200'
          }`}
        >
          {isOverlayOn ? '切换到全功能' : '切换到聊天模式'}
        </button>
      )}
      <button
        onClick={() => void logout()}
        className="rounded-md bg-gradient-to-br from-[#7029FE] via-[#5E2DE9] to-[#3B67D5] shadow-[0_0_11.4px_-4px_rgba(48,48,48,0.25)] px-2.5 py-1 text-xs text-white hover:shadow-md hover:scale-105 transition-all duration-200 active:scale-95"
      >
        Logout
      </button>
    </div>
  );
}
