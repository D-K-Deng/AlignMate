import { create } from 'zustand'

import { storageManager } from '@/lib/storage'
import { authService } from '@/services/AuthService'
import { clearAuthContext, setAuthContext } from '@/services/apiClient'
import { useAppStore } from './appStore'

interface AuthState {
  username: string | null
  pin: string | null
  hasPin: boolean
  isAuthenticated: boolean
  isLoading: boolean
  error: string | null
  login: (username: string, pin?: string) => Promise<void>
  logout: () => Promise<void>
  clearError: () => void
}

const getStoredUsername = (): string | null => {
  if (typeof window === 'undefined') return null
  return window.sessionStorage.getItem('alignmate:lastUsername')
}

export const useAuthStore = create<AuthState>((set, get) => ({
  username: getStoredUsername(),
  pin: null,
  hasPin: false,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  login: async (rawUsername: string, rawPin?: string) => {
    const username = rawUsername.trim()
    const pin = rawPin?.trim()
    if (!username) {
      set({ error: 'Please enter the provided username' })
      return
    }

    set({ isLoading: true, error: null })

    try {
      const response = await authService.login(username, pin || undefined)
      if (!response.success) {
        throw new Error(response.message || 'Login failed, please try again later')
      }

      const hasPin = Boolean(response.data?.hasPin)

      storageManager.setActiveUser(username)
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('alignmate:lastUsername', username)
      }

      const resetAppState = useAppStore.getState().resetState
      resetAppState()

      setAuthContext({ username, pin: pin || null })

      set({
        username,
        pin: pin || null,
        hasPin,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      })
    } catch (error) {
      console.error('Auth login failed:', error)
      const message = error instanceof Error ? error.message : 'Login failed, please try again later'
      set({ error: message, isLoading: false })
    }
  },

  logout: async () => {
    const { username } = get()

    if (username) {
      storageManager.setActiveUser(username)
    }
    storageManager.setActiveUser(null)

    clearAuthContext()

    const resetAppState = useAppStore.getState().resetState
    resetAppState()

    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('alignmate:lastUsername')
    }

    set({
      username: null,
      pin: null,
      hasPin: false,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    })
  },
}))
