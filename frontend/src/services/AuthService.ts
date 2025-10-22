import { apiClient } from './apiClient'
import { ApiResponse } from './types'

interface LoginResponseData {
  username: string
  hasPin?: boolean
}

export class AuthService {
  async login(username: string, pin?: string): Promise<ApiResponse<LoginResponseData>> {
    try {
      const response = await apiClient.post<LoginResponseData>('/auth/login', {
        username,
        pin: pin || undefined,
      })

      if (response && typeof response === 'object' && 'success' in response) {
        return response as ApiResponse<LoginResponseData>
      }

      return {
        success: true,
        data: response as unknown as LoginResponseData,
      }
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error as any).code === 'HTTP_403'
      ) {
        const pinError = new Error('Please provide the correct PIN.')
        ;(pinError as any).code = 'WRONG_PIN'
        throw pinError
      }
      throw error
    }
  }
}

export const authService = new AuthService()
