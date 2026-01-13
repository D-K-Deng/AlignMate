'use client'

import { useAppStore } from '@/stores/appStore'
import { useMilestoneEditorStore } from '@/stores/milestoneEditorStore'
import { useMemo, useEffect, useState, useRef } from 'react'
import { calculateLayout } from '@/lib/layoutAlgorithm'

export function MemoTree() {
  const { 
    checkpoints, 
    milestones,
    setCurrentCheckpoint,
    currentCheckpointId,
    recalculateLayout,
    updateMilestonesFromGeneration,
    syncMilestonesWithPreservation,
    showMilestones,
    toggleMilestonesVisibility,
    isBranchCreating,
    branchCreationParentId
  } = useAppStore()
  const { openMilestoneEditor, editorOverride } = useMilestoneEditorStore((state) => ({
    openMilestoneEditor: state.openEditor,
    editorOverride: {
      isOpen: state.isOpen,
      isBranch: state.isBranch,
      checkpointId: state.checkpointId
    }
  }))

  // Pan state
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragging = useRef(false)
  const lastPos = useRef({ x: 0, y: 0 })

  // Zoom state
  const [zoom, setZoom] = useState(1)
  const handleZoomIn = () => setZoom(z => Math.min(z + 0.1, 2))
  const handleZoomOut = () => setZoom(z => Math.max(z - 0.1, 0.3))
  const handleZoomReset = () => setZoom(1)

  // Mouse event handlers for pan
  const handleMouseDown = (e: React.MouseEvent) => {
    dragging.current = true
    lastPos.current = { x: e.clientX - pan.x, y: e.clientY - pan.y }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
  }
  const handleMouseMove = (e: MouseEvent) => {
    if (!dragging.current) return
    setPan({ x: e.clientX - lastPos.current.x, y: e.clientY - lastPos.current.y })
  }
  const handleMouseUp = () => {
    dragging.current = false
    window.removeEventListener('mousemove', handleMouseMove)
    window.removeEventListener('mouseup', handleMouseUp)
  }

  // Ensure layout is calculated on mount
  useEffect(() => {
    recalculateLayout()
  }, [recalculateLayout])

  const allCheckpoints = Object.values(checkpoints)
  
  // Filter milestones to only show those belonging to current checkpoint's lineId
  const resolveLineIdFromCheckpoint = (checkpointId: string | undefined | null) => {
    if (!checkpointId) return null
    const baseCheckpoint = checkpoints[checkpointId]
    if (baseCheckpoint?.lineId) {
      return baseCheckpoint.lineId
    }
    let parentId = baseCheckpoint?.parentId
    while (parentId) {
      const parentCheckpoint = checkpoints[parentId]
      if (parentCheckpoint?.lineId) {
        return parentCheckpoint.lineId
      }
      parentId = parentCheckpoint?.parentId
    }
    return null
  }

  const currentCheckpointLineId = (() => {
    if (!currentCheckpointId) return null

    return resolveLineIdFromCheckpoint(currentCheckpointId)
  })()

  const lastLineIdRef = useRef<string | null>(null)

  const hasCurrentLineMilestones = useMemo(() => {
    if (!currentCheckpointLineId) return false
    return Object.values(milestones).some(
      (milestone) => milestone.lineId === currentCheckpointLineId
    )
  }, [currentCheckpointLineId, milestones])

  useEffect(() => {
    if (!currentCheckpointId) {
      if (Object.keys(checkpoints).length === 0) {
        lastLineIdRef.current = null
      }
      return
    }
    if (isBranchCreating) {
      return
    }
    if (currentCheckpointLineId && hasCurrentLineMilestones) {
      lastLineIdRef.current = currentCheckpointLineId
    }
  }, [
    checkpoints,
    currentCheckpointId,
    currentCheckpointLineId,
    hasCurrentLineMilestones,
    isBranchCreating
  ])

  const branchCreationLineId = useMemo(() => {
    if (!isBranchCreating || !branchCreationParentId) {
      return null
    }
    return resolveLineIdFromCheckpoint(branchCreationParentId)
  }, [branchCreationParentId, isBranchCreating, checkpoints])

  const effectiveLineId = isBranchCreating
    ? branchCreationLineId || lastLineIdRef.current
    : currentCheckpointLineId && hasCurrentLineMilestones
    ? currentCheckpointLineId
    : lastLineIdRef.current


  const editorLineId = (() => {
    if (
      editorOverride.isOpen &&
      editorOverride.isBranch &&
      editorOverride.checkpointId
    ) {
      const parentId = checkpoints[editorOverride.checkpointId]?.parentId
      if (parentId) {
        return resolveLineIdFromCheckpoint(parentId)
      }
    }
    return effectiveLineId
  })()
  
  const compareMilestoneOrder = (a: any, b: any) => {
    if (a.type === 'project-start') return -1
    if (b.type === 'project-start') return 1
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Number.MAX_SAFE_INTEGER
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Number.MAX_SAFE_INTEGER
    if (orderA !== orderB) return orderA - orderB
    return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  }

  // Filter milestones by current lineId and sort by assigned order
  const filteredMilestones = useMemo(() => {
    const allMilestones = Object.values(milestones)
    
    if (!effectiveLineId) {
      // No lineId found: show all milestones for backward compatibility
      return allMilestones.sort(compareMilestoneOrder)
    }

    // Show milestones for current lineId, including its project-start only
    const relevantMilestones = allMilestones.filter(milestone =>
      milestone.lineId === effectiveLineId
    )

    return relevantMilestones.sort(compareMilestoneOrder)
  }, [milestones, effectiveLineId])

  const displayMilestones = showMilestones ? filteredMilestones : []



  const { completedMilestoneCheckpointIds, hasLineScopedMilestones } = useMemo(() => {
    const result = new Set<string>()
    const lineId = effectiveLineId
    if (!lineId) {
      return { completedMilestoneCheckpointIds: result, hasLineScopedMilestones: false }
    }
    const lineMilestones = Object.values(milestones).filter(
      (milestone) => milestone.lineId === lineId
    )
    lineMilestones.forEach((milestone) => {
      const isCompleted = String(milestone.status || '').toLowerCase() === 'completed'
      if (!isCompleted) return
      const milestoneCheckpoints = milestone.checkpoints || []
      const lastCheckpointId = milestoneCheckpoints[milestoneCheckpoints.length - 1]
      if (lastCheckpointId) {
        result.add(String(lastCheckpointId))
      }
    })
    return {
      completedMilestoneCheckpointIds: result,
      hasLineScopedMilestones: lineMilestones.length > 0
    }
  }, [milestones, effectiveLineId])

  // Layout calculation - use filtered milestones

  const { connections, milestonePositions, milestoneStatuses } = useMemo(() => {
    // Convert filtered milestones array back to record for calculateLayout
    const filteredMilestonesRecord: Record<string, any> = {}
    displayMilestones.forEach(milestone => {
      filteredMilestonesRecord[milestone.id] = milestone
    })
    const layoutCheckpointId =
      isBranchCreating && branchCreationParentId
        ? branchCreationParentId
        : currentCheckpointId || undefined
    return calculateLayout(
      checkpoints,
      filteredMilestonesRecord,
      layoutCheckpointId,
      isBranchCreating
    )
  }, [
    checkpoints,
    displayMilestones,
    currentCheckpointId,
    isBranchCreating,
    branchCreationParentId
  ])

  return (
    <div className="w-full h-full bg-white border border-[#E6E6E6] rounded-[15px] shadow-[0_0_13.1px_-7px_rgba(0,0,0,0.25)] flex flex-col">
      {/* Header */}
      <div className="h-[40px] px-[24px] flex items-center justify-between text-[#4B4B4B] font-inter font-semibold text-[12px] border-b border-[#E6E6E6]">
        <span>MemoTree</span>
        <div className="flex items-center gap-2 text-[11px] font-medium">
          <button
            className="border border-gray-200 rounded-full px-3 py-1 hover:bg-gray-100 transition-colors"
            onClick={() => {
              window.dispatchEvent(new Event('open-checkpoint-preferences'))
            }}
          >
            编辑打点偏好
          </button>
          <button
            className="border border-gray-200 rounded-full px-3 py-1 hover:bg-gray-100 transition-colors"
            onClick={() => {
              if (!effectiveLineId) {
                console.warn('Select a checkpoint with milestones before editing.')
                return
              }
              openMilestoneEditor({
                lineId: editorLineId || effectiveLineId,
                trigger: 'active',
                onApply: async (response) => {
                  updateMilestonesFromGeneration(response.milestones)
                  await syncMilestonesWithPreservation()
                }
              })
            }}
          >
            编辑里程碑
          </button>
          <button
            className={`rounded-full px-3 py-1 border transition-colors ${
              showMilestones
                ? 'border-[#FFA726] text-[#FFA726] hover:bg-[#FFF5EA]'
                : 'border-gray-200 text-gray-500 hover:bg-gray-100'
            }`}
            onClick={toggleMilestonesVisibility}
          >
            {showMilestones ? '隐藏' : '显示'}里程碑
          </button>
        </div>
      </div>
      {/* Pan/Zoom Canvas */}
      <div className="flex-1 p-4 overflow-auto relative" style={{ cursor: 'grab' }} onMouseDown={handleMouseDown}>
        {/* Zoom Controls */}
        <div className="absolute top-2 right-4 z-10 flex gap-2 bg-white/80 rounded shadow p-1">
          <button onClick={handleZoomOut} className="px-2 py-1 border rounded text-xs">-</button>
          <button onClick={handleZoomReset} className="px-2 py-1 border rounded text-xs">Reset</button>
          <button onClick={handleZoomIn} className="px-2 py-1 border rounded text-xs">+</button>
          <span className="ml-2 text-xs text-gray-500">Zoom: {(zoom * 100).toFixed(0)}%</span>
        </div>
        <div
          className="relative w-full min-h-[600px]"
          style={{ 
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, 
            transition: dragging.current ? 'none' : 'transform 0.1s',
            transformOrigin: 'top left'
          }}
        >
          {/* Center the entire tree */}
          <div className="absolute left-1/2 top-4 transform -translate-x-1/2">
            {/* Render connections first (behind checkpoints) */}
            {connections.map((connection, index) => {
              const fromCheckpoint = checkpoints[connection.from]
              const toCheckpoint = checkpoints[connection.to]
              if (!fromCheckpoint || !toCheckpoint) return null
              // Ensure positions exist
              const fromPosition = fromCheckpoint.position || { x: 0, y: 0 }
              const toPosition = toCheckpoint.position || { x: 0, y: 0 }
              const isMainlineConnection = connection.type === 'mainline'
              const startX = fromPosition.x
              const startY = fromPosition.y // Center of checkpoint
              const endX = toPosition.x
              const endY = toPosition.y // Center of checkpoint
              
              // Universal line drawing for both mainline and branch connections
              // Calculate direction vector
              const deltaX = endX - startX
              const deltaY = endY - startY
              const totalLength = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
              
              // Handle edge case where nodes are at the same position
              if (totalLength === 0) {
                return null // Skip rendering if nodes overlap
              }
              
              // Calculate angle for line rotation
              const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI)
              
              // Safety checks for invalid values
              if (!isFinite(totalLength) || !isFinite(angle) || totalLength <= 0) {
                return null // Skip rendering if calculations are invalid
              }
              
              return (
                <div
                  key={`connection-${index}`}
                  className="absolute bg-[#CDCBFF] z-0"
                  style={{
                    left: `${startX}px`,
                    top: `${startY}px`,
                    width: `${totalLength}px`,
                    height: '2px',
                    transform: `rotate(${angle}deg)`,
                    transformOrigin: '0 50%'
                  }}
                />
              )
            })}
            {/* Render checkpoints on top */}
            {allCheckpoints.map((checkpoint) => {
              const isCurrentCheckpoint = checkpoint.id === currentCheckpointId
              const shouldShowMilestoneMarker = checkpoint.isActive && (
                hasLineScopedMilestones
                  ? completedMilestoneCheckpointIds.has(String(checkpoint.id))
                  : checkpoint.achievesMilestone
              )
              // Ensure position exists, fallback to default if not
              const position = checkpoint.position || { x: 0, y: 0 }
              return (
                <div
                  key={checkpoint.id}
                  className="absolute z-10"
                  style={{
                    left: `${position.x}px`,
                    top: `${position.y}px`,
                    transform: 'translate(-50%, -50%)'
                  }}
                >
                  {/* Checkpoint Node */}
                  <div
                    className={`relative w-[31px] h-[31px] rounded-full cursor-pointer hover:scale-110 transition-all duration-200 group ${
                      checkpoint.isActive
                        ? isCurrentCheckpoint
                          ? 'bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] ring-2 ring-[#D4FFA6] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                          : 'bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                        : 'bg-[#9E9E9E] border-2 border-[#757575] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                    }`}
                    onClick={async () => await setCurrentCheckpoint(checkpoint.id)}
                  >
                    <div className="absolute -top-6 right-1/2 translate-x-2 rounded-[4px] border border-[#9A7BFF] bg-white px-1 py-[2px] text-center text-[8px] text-black opacity-0 transition-opacity duration-150 group-hover:opacity-100 pointer-events-none whitespace-nowrap">
                      {checkpoint.title}
                    </div>
                    {/* Status indicators with smart positioning to avoid overlap */}
                    {(() => {
                      const indicators = []
                      if (checkpoint.isGoalUpdate && checkpoint.isActive) {
                        indicators.push({ type: 'goal', color: 'bg-[#9A7BFF]' })
                      }
                      if (checkpoint.hasDecisionVote && checkpoint.isActive) {
                        indicators.push({ type: 'decision', color: 'bg-[#D4FFA6]' })
                      }
                      if (shouldShowMilestoneMarker) {
                        indicators.push({ type: 'milestone', color: 'bg-[#FFA726]' })
                      }
                      
                      return indicators.map((indicator, index) => {
                        // Fixed angles: 30°, 45°, 60°
                        const angles = [20, 45, 70]
                        const angle = angles[index]
                        const checkpointRadius = 15.5
                        
                        const x = checkpointRadius * Math.cos((angle * Math.PI) / 180)
                        const y = checkpointRadius * Math.sin((angle * Math.PI) / 180)
                        const indicatorRadius = 4 // 8px width / 2 = 4px radius
                        
                        return (
                          <div 
                            key={`${checkpoint.id}-${indicator.type}`}
                            className={`absolute w-2 h-2 ${indicator.color} rounded-full z-10`}
                            style={{
                              top: `${checkpointRadius - y - indicatorRadius}px`,
                              right: `${checkpointRadius - x - indicatorRadius}px`
                            }}
                          />
                        )
                      })
                    })()}
                  </div>
                </div>
              )
            })}
            {/* Milestone line and nodes */}
            {showMilestones && displayMilestones.length > 0 && (
              <div
                className="absolute left-[120px] top-0 w-[2px] bg-[#FFA726]"
                style={{
                  height: `${(() => {
                    // Find the maximum Y position among all milestones
                    const milestoneYPositions = Object.values(milestonePositions).map(pos => pos.y)
                    if (milestoneYPositions.length === 0) return 0
                    return Math.max(...milestoneYPositions)
                  })()}px`
                }}
              ></div>
            )}
            {/* Render milestones using dynamic positions and custom tooltip */}
            {showMilestones && displayMilestones.map((milestone, index) => {
              const pos = milestonePositions[milestone.id] || { x: 200, y: 0 }
              
              // Calculate display number: Project Launch = 1, others start from 2
              const displayNumber = milestone.type === 'project-start' ? 1 : 
                (displayMilestones.filter((m, i) => i < index && m.type !== 'project-start').length + 2)
              
              return (
                <div
                  key={milestone.id}
                  className="absolute"
                  style={{
                    left: `${pos.x}px`,
                    top: `${pos.y}px`,
                    transform: 'translate(-50%, -50%)'
                  }}
                >
                  {/* Milestone Node */}
                  <div
                    className={`w-[48px] h-[48px] rounded-full border-4 flex items-center justify-center font-bold text-sm ${
                      milestoneStatuses[milestone.id] === 'completed'
                        ? 'bg-[#FFA726] border-[#FF9800] text-white'
                        : milestoneStatuses[milestone.id] === 'in_progress'
                        ? 'bg-white border-[#FFA726] text-[#FFA726]'
                        : 'bg-white border-gray-300 text-gray-400'
                    }`}
                  >
                    {displayNumber}
                  </div>
                  {/* Milestone details always visible */}
                  <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 bg-white border border-gray-300 rounded px-2 py-1 shadow text-xs z-50 whitespace-nowrap">
                    <div className="font-bold text-[#4B4B4B]">{milestone.title}</div>
                    <div className="text-[#666]">{milestone.description}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {/* Legend */}
      {/* <div className="h-[60px] px-[16px] flex flex-wrap items-center justify-center gap-[12px] border-t border-[#E6E6E6] bg-[#F9F9F9] text-[10px] text-[#9F9F9F]">
        <div className="flex items-center gap-[4px]">
          <div className="w-[12px] h-[12px] bg-[#9A7BFF] rounded-full"></div>
          Goal update
        </div>
        <div className="flex items-center gap-[4px]">
          <div className="w-[12px] h-[12px] bg-[#D4FFA6] rounded-full"></div>
          Decision vote
        </div>
        <div className="flex items-center gap-[4px]">
          <div className="w-[12px] h-[12px] bg-[#FFA726] rounded-full"></div>
          Milestone achievement
        </div>
        <div className="flex items-center gap-[4px]">
          <div className="w-[20px] h-[20px] bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] rounded-full border-2 border-[#D4FFA6]"></div>
          Now
        </div>
      </div> */}
    </div>
  )
}
