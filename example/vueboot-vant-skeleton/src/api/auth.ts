import { http } from './http'
import { loginSchema, userSchema, type User } from './schemas'

export async function loginRequest(account: string, password: string) {
  const { data } = await http.post<unknown>(
    '/auth/login',
    { account, password },
    { skipAuth: true },
  )
  return loginSchema.parse(data, { api: 'auth/login' })
}

export async function fetchProfile(): Promise<User> {
  const { data } = await http.get<unknown>('/user/profile')
  return userSchema.parse(data, { api: 'user/profile' })
}

export async function logoutRequest(): Promise<void> {
  await http.post('/auth/logout')
}
