// Service layer logging utility

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3
}

export interface LogEntry {
  timestamp: Date
  level: LogLevel
  service: string
  method: string
  message: string
  data?: any
  error?: Error
}

class ServiceLogger {
  private logLevel: LogLevel = LogLevel.INFO
  private logs: LogEntry[] = []
  private maxLogs = 1000 // Keep last 1000 logs
  private isProduction = process.env.NODE_ENV === 'production'

  setLogLevel(level: LogLevel) {
    this.logLevel = level
  }

  private shouldLog(level: LogLevel): boolean {
    return level >= this.logLevel
  }

  private addLog(entry: LogEntry) {
    this.logs.push(entry)
    
    // Keep only the most recent logs
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs)
    }

    // Console output in development
    if (!this.isProduction) {
      this.logToConsole(entry)
    }
  }

  private logToConsole(entry: LogEntry) {
    const timestamp = entry.timestamp.toISOString()
    const prefix = `[${timestamp}] ${entry.service}.${entry.method}`
    
    switch (entry.level) {
      case LogLevel.DEBUG:
        console.debug(`${prefix} DEBUG:`, entry.message, entry.data)
        break
      case LogLevel.INFO:
        console.info(`${prefix} INFO:`, entry.message, entry.data)
        break
      case LogLevel.WARN:
        console.warn(`${prefix} WARN:`, entry.message, entry.data)
        break
      case LogLevel.ERROR:
        console.error(`${prefix} ERROR:`, entry.message, entry.error || entry.data)
        break
    }
  }

  debug(service: string, method: string, message: string, data?: any) {
    if (this.shouldLog(LogLevel.DEBUG)) {
      this.addLog({
        timestamp: new Date(),
        level: LogLevel.DEBUG,
        service,
        method,
        message,
        data
      })
    }
  }

  info(service: string, method: string, message: string, data?: any) {
    if (this.shouldLog(LogLevel.INFO)) {
      this.addLog({
        timestamp: new Date(),
        level: LogLevel.INFO,
        service,
        method,
        message,
        data
      })
    }
  }

  warn(service: string, method: string, message: string, data?: any) {
    if (this.shouldLog(LogLevel.WARN)) {
      this.addLog({
        timestamp: new Date(),
        level: LogLevel.WARN,
        service,
        method,
        message,
        data
      })
    }
  }

  error(service: string, method: string, message: string, error?: Error, data?: any) {
    if (this.shouldLog(LogLevel.ERROR)) {
      this.addLog({
        timestamp: new Date(),
        level: LogLevel.ERROR,
        service,
        method,
        message,
        error,
        data
      })
    }
  }

  // Get recent logs for debugging
  getRecentLogs(count = 50): LogEntry[] {
    return this.logs.slice(-count)
  }

  // Get logs for specific service
  getServiceLogs(service: string, count = 50): LogEntry[] {
    return this.logs
      .filter(log => log.service === service)
      .slice(-count)
  }

  // Clear logs
  clearLogs() {
    this.logs = []
  }

  // Export logs for debugging
  exportLogs(): string {
    return JSON.stringify(this.logs, null, 2)
  }
}

// Singleton instance
export const serviceLogger = new ServiceLogger()

// Development helper - expose logger to window for debugging
if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  (window as any).serviceLogger = serviceLogger
}