'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/stores/appStore'
import { useAuthStore } from '@/stores/authStore'
import { checkpointDimensionOptions } from '@/constants/checkpointDimensions'

export function CheckpointDimensionModal() {
  const {
    checkpoints,
    checkpointDimensions,
    checkpointDimensionsLoaded,
    checkpointDimensionsHasPreferences,
    saveCheckpointPreferences
  } = useAppStore((state) => ({
    checkpoints: state.checkpoints,
    checkpointDimensions: state.checkpointDimensions,
    checkpointDimensionsLoaded: state.checkpointDimensionsLoaded,
    checkpointDimensionsHasPreferences: state.checkpointDimensionsHasPreferences,
    saveCheckpointPreferences: state.saveCheckpointPreferences
  }))
  const { isAuthenticated, username } = useAuthStore((state) => ({
    isAuthenticated: state.isAuthenticated,
    username: state.username
  }))

  const [isOpen, setIsOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [selection, setSelection] = useState<Record<string, boolean | undefined>>({})
  const [openedForUser, setOpenedForUser] = useState<string | null>(null)
  const [missingSelectionWarning, setMissingSelectionWarning] = useState(false)
  const hasAllChoices = useMemo(
    () => checkpointDimensionOptions.every((option) => selection[option.id] !== undefined),
    [selection]
  )
  const isFirstTimeSetup = !checkpointDimensionsHasPreferences

  const hasNoCheckpoints = useMemo(
    () => Object.keys(checkpoints || {}).length === 0,
    [checkpoints]
  )

  useEffect(() => {
    if (!checkpointDimensionsLoaded) return
    if (hasNoCheckpoints && !checkpointDimensionsHasPreferences) {
      setIsOpen(true)
    }
  }, [checkpointDimensionsLoaded, checkpointDimensionsHasPreferences, hasNoCheckpoints])

  useEffect(() => {
    if (!isAuthenticated) {
      setOpenedForUser(null)
      return
    }
    if (!checkpointDimensionsLoaded) return
    if (openedForUser === username) return
    setIsOpen(true)
    setOpenedForUser(username || '__anonymous__')
  }, [isAuthenticated, checkpointDimensionsLoaded, openedForUser, username])

  useEffect(() => {
    const handler = () => setIsOpen(true)
    if (typeof window !== 'undefined') {
      window.addEventListener('open-checkpoint-preferences', handler)
      return () => window.removeEventListener('open-checkpoint-preferences', handler)
    }
  }, [])

  useEffect(() => {
    if (!checkpointDimensionsLoaded) return
    if (checkpointDimensionsHasPreferences && checkpointDimensions) {
      const baseSelection = new Set(checkpointDimensions)
      const nextSelection: Record<string, boolean> = {}
      checkpointDimensionOptions.forEach((option) => {
        nextSelection[option.id] = baseSelection.has(option.id)
      })
      setSelection(nextSelection)
      return
    }
    setSelection({})
  }, [checkpointDimensionsLoaded, checkpointDimensionsHasPreferences, checkpointDimensions])

  const setAll = (value: boolean) => {
    const nextSelection: Record<string, boolean> = {}
    checkpointDimensionOptions.forEach((option) => {
      nextSelection[option.id] = value
    })
    setSelection(nextSelection)
    setMissingSelectionWarning(false)
  }

  const handleSave = async () => {
    if (!hasAllChoices) {
      setMissingSelectionWarning(true)
      return
    }
    const selected = checkpointDimensionOptions
      .filter((option) => selection[option.id] === true)
      .map((option) => option.id)
    setSaving(true)
    await saveCheckpointPreferences(selected)
    setSaving(false)
    setIsOpen(false)
  }

  if (!isOpen) {
    return null
  }

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-gray-200 flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <div className="text-[15px] font-semibold text-gray-800">Checkpoint 偏好设置</div>
            <div className="text-[14px] text-gray-500 mt-1">
              请选择你希望 AI 打点的维度（yes/no）
            </div>
          </div>
          <button
            onClick={() => !isFirstTimeSetup && setIsOpen(false)}
            className={`transition-colors ${
              isFirstTimeSetup ? 'text-gray-300 cursor-not-allowed' : 'text-gray-400 hover:text-gray-600'
            }`}
            aria-label="Close checkpoint preferences"
            disabled={isFirstTimeSetup}
          >
            ✕
          </button>
        </div>

        <div className="px-10 py-3 text-sm text-gray-500 border-b border-gray-100 flex items-center justify-between">
          <span>示例是用户可能说的话，用来说明哪些输入会触发打点。</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAll(true)}
              className="text-[12px] px-2 py-1 rounded-full border border-gray-200 text-gray-500 hover:text-gray-700"
            >
              全选
            </button>
            <button
              onClick={() => setAll(false)}
              className="text-[12px] px-2 py-1 rounded-full border border-gray-200 text-gray-500 hover:text-gray-700"
            >
              全不选
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {checkpointDimensionOptions.map((option) => {
            const value = selection[option.id]
            const enabled = value === true
            const disabled = value === false
            return (
              <div
                key={option.id}
                className="rounded-xl border border-gray-200 p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-gray-800">{option.title}</div>
                    <div className="text-sm text-blue-500 mt-1">示例：{option.example}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSelection((prev) => ({ ...prev, [option.id]: true }))}
                      className={`px-3 py-1 text-xs rounded-full border ${
                        enabled
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-600'
                          : 'border-gray-200 text-gray-500'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      onClick={() => setSelection((prev) => ({ ...prev, [option.id]: false }))}
                      className={`px-3 py-1 text-xs rounded-full border ${
                        disabled
                          ? 'bg-rose-50 border-rose-200 text-rose-600'
                          : 'border-gray-200 text-gray-500'
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="border-t border-gray-100 px-6 py-4 flex items-center justify-between">
          <div className={`text-xs ${missingSelectionWarning ? 'text-rose-600' : 'text-gray-500'}`}>
            {missingSelectionWarning ? '还有未选择的维度，请先完成选择。' : '请保存，保存后立即生效。'}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => !isFirstTimeSetup && setIsOpen(false)}
              className={`px-4 py-2 text-sm border rounded-lg ${
                isFirstTimeSetup
                  ? 'text-gray-300 border-gray-200 cursor-not-allowed'
                  : 'text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
              disabled={saving || isFirstTimeSetup}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg disabled:bg-indigo-300"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
