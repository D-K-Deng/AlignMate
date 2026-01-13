import { Checkpoint } from '@/types'

export interface LayoutPosition {
  x: number
  y: number
}

export interface LayoutResult {
  checkpoints: Record<string, LayoutPosition>
  connections: Array<{
    from: string
    to: string
    type: 'mainline' | 'branch'
  }>
  milestonePositions: Record<string, LayoutPosition>
  milestoneStatuses: Record<string, 'completed' | 'in_progress' | 'pending'>
}

const CHECKPOINT_SPACING_Y = 80 // Vertical spacing between checkpoints
const BRANCH_OFFSET_X = -80 // Horizontal offset for branch checkpoints
const MAINLINE_X = 0 // X position for mainline checkpoints
const MILESTONE_X = 120 // X position for milestones
// Position occupancy management for collision detection
class PositionManager {
  private occupiedPositions = new Set<string>()
  
  addPosition(x: number, y: number): void {
    this.occupiedPositions.add(`${x},${y}`)
  }
  
  isOccupied(x: number, y: number): boolean {
    return this.occupiedPositions.has(`${x},${y}`)
  }
  
  clear(): void {
    this.occupiedPositions.clear()
  }
  
  findAvailableXPosition(targetY: number, baseX: number): number {
    let currentX = baseX
    while (this.isOccupied(currentX, targetY)) {
      currentX -= 80 // Move further left
    }
    return currentX
  }
}

/**
 * Calculate layout positions for all checkpoints in a tree structure
 * with support for branching based on checkpoint.type
 */
export function calculateLayout(
  _checkpoints: Record<string, Checkpoint>,
  milestones?: Record<string, any>,
  currentCheckpointId?: string,
  forceHistoricalView: boolean = false
): LayoutResult {
  const result: LayoutResult = {
    checkpoints: {},
    connections: [],
    milestonePositions: {},
    milestoneStatuses: {}
  }

  // Initialize position manager for collision detection
  const positionManager = new PositionManager()

  // Build parent-children relationships
  const checkpointsByParent: Record<string, Checkpoint[]> = {}
  Object.values(_checkpoints).forEach(checkpoint => {
    const pid = checkpoint.parentId ?? 'root'
    if (!checkpointsByParent[pid]) {
      checkpointsByParent[pid] = []
    }
    checkpointsByParent[pid].push(checkpoint)
  })

  // Sort children by timestamp to maintain order
  Object.keys(checkpointsByParent).forEach(parentId => {
    checkpointsByParent[parentId].sort((a, b) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    )
  })

  // Track branch counts for positioning
  const branchCountByParent: Record<string, number> = {}

  // Layout children recursively
  function layoutChildren(parentId: string, parentPosition: LayoutPosition, isRoot: boolean = false) {
    const children = checkpointsByParent[parentId] || []
    let normalChildIndex = 0
    
    children.forEach(checkpoint => {
      let x: number, y: number, connectionType: 'mainline' | 'branch'

      if (checkpoint.type === 'branch') {
        // Branch checkpoint: positioned to the left of parent
        if (!branchCountByParent[parentId]) {
          branchCountByParent[parentId] = 0
        }
        branchCountByParent[parentId]++
        
        const baseX = parentPosition.x + BRANCH_OFFSET_X - (branchCountByParent[parentId] - 1) * 80
        y = parentPosition.y + CHECKPOINT_SPACING_Y
        
        // Use collision detection for branch nodes
        x = positionManager.findAvailableXPosition(y, baseX)
        connectionType = 'branch'
      } else {
        // Normal checkpoint: check if it needs collision detection
        x = parentPosition.x
        y = parentPosition.y + CHECKPOINT_SPACING_Y + (normalChildIndex * CHECKPOINT_SPACING_Y)
        normalChildIndex++
        connectionType = 'mainline'
        
        // Apply collision detection for all normal nodes
        x = positionManager.findAvailableXPosition(y, x)
      }

      // Record the position as occupied
      positionManager.addPosition(x, y)
      result.checkpoints[checkpoint.id] = { x, y }

      // Add connection from parent to child (skip if parent is root)
      if (!isRoot) {
        result.connections.push({
          from: parentId,
          to: checkpoint.id,
          type: connectionType
        })
      }

      // Recursively layout this checkpoint's children
      layoutChildren(checkpoint.id, { x, y })
    })
  }

  // Start with root checkpoints
  const rootCheckpoints = checkpointsByParent['root'] || []
  rootCheckpoints.forEach((checkpoint, index) => {
    const position = {
      x: MAINLINE_X,
      y: index * CHECKPOINT_SPACING_Y
    }
    
    // Record root position as occupied
    positionManager.addPosition(position.x, position.y)
    result.checkpoints[checkpoint.id] = position
    layoutChildren(checkpoint.id, position, false)
  })

  // Layout milestones with dynamic positioning based on current path
  if (milestones) {
    // Filter milestones to only show those belonging to the current checkpoint's lineId
    let filteredMilestones = Object.values(milestones)
    
    if (currentCheckpointId) {
      const currentCheckpoint = _checkpoints[currentCheckpointId]
      const currentLineId = currentCheckpoint?.lineId
      
      if (currentLineId) {
        // Only show milestones with the same lineId as current checkpoint
        filteredMilestones = filteredMilestones.filter((milestone: any) => 
          milestone.lineId === currentLineId || milestone.type === 'project-start'
        )
      }
    }
    
    const milestoneList = filteredMilestones.sort((a, b) => {
      if (a.type === 'project-start') return -1
      if (b.type === 'project-start') return 1
      const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Number.MAX_SAFE_INTEGER
      const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Number.MAX_SAFE_INTEGER
      if (orderA !== orderB) return orderA - orderB
      return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    })
    
    // Get current path from root to current checkpoint
    const getCurrentPath = (currentCheckpointId: string | undefined): string[] => {
      if (!currentCheckpointId) return []
      
      const path: string[] = []
      let current = _checkpoints[currentCheckpointId]
      
      while (current) {
        path.unshift(current.id)
        if (!current.parentId) break
        current = _checkpoints[current.parentId]
      }
      
      return path
    }
    
    // Use the explicitly selected checkpoint to determine current path
    const currentPath = getCurrentPath(currentCheckpointId)
    const currentPathSet = new Set(currentPath.map((id) => String(id)))
    const isHistoricalView =
      forceHistoricalView ||
      (!!currentCheckpointId && !!checkpointsByParent[currentCheckpointId]?.length)
    
    
    // Calculate dynamic status for each milestone based on current path
    const calculateMilestoneStatus = (milestone: any, currentPath: string[]) => {
      const rawStatus = typeof milestone.status === 'string' ? milestone.status.toLowerCase() : ''
      if (!isHistoricalView && (rawStatus === 'completed' || rawStatus === 'in_progress' || rawStatus === 'pending')) {
        return rawStatus as 'completed' | 'in_progress' | 'pending'
      }

      // Special handling for project-start milestone - always completed if project has started
      if (milestone.type === 'project-start') {
        return 'completed'
      }
      
      const milestoneCheckpoints = (milestone.checkpoints || []).map((cpId: string) => String(cpId))
      if (milestoneCheckpoints.length === 0) return 'pending'
      
      // Check if any checkpoint with achievesMilestone=true is in the path
      const achievingCheckpoints = milestoneCheckpoints.filter((cpId: string) => {
        const checkpointId = String(cpId)
        const cp = _checkpoints[checkpointId]
        return cp && cp.achievesMilestone && currentPathSet.has(checkpointId)
      })
      
      if (achievingCheckpoints.length > 0) return 'completed'
      
      // Check if any checkpoint of this milestone is in the path
      const checkpointsInPath = milestoneCheckpoints.filter((cpId: string) => currentPathSet.has(String(cpId)))
      if (checkpointsInPath.length > 0) return 'in_progress'
      
      return 'pending'
    }
    
    // Calculate positions based on dynamic status
    const spacing = 33 // Smaller spacing for tighter stacking
    
    // Find the last in_progress or completed milestone to determine follow position
    let followPosition = 50 // Default starting position
    let hasActiveMovement = false
    
    milestoneList.forEach((milestone) => {
      const dynamicStatus = calculateMilestoneStatus(milestone, currentPath)
      // Store the calculated status
      result.milestoneStatuses[milestone.id] = dynamicStatus
      
      if (dynamicStatus === 'completed') {
        // Completed milestone: position at the achieving checkpoint
        const achievingCheckpoints = (milestone.checkpoints || [])
          .map((cpId: string) => String(cpId))
          .filter((cpId: string) => {
            const cp = _checkpoints[cpId]
            return cp && currentPathSet.has(cpId)
          })
          .map((cpId: string) => ({ id: cpId, position: result.checkpoints[cpId] }))
          .filter((cp: any) => cp.position)
          .sort((a: any, b: any) => b.position.y - a.position.y) // Last one (highest Y)
        
        if (achievingCheckpoints.length > 0) {
          const yPos = achievingCheckpoints[0].position.y
          result.milestonePositions[milestone.id] = { x: MILESTONE_X, y: yPos }
          followPosition = yPos + spacing // Update follow position for subsequent milestones
          hasActiveMovement = true
        } else {
          result.milestonePositions[milestone.id] = { x: MILESTONE_X, y: followPosition }
          followPosition += spacing
        }
      } else if (dynamicStatus === 'in_progress') {
        // In-progress milestone: position at the current progress point
        const currentCheckpointInMilestone = (milestone.checkpoints || [])
          .map((cpId: string) => String(cpId))
          .filter((cpId: string) => currentPathSet.has(cpId))
          .map((cpId: string) => ({ id: cpId, position: result.checkpoints[cpId], pathIndex: currentPath.indexOf(cpId) }))
          .filter((cp: any) => cp.position)
          .sort((a: any, b: any) => b.pathIndex - a.pathIndex)[0] // Latest in path
        
        if (currentCheckpointInMilestone) {
          const yPos = currentCheckpointInMilestone.position.y
          result.milestonePositions[milestone.id] = { x: MILESTONE_X, y: yPos }
          followPosition = yPos + spacing // Update follow position for subsequent milestones
          hasActiveMovement = true
        } else {
          result.milestonePositions[milestone.id] = { x: MILESTONE_X, y: followPosition }
          followPosition += spacing
        }
      } else {
        // Pending milestone: follow the last active milestone or stack
        result.milestonePositions[milestone.id] = { x: MILESTONE_X, y: followPosition }
        followPosition += spacing
      }
    })
  }

  return result
}

/**
 * Update checkpoint positions in the checkpoint
 *  objects
 */
export function updateCheckpointPositions(
  checkpoints: Record<string, Checkpoint>,
  layoutResult: LayoutResult
): Record<string, Checkpoint> {
  const updatedCheckpoints = { ...checkpoints }

  Object.entries(layoutResult.checkpoints).forEach(([checkpointId, position]) => {
    if (updatedCheckpoints[checkpointId]) {
      updatedCheckpoints[checkpointId] = {
        ...updatedCheckpoints[checkpointId],
        position
      }
    }
  })

  return updatedCheckpoints
}

/**
 * Recalculate which checkpoints are active based on current checkpoint selection
 */
export function calculateActiveCheckpoints(
  checkpoints: Record<string, Checkpoint>,
  currentCheckpointId: string | null
): {
  updatedCheckpoints: Record<string, Checkpoint>
  activeBranchId: string | null
} {
  const updatedCheckpoints = { ...checkpoints }
  let activeBranchId: string | null = null

  // First, set all checkpoints to inactive
  Object.keys(updatedCheckpoints).forEach(checkpointId => {
    updatedCheckpoints[checkpointId] = {
      ...updatedCheckpoints[checkpointId],
      isActive: false
    }
  })

  if (!currentCheckpointId) {
    return { updatedCheckpoints, activeBranchId }
  }

  // Build path from current checkpoint back to root
  const activePath: string[] = []
  let current = updatedCheckpoints[currentCheckpointId]
  
  while (current) {
    activePath.unshift(current.id)
    if (!current.parentId) break
    current = updatedCheckpoints[current.parentId]
  }

  // Mark all checkpoints in the active path as active
  activePath.forEach(checkpointId => {
    updatedCheckpoints[checkpointId] = {
      ...updatedCheckpoints[checkpointId],
      isActive: true
    }
  })

  return { updatedCheckpoints, activeBranchId }
}
