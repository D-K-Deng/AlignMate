'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'

import { useAuthStore } from '@/stores/authStore'

export function LoginScreen() {
  const {
    login,
    isLoading,
    error,
    clearError,
    username: cachedUsername,
  } = useAuthStore((state) => ({
    login: state.login,
    isLoading: state.isLoading,
    error: state.error,
    clearError: state.clearError,
    username: state.username,
  }))

  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const hasPrefilledRef = useRef(false)

  useEffect(() => {
    if (!hasPrefilledRef.current && cachedUsername) {
      setUsername(cachedUsername)
      hasPrefilledRef.current = true
    }
  }, [cachedUsername])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    await login(username, pin)
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="mb-8 text-center text-2xl font-semibold text-gray-800">
          Login to AlignMate
        </h1>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => {
                if (error) clearError()
                setUsername(event.target.value)
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              placeholder="Choose or enter a username"
              autoComplete="username"
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700" htmlFor="pin">
              PIN
            </label>
            <input
              id="pin"
              type="password"
              value={pin}
              onChange={(event) => {
                if (error) clearError()
                setPin(event.target.value)
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              placeholder="Set a PIN (optional for new users)"
              autoComplete="current-password"
              disabled={isLoading}
            />
          </div>

          <p className="text-sm text-gray-600">
            A new username creates a profile on first login.
          </p>

          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-indigo-300"
            disabled={isLoading}
          >
            {isLoading ? 'Logging in…' : 'Login'}
          </button>
        </form>
      </div>
    </main>
  )
}
