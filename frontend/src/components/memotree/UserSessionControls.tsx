"use client";

import { useAuthStore } from "@/stores/authStore";

export function UserSessionControls() {
  const { username, logout } = useAuthStore((state) => ({
    username: state.username,
    logout: state.logout,
  }));

  return (
    <div className="absolute left-1/3 top-4 z-20 flex items-center gap-2 rounded-xl bg-grew/90 backdrop-blur-sm px-1.5 pb-1 shadow-md hover:shadow-lg transition-all">
      {username && (
        <span className="rounded-md bg-gray-50 px-2 py-1 text-gray-700 text-xs font-medium shadow-inner">
          👤: {username}
        </span>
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
