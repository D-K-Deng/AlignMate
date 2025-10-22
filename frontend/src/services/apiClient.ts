import { ServiceConfig, ServiceError, ServiceException, ApiResponse } from './types'

type AuthContext = {
  username?: string
  pin?: string | null
}

let authContext: AuthContext = {}

export const setAuthContext = (context: AuthContext): void => {
  authContext = {
    username: context.username || undefined,
    pin: context.pin || undefined,
  }
}

export const clearAuthContext = (): void => {
  authContext = {}
}

export const getAuthContext = (): AuthContext => ({ ...authContext })

// Default configuration
const DEFAULT_CONFIG: ServiceConfig = {
  baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000/api',
  timeout: 600000, // 10 minutes
  retries: 3,
  headers: {
    'Content-Type': 'application/json',
  }
}

export class ApiClient {
  private config: ServiceConfig
  private isProduction = process.env.NODE_ENV === 'production'

  constructor(config?: Partial<ServiceConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config }
  }

  /**
   * Make HTTP request with retry logic and error handling
   */
  private async makeRequest<T>(
    endpoint: string, 
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const url = `${this.config.baseUrl}${endpoint}`
    const { headers: optionHeaders, ...restOptions } = options

    const mergedHeaders = new Headers(this.config.headers as HeadersInit)
    if (optionHeaders) {
      const extraHeaders = new Headers(optionHeaders as HeadersInit)
      extraHeaders.forEach((value, key) => mergedHeaders.set(key, value))
    }
    if (authContext.username) {
      mergedHeaders.set('X-Align-User', authContext.username)
      if (authContext.pin) {
        mergedHeaders.set('X-Align-Pin', authContext.pin)
      } else {
        mergedHeaders.delete('X-Align-Pin')
      }
    } else {
      mergedHeaders.delete('X-Align-User')
      mergedHeaders.delete('X-Align-Pin')
    }

    const requestOptions: RequestInit = {
      ...restOptions,
      headers: mergedHeaders,
      // Add timeout using AbortController
      signal: AbortSignal.timeout(this.config.timeout),
    }

    let lastError: Error | null = null

    // Retry logic
    for (let attempt = 1; attempt <= this.config.retries; attempt++) {
      try {
        const response = await fetch(url, requestOptions)
        
        // Parse JSON response
        const data = await response.json()

        if (!response.ok) {
          throw new ServiceException(
            `HTTP_${response.status}`,
            data.message || `HTTP ${response.status}: ${response.statusText}`,
            data
          )
        }

        return data as ApiResponse<T>
      } catch (error) {
        lastError = error as Error
        
        // Don't retry on client errors (4xx) or last attempt
        if (error instanceof ServiceException && 
            error.code.startsWith('HTTP_4') || 
            attempt === this.config.retries) {
          break
        }

        // Wait before retry (exponential backoff)
        if (attempt < this.config.retries) {
          await this.delay(Math.pow(2, attempt) * 1000)
        }
      }
    }

    // If we get here, all retries failed
    throw lastError || new ServiceException('REQUEST_FAILED', 'Request failed after retries')
  }

  /**
   * GET request
   */
  async get<T>(endpoint: string, params?: Record<string, any>): Promise<ApiResponse<T>> {
    let url = endpoint
    if (params) {
      const searchParams = new URLSearchParams()
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value))
        }
      })
      url += `?${searchParams.toString()}`
    }

    return this.makeRequest<T>(url, { method: 'GET' })
  }

  /**
   * POST request
   */
  async post<T>(endpoint: string, data?: any): Promise<ApiResponse<T>> {
    return this.makeRequest<T>(endpoint, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  /**
   * PUT request
   */
  async put<T>(endpoint: string, data?: any): Promise<ApiResponse<T>> {
    return this.makeRequest<T>(endpoint, {
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  /**
   * PATCH request
   */
  async patch<T>(endpoint: string, data?: any): Promise<ApiResponse<T>> {
    return this.makeRequest<T>(endpoint, {
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    })
  }

  /**
   * DELETE request
   */
  async delete<T>(endpoint: string): Promise<ApiResponse<T>> {
    return this.makeRequest<T>(endpoint, { method: 'DELETE' })
  }

  /**
   * Helper method for delays
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  /**
   * Mock mode for development - returns mock data instead of making real requests
   */
  private mockMode = process.env.NEXT_PUBLIC_USE_MOCK_API === 'true'

  /**
   * Check if running in mock mode
   */
  isMockMode(): boolean {
    return this.mockMode
  }

  /**
   * Set mock mode (useful for testing)
   */
  setMockMode(enabled: boolean): void {
    this.mockMode = enabled
  }
}

// Singleton instance
export const apiClient = new ApiClient()

// Export for testing or custom configurations
export { DEFAULT_CONFIG }
