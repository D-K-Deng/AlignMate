'use client'

import { useAppStore } from '@/stores/appStore'
import { useMemo, useEffect, useState, useRef } from 'react'
import { calculateLayout } from '@/lib/layoutAlgorithm'

export function MemoTree() {
  const { 
    checkpoints, 
    milestones,
    setCurrentCheckpoint,
    currentCheckpointId,
    recalculateLayout
  } = useAppStore()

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
  const currentCheckpointLineId = useMemo(() => {
    if (!currentCheckpointId) return null
    
    // Get current checkpoint's lineId
    const currentCheckpoint = checkpoints[currentCheckpointId]
    if (currentCheckpoint?.lineId) {
      return currentCheckpoint.lineId
    }
    
    // If current checkpoint doesn't have lineId, traverse up to find one
    let parentId = currentCheckpoint?.parentId
    while (parentId) {
      const parentCheckpoint = checkpoints[parentId]
      if (parentCheckpoint?.lineId) {
        return parentCheckpoint.lineId
      }
      parentId = parentCheckpoint?.parentId
    }
    
    return null
  }, [checkpoints, currentCheckpointId])
  
  // Filter milestones by current lineId and sort by timestamp
  const filteredMilestones = useMemo(() => {
    const allMilestones = Object.values(milestones)
    
    if (!currentCheckpointLineId) {
      // No lineId found: show all milestones for backward compatibility
      return allMilestones.sort((a, b) => {
        // Project Launch always first
        if (a.type === 'project-start') return -1
        if (b.type === 'project-start') return 1
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      })
    }
    
    // Show Project Launch + milestones from current lineId
    const relevantMilestones = allMilestones.filter(milestone => 
      milestone.type === 'project-start' || milestone.lineId === currentCheckpointLineId
    )
    
    // Fallback: if no non-project-start milestones found with current lineId, show all milestones
    // This handles cases where imported data has mismatched lineIds
    const nonProjectStartMilestones = relevantMilestones.filter(m => m.type !== 'project-start')
    if (nonProjectStartMilestones.length === 0 && allMilestones.length > 1) {
      console.warn('MemoTree: No milestones found for current lineId, falling back to show all milestones')
      return allMilestones.sort((a, b) => {
        // Project Launch always first
        if (a.type === 'project-start') return -1
        if (b.type === 'project-start') return 1
        return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      })
    }
    
    return relevantMilestones.sort((a, b) => {
      // Project Launch always first
      if (a.type === 'project-start') return -1
      if (b.type === 'project-start') return 1
      return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    })
  }, [milestones, currentCheckpointLineId])

  // Layout calculation - use filtered milestones
  const { connections, milestonePositions, milestoneStatuses } = useMemo(() => {
    // Convert filtered milestones array back to record for calculateLayout
    const filteredMilestonesRecord: Record<string, any> = {}
    filteredMilestones.forEach(milestone => {
      filteredMilestonesRecord[milestone.id] = milestone
    })
    return calculateLayout(checkpoints, filteredMilestonesRecord)
  }, [checkpoints, filteredMilestones])

  return (
    <div className="w-full h-full bg-white border border-[#E6E6E6] rounded-[15px] shadow-[0_0_13.1px_-7px_rgba(0,0,0,0.25)] flex flex-col">
      {/* Header */}
      <div className="h-[40px] px-[24px] flex items-center text-[#4B4B4B] font-inter font-semibold text-[12px] border-b border-[#E6E6E6]">
        MemoTree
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
            {/* Individual connection lines will be rendered below, no background line needed */}
            {/* Render all checkpoints */}
            {allCheckpoints.map((checkpoint) => {
              const isCurrentCheckpoint = checkpoint.id === currentCheckpointId
              // Ensure position exists, fallback to default if not
              const position = checkpoint.position || { x: 0, y: 0 }
              return (
                <div
                  key={checkpoint.id}
                  className="absolute"
                  style={{
                    left: `${position.x}px`,
                    top: `${position.y}px`,
                    transform: 'translate(-50%, -50%)'
                  }}
                >
                  {/* Checkpoint Node */}
                  <div
                    className={`relative w-[31px] h-[31px] rounded-full cursor-pointer hover:scale-110 transition-all duration-200 ${
                      checkpoint.isActive
                        ? isCurrentCheckpoint
                          ? 'bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] ring-2 ring-[#D4FFA6] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                          : 'bg-[radial-gradient(77.27%_77.27%_at_31.82%_22.73%,#CDCBFF_0%,#FFF4F4_100%)] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                        : 'bg-[#9E9E9E] border-2 border-[#757575] shadow-[0px_1px_8.9px_-4px_rgba(0,0,0,0.25)]'
                    }`}
                    onClick={async () => await setCurrentCheckpoint(checkpoint.id)}
                    title={checkpoint.title}
                  >
                    {/* Status indicators with smart positioning to avoid overlap */}
                    {(() => {
                      const indicators = []
                      if (checkpoint.isGoalUpdate && checkpoint.isActive) {
                        indicators.push({ type: 'goal', color: 'bg-[#9A7BFF]' })
                      }
                      if (checkpoint.hasDecisionVote && checkpoint.isActive) {
                        indicators.push({ type: 'decision', color: 'bg-[#D4FFA6]' })
                      }
                      if (checkpoint.achievesMilestone && checkpoint.isActive) {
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
            {/* Render connections */}
            {connections.map((connection, index) => {
              const fromCheckpoint = checkpoints[connection.from]
              const toCheckpoint = checkpoints[connection.to]
              if (!fromCheckpoint || !toCheckpoint) return null
              // Ensure positions exist
              const fromPosition = fromCheckpoint.position || { x: 0, y: 0 }
              const toPosition = toCheckpoint.position || { x: 0, y: 0 }
              const isMainlineConnection = connection.type === 'mainline'
              const startX = fromPosition.x
              const startY = fromPosition.y + 15 // Bottom of checkpoint
              const endX = toPosition.x
              const endY = toPosition.y - 15 // Top of checkpoint
              if (isMainlineConnection && startX === endX) {
                // Vertical line segment from bottom of one checkpoint to top of next
                const lineHeight = Math.abs(endY - startY)
                return (
                  <div
                    key={`connection-${index}`}
                    className="absolute w-[2px] bg-[#CDCBFF]"
                    style={{
                      left: `${startX}px`,
                      top: `${Math.min(startY, endY)}px`,
                      height: `${lineHeight}px`
                    }}
                  />
                )
              } else if (!isMainlineConnection) {
                // Branch connection - diagonal line from parent edge to branch edge
                const parentCenterX = fromPosition.x
                const parentCenterY = fromPosition.y
                const branchCenterX = toPosition.x
                const branchCenterY = toPosition.y
                
                // Calculate direction vector
                const deltaX = branchCenterX - parentCenterX
                const deltaY = branchCenterY - parentCenterY
                const totalLength = Math.sqrt(deltaX * deltaX + deltaY * deltaY)
                
                // Handle edge case where nodes are at the same position
                if (totalLength === 0) {
                  return null // Skip rendering if nodes overlap
                }
                
                // Node radius is ~15px, adjust start and end points to connect at node edges
                const nodeRadius = 15
                const startX = parentCenterX + (deltaX / totalLength) * nodeRadius
                const startY = parentCenterY + (deltaY / totalLength) * nodeRadius
                const endX = branchCenterX - (deltaX / totalLength) * nodeRadius
                const endY = branchCenterY - (deltaY / totalLength) * nodeRadius
                
                // Recalculate for adjusted start/end points
                const adjustedDeltaX = endX - startX
                const adjustedDeltaY = endY - startY
                const adjustedLength = Math.sqrt(adjustedDeltaX * adjustedDeltaX + adjustedDeltaY * adjustedDeltaY)
                const angle = Math.atan2(adjustedDeltaY, adjustedDeltaX) * (180 / Math.PI)
                
                // Safety checks for invalid values
                if (!isFinite(adjustedLength) || !isFinite(angle) || adjustedLength <= 0) {
                  return null // Skip rendering if calculations are invalid
                }
                
                return (
                  <div
                    key={`connection-${index}`}
                    className="absolute bg-[#CDCBFF]"
                    style={{
                      left: `${startX}px`,
                      top: `${startY}px`,
                      width: `${adjustedLength}px`,
                      height: '2px',
                      transform: `rotate(${angle}deg)`,
                      transformOrigin: '0 50%'
                    }}
                  />
                )
              }
              return null
            })}
            {/* Milestone line and nodes */}
            {filteredMilestones.length > 0 && (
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
            {filteredMilestones.map((milestone, index) => {
              const pos = milestonePositions[milestone.id] || { x: 200, y: 0 }
              
              // Calculate display number: Project Launch = 1, others start from 2
              const displayNumber = milestone.type === 'project-start' ? 1 : 
                (filteredMilestones.filter((m, i) => i < index && m.type !== 'project-start').length + 2)
              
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
                        : 'bg-white border-[#FFA726] text-[#FFA726]'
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