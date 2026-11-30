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
  expiresIn: Mapper.int().keys('expires_in', 'expiresIn').optional(),
  refreshExpiresIn: Mapper.int().keys('refresh_expires_in', 'refreshExpiresIn').optional(),
  user: Mapper.record(userFields).keys('user', 'profile'),
})

/** 刷新响应只包含 token */
export const refreshSchema = Mapper.define({
  accessToken: Mapper.string('').keys('access_token', 'accessToken', 'token').required(),
  refreshToken: Mapper.string('').keys('refresh_token', 'refreshToken'),
  expiresIn: Mapper.int().keys('expires_in', 'expiresIn').optional(),
  refreshExpiresIn: Mapper.int().keys('refresh_expires_in', 'refreshExpiresIn').optional(),
})

const noticeFields = {
  id: Mapper.string('').keys('notice_id', 'noticeId', 'id').required(),
  title: Mapper.string('').keys('subject', 'title', 'name').required(),
  content: Mapper.string('').keys('summary', 'content', 'description'),
  read: Mapper.bool(false).keys('is_read', 'isRead', 'read'),
  createdAt: Mapper.string('').keys('created_at', 'createdAt', 'create_time', 'createTime'),
}

/** 列表响应可能包在 list / items / records 中 */
export const noticeListSchema = Mapper.define({
  items: Mapper.array(Mapper.record(noticeFields)).keys('list', 'items', 'records'),
})

export type Notice = Infer<typeof noticeListSchema>['items'][number]