// Service layer exports
export { chatService, ChatService } from './ChatService'
export { consulterService, ConsulterService } from './ConsulterService'
export { checkpointService, CheckpointService } from './CheckpointService'
export { milestoneService, MilestoneService } from './MilestoneService'
export { authService, AuthService } from './AuthService'
export { apiClient, ApiClient } from './apiClient'

// Import for internal use
import { apiClient } from './apiClient'

// Service adapter and utilities
export { serviceAdapter, ServiceAdapter } from './serviceAdapter'
export { serviceLogger, LogLevel } from './logger'

// Types exports
export * from './types'

// Service configuration
export interface ServicesConfig {
  apiBaseUrl?: string
  timeout?: number
  retries?: number
  mockMode?: boolean
}

/**
 * Initialize all services with custom configuration
 */
export function initializeServices(config?: ServicesConfig) {
  if (config?.mockMode !== undefined) {
    apiClient.setMockMode(config.mockMode)
  }
  
  // Additional service configuration can be added here
  console.log('Services initialized with config:', {
    mockMode: apiClient.isMockMode(),
    ...config
  })
}

/**
 * Service health check - useful for debugging
 */
export async function checkServicesHealth() {
  const results = {
    chat: false,
    consulter: false,
    checkpoint: false,
    milestone: false,
    apiClient: false
  }

  try {
    // Test API client
    results.apiClient = true

    // In mock mode, all services should be healthy
    if (apiClient.isMockMode()) {
      results.chat = true
      results.consulter = true
      results.checkpoint = true
      results.milestone = true
      return results
    }

    // TODO: Add real health checks when backend is ready
    // These would be simple endpoint calls to verify connectivity
    
  } catch (error) {
    console.error('Service health check failed:', error)
  }

  return results
}
