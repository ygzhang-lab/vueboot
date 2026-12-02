import { defineStore } from 'pinia'
import { readonly, shallowRef } from 'vue'

export interface ActivityEntry {
  id: number
  time: string
  source: string
  message: string
}

let sequence = 0

function nowText() {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

/** App 级事件账本：由 App.vue 中的 useEvent 写入，启动台负责展示 */
export const useActivityStore = defineStore('activity', () => {
  const entries = shallowRef<ActivityEntry[]>([])

  function push(source: string, message: string) {
    const entry: ActivityEntry = {
      id: ++sequence,
      time: nowText(),
      source,
      message,
    }
    entries.value = [entry, ...entries.value].slice(0, 8)
  }

  function clear() {
    entries.value = []
  }

  return {
    entries: readonly(entries),
    push,
    clear,
  }
})
