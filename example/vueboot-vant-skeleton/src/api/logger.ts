import type { EventLogger } from '@vueboot/event'
import type { HttpLogger } from '@vueboot/http'
import { shallowRef } from 'vue'

/**
 * 示例项目的日志出口：
 * - httpLogger / eventLogger 满足 @vueboot/* 的日志契约（结构兼容，不依赖包内部实现）
 * - httpLogs 是模块级 shallowRef，视图可直接读取；写入用整体替换以触发更新
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  id: number
  time: string
  scope: string
  level: LogLevel
  message: string
  data?: unknown
}

/** 日志面板最多保留的条数 */
const MAX_LOGS = 30
let sequence = 0

export const httpLogs = shallowRef<LogEntry[]>([])

function write(
  scope: string,
  level: LogLevel,
  message: string,
  data?: unknown,
): void {
  sequence += 1
  const entry: LogEntry = {
    id: sequence,
    time: new Date().toISOString(),
    scope,
    level,
    message,
    data,
  }
  httpLogs.value = [entry, ...httpLogs.value].slice(0, MAX_LOGS)
}

function createLogger(scope: string): HttpLogger {
  return {
    debug: (message, data) => write(scope, 'debug', message, data),
    info: (message, data) => write(scope, 'info', message, data),
    warn: (message, data) => write(scope, 'warn', message, data),
    error: (message, data) => write(scope, 'error', message, data),
    child: (next) => createLogger(`${scope}.${next}`),
  }
}

/** 主实例日志写 scope 'http'；插件内部的 child('refresh') 会写 scope 'refresh' */
export const httpLogger: HttpLogger = createLogger('http')

/** event 包只消费 error(message, data) */
export const eventLogger: EventLogger = {
  error: (message, data) => write('event', 'error', message, data),
}

export function clearHttpLogs(): void {
  httpLogs.value = []
}
