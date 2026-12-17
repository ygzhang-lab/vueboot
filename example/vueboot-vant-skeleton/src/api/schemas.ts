import { Mapper, type Infer } from '@vueboot/mapper'

/**
 * 同一份实体定义里配置多个候选键：
 * mock 故意混用 snake_case / camelCase，Mapper 负责统一成稳定的前端形状。
 */
const userFields = {
  id: Mapper.string('').keys('user_id', 'userId', 'id').required(),
  name: Mapper.string('未命名用户').keys('nickname', 'name', 'user_name', 'userName'),
  role: Mapper.string('普通成员').keys('role_name', 'roleName', 'role'),
  phone: Mapper.string('').keys('mobile', 'phone', 'phone_number'),
  avatar: Mapper.string('').keys('avatar_url', 'avatarUrl', 'avatar'),
}

export const userSchema = Mapper.define(userFields)

export type User = Infer<typeof userSchema>

/** 登录响应：token 字段 + 用户实体 */
export const loginSchema = Mapper.define({
  accessToken: Mapper.string('').keys('access_token', 'accessToken', 'token').required(),
  refreshToken: Mapper.string('').keys('refresh_token', 'refreshToken'),
  expiresIn: Mapper.integer().keys('expires_in', 'expiresIn').optional(),
  refreshExpiresIn: Mapper.integer().keys('refresh_expires_in', 'refreshExpiresIn').optional(),
  user: Mapper.record(userFields).keys('user', 'profile'),
})

/** 刷新响应只包含 token */
export const refreshSchema = Mapper.define({
  accessToken: Mapper.string('').keys('access_token', 'accessToken', 'token').required(),
  refreshToken: Mapper.string('').keys('refresh_token', 'refreshToken'),
  expiresIn: Mapper.integer().keys('expires_in', 'expiresIn').optional(),
  refreshExpiresIn: Mapper.integer().keys('refresh_expires_in', 'refreshExpiresIn').optional(),
})

const noticeFields = {
  id: Mapper.string('').keys('notice_id', 'noticeId', 'id').required(),
  title: Mapper.string('').keys('subject', 'title', 'name').required(),
  content: Mapper.string('').keys('summary', 'content', 'description'),
  read: Mapper.bool(false).keys('is_read', 'isRead', 'read'),
  createdAt: Mapper.string('').keys('created_at', 'createdAt', 'create_time', 'createTime'),
}

/** 枚举字段：白名单 + 候选键；levelLabel 复用同一份定义再 `.map()` 成中文 */
const noticeLevelField = Mapper.oneOf(['info', 'warning', 'critical'] as const, 'info').keys(
  'level',
  'notice_level',
  'noticeLevel',
)

const noticeLevelLabels = {
  info: '通知',
  warning: '提醒',
  critical: '紧急',
} as const

/** noticeListSchema 的字段表：在基础字段上演示 oneOf / map / raw / coerce */
const noticeListFields = {
  ...noticeFields,
  level: noticeLevelField,
  // `.map()` 会连默认值一起转换，因此兜底的 'info' 也会变成 '通知'
  levelLabel: noticeLevelField.map((level) => noticeLevelLabels[level]),
  // 原样字段：只要求非 null / undefined，不做类型校验，类型为 string[] | undefined
  attachments: Mapper.raw<string[]>([]).keys('attachments', 'files'),
  // 字符串数字也接受（"128" → 128），缺失时为 0
  views: Mapper.integer(0, { coerce: true }).keys('view_count', 'viewCount', 'views'),
}

/** 列表响应可能包在 list / items / records 中 */
export const noticeListSchema = Mapper.define({
  items: Mapper.array(Mapper.record(noticeListFields)).keys('list', 'items', 'records'),
})

export type Notice = Infer<typeof noticeListSchema>['items'][number]

/** 必填密钥：只有 `secret` / `token` 两个候选，缺失或空串都会抛 MapperError */
export const secureSchema = Mapper.define({
  secret: Mapper.string('').keys('secret', 'token').required(),
})

/** 故意缺 `id` 的 mock 用它解析，用来演示 MapperError.issues 的错误聚合 */
export const brokenNoticeSchema = Mapper.define({
  id: Mapper.string('').required(),
  title: Mapper.string('').required(),
})

/** 健康检查：只对 timestamp 强制 required，traceId / uptimeMs 允许缺失 */
export const healthSchema = Mapper.define({
  timestamp: Mapper.string('').keys('timestamp', 'time').required(),
  traceId: Mapper.string('').keys('trace_id', 'traceId'),
  uptimeMs: Mapper.integer(0, { coerce: true }).keys('uptime_ms', 'uptimeMs'),
})
