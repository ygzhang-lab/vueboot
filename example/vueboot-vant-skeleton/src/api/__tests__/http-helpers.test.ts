import { MapperError } from '@vueboot/mapper'
import type { NormalizedError } from '@vueboot/http'
import { describe, expect, it } from 'vitest'
import {
  isTransientRefreshFailure,
  mapRefreshPayload,
  summarizeError,
} from '../http-helpers'

describe('mapRefreshPayload（刷新响应适配）', () => {
  it('解析 snake_case 响应', () => {
    expect(
      mapRefreshPayload({
        access_token: 'next-access',
        refresh_token: 'next-refresh',
        expires_in: 3600,
        refresh_expires_in: 7200,
      }),
    ).toEqual({
      accessToken: 'next-access',
      refreshToken: 'next-refresh',
      expiresIn: 3600,
      refreshExpiresIn: 7200,
    })
  })

  it('兼容 camelCase 候选键', () => {
    expect(
      mapRefreshPayload({
        accessToken: 'camel-access',
        refreshToken: 'camel-refresh',
        expiresIn: 60,
        refreshExpiresIn: 120,
      }),
    ).toEqual({
      accessToken: 'camel-access',
      refreshToken: 'camel-refresh',
      expiresIn: 60,
      refreshExpiresIn: 120,
    })
  })

  it('负数 / 字符串有效期归一：clamp 到 0 后按未提供处理', () => {
    expect(
      mapRefreshPayload({
        access_token: 'a',
        expires_in: '-5',
        refresh_expires_in: '-10',
      }),
    ).toEqual({
      accessToken: 'a',
      refreshToken: undefined,
      expiresIn: undefined,
      refreshExpiresIn: undefined,
    })
  })

  it('缺少 accessToken 时抛 MapperError', () => {
    try {
      mapRefreshPayload({ refresh_token: 'only-refresh' })
      throw new Error('expected MapperError')
    } catch (error) {
      expect(error).toBeInstanceOf(MapperError)
    }
  })
})

describe('isTransientRefreshFailure（0.7.0 recoverable 判定）', () => {
  it.each([
    ['network', { kind: 'network' }, true],
    ['timeout', { kind: 'timeout' }, true],
    ['HTTP 500', { kind: 'http', status: 500 }, true],
    ['HTTP 503', { kind: 'http', status: 503 }, true],
    ['HTTP 401', { kind: 'http', status: 401 }, false],
    ['业务失败', { kind: 'business', code: 4003 }, false],
    ['取消', { kind: 'canceled' }, false],
    ['普通 Error', new Error('boom'), false],
  ])('%s', (_label, error, expected) => {
    expect(isTransientRefreshFailure(error)).toBe(expected)
  })

  it('原生 AxiosError 形状按 response.status 判定', () => {
    expect(
      isTransientRefreshFailure({
        isAxiosError: true,
        response: { status: 502 },
      }),
    ).toBe(true)
    expect(
      isTransientRefreshFailure({
        isAxiosError: true,
        response: { status: 400 },
      }),
    ).toBe(false)
  })

  it('属性读取抛错时按非瞬态处理', () => {
    const evil = {
      get kind(): unknown {
        throw new Error('boom')
      },
    }
    expect(isTransientRefreshFailure(evil)).toBe(false)
  })
})

describe('summarizeError（错误摘要）', () => {
  it('收窄 NormalizedError 字段', () => {
    const error = {
      kind: 'http',
      status: 500,
      code: 500,
      message: '请求失败',
    } satisfies Partial<NormalizedError>

    expect(summarizeError(error)).toEqual({
      kind: 'http',
      status: 500,
      code: 500,
      message: '请求失败',
    })
  })

  it('兜底普通 Error / 非对象值', () => {
    expect(summarizeError(new Error('boom'))).toEqual({
      kind: 'unknown',
      status: undefined,
      code: undefined,
      message: 'boom',
    })
    expect(summarizeError('oops')).toEqual({
      kind: 'unknown',
      message: 'oops',
    })
  })
})