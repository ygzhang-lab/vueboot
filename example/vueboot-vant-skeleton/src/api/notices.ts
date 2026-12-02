import { http } from './http'
import { noticeListSchema, type Notice } from './schemas'

export async function fetchNotices(): Promise<Notice[]> {
  const { data } = await http.get<unknown>('/notices')
  return noticeListSchema.parse(data, { api: 'notices/list' }).items
}
