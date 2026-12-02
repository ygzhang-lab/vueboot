// 原生 tsc / 未启用 Volar 的编辑器无法识别 .vue 模块，
// 这里提供通配声明；vue-tsc 仍会解析真实 SFC 类型。
declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}
