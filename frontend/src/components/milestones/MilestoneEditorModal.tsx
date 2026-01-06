'use client'

import { useMilestoneEditorStore } from '@/stores/milestoneEditorStore'
import { Fragment } from 'react'

export function MilestoneEditorModal() {
  const {
    isOpen,
    loading,
    saving,
    trigger,
    lineId,
    items,
    error,
    closeEditor,
    cancelDraft,
    updateField,
    moveItem,
    insertAfter,
    deleteItem,
    saveChanges,
    resetError
  } = useMilestoneEditorStore((state) => ({
    isOpen: state.isOpen,
    loading: state.loading,
    saving: state.saving,
    trigger: state.trigger,
    lineId: state.lineId,
    items: state.items,
    error: state.error,
    closeEditor: state.closeEditor,
    cancelDraft: state.cancelDraft,
    updateField: state.updateField,
    moveItem: state.moveItem,
    insertAfter: state.insertAfter,
    deleteItem: state.deleteItem,
    saveChanges: state.saveChanges,
    resetError: state.resetError
  }))
  const nonProjectCount = items.filter(item => !item.isProjectStart).length

  if (!isOpen) {
    return null
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl border border-gray-200 flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <div className="text-sm font-semibold text-gray-800">里程碑编辑</div>
            <div className="text-xs text-gray-500 mt-1">
              线路 {lineId || '-'} · {trigger === 'passive' ? 'AI 生成 — 请确认或调整' : '手动编辑'}
            </div>
          </div>
          <button
            onClick={cancelDraft}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="关闭里程碑编辑器"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="px-6 py-2 bg-red-50 text-red-700 text-xs flex justify-between items-center">
            <span>{error}</span>
            <button onClick={resetError} className="font-semibold underline">知道了</button>
          </div>
        )}

        <div className="px-6 py-3 text-xs text-gray-500 border-b border-gray-100">
          已完成/项目启动的里程碑不可编辑；待开始或进行中的里程碑可编辑、调整顺序、插入或删除。
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {loading ? (
            <div className="text-center text-sm text-gray-500 py-8">正在加载里程碑…</div>
          ) : (
            <Fragment>
              {items.map((item, index) => (
                <div
                  key={item.key}
                  className={`rounded-xl border ${
                    item.isImmutable ? 'border-gray-200 bg-gray-50' : 'border-indigo-100 bg-white'
                  } p-4 shadow-sm`}
                >
                  <div className="flex items-center justify-between text-xs text-gray-500 mb-3">
                    <div className="flex items-center gap-3">
                      <span className="text-gray-400 font-semibold">#{index + 1}</span>
                      {item.isProjectStart && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[11px] uppercase tracking-wide">
                          项目启动
                        </span>
                      )}
                      {item.status === 'completed' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[11px] uppercase tracking-wide">
                          已完成
                        </span>
                      )}
                      {item.status === 'in_progress' && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-600 text-[11px] uppercase tracking-wide">
                          进行中
                        </span>
                      )}
                      {item.status === 'pending' && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 text-[11px] uppercase tracking-wide">
                          待开始
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        className="text-[11px] px-2 py-1 rounded border border-gray-200 text-gray-500 disabled:opacity-40"
                        onClick={() => moveItem(item.key, 'up')}
                        disabled={item.isImmutable || index === 0 || items[index - 1]?.isImmutable}
                      >
                        上移
                      </button>
                      <button
                        className="text-[11px] px-2 py-1 rounded border border-gray-200 text-gray-500 disabled:opacity-40"
                        onClick={() => moveItem(item.key, 'down')}
                        disabled={
                          item.isImmutable ||
                          index === items.length - 1 ||
                          items[index + 1]?.isImmutable
                        }
                      >
                        下移
                      </button>
                      <button
                        className="text-[11px] px-2 py-1 rounded border border-gray-200 text-gray-500 disabled:opacity-40"
                        onClick={() => insertAfter(item.key)}
                      >
                        + 下方插入
                      </button>
                      <button
                        className="text-[11px] px-2 py-1 rounded border border-gray-200 text-gray-500 disabled:opacity-40"
                        onClick={() => deleteItem(item.key)}
                        disabled={item.isImmutable || (!item.isProjectStart && nonProjectCount <= 1)}
                      >
                        删除
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <input
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-300 focus:outline-none disabled:bg-transparent disabled:text-gray-600"
                      placeholder="里程碑标题"
                      value={item.title}
                      onChange={(e) => updateField(item.key, 'title', e.target.value)}
                      disabled={item.isImmutable}
                    />
                    <textarea
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-300 focus:outline-none disabled:bg-transparent disabled:text-gray-600"
                      placeholder="描述"
                      value={item.description}
                      onChange={(e) => updateField(item.key, 'description', e.target.value)}
                      disabled={item.isImmutable}
                      rows={2}
                    />
                  </div>
                </div>
              ))}
              <button
                className="w-full rounded-xl border-2 border-dashed border-indigo-200 py-3 text-sm text-indigo-600 hover:border-indigo-400 hover:text-indigo-700 transition-colors"
                onClick={() => insertAfter(items.length ? items[items.length - 1].key : undefined)}
              >
                + 添加里程碑
              </button>
            </Fragment>
          )}
        </div>

        <div className="border-t border-gray-100 px-6 py-4 flex items-center justify-between">
          <div className="text-xs text-gray-500">
            仅可编辑待开始/进行中的里程碑，状态更新仍由后续 checkpoint 驱动。
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={cancelDraft}
              className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50"
              disabled={saving}
            >
              取消
            </button>
            <button
              onClick={saveChanges}
              disabled={saving || loading}
              className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg disabled:bg-indigo-300"
            >
              {saving ? '保存中…' : '保存修改'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
