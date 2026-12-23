/** 示例内置的五个子包介绍数据（内容与各包 README 保持一致） */

export interface PackageDocLink {
  label: string
  url: string
}

export interface PackageDoc {
  id: string
  name: string
  title: string
  tagline: string
  description: string
  peer: string
  install: string
  highlights: string[]
  example: {
    label: string
    code: string
  }
  links: PackageDocLink[]
}

const repoBase = 'https://github.com/ygzhang-lab/vueboot'

export const packageDocs: PackageDoc[] = [
  {
    id: 'http',
    name: '@vueboot/http',
    title: '状态化 HTTP 客户端',
    tagline: '基于 Axios 的会话管理：JWT、刷新编排、持久化、跨 Tab 与错误归一化。',
    description:
      '把前端接入后端时最易出错的登录态逻辑收口到一个可装配的客户端：一个 createHttp 同时创建认证实例、无认证刷新实例、会话核心与清理函数；业务层只负责接口配置、刷新请求与 token 字段适配。',
    peer: 'axios ^1.7',
    install: 'pnpm add @vueboot/http axios',
    highlights: [
      'JWT / JWT + API-KEY / API-KEY 三种认证组合',
      '单飞刷新、版本守卫、冷却隔离与重放上限，避免并发 401 与递归刷新',
      '三种持久化策略，支持跨 Tab 同步与 Web Locks 刷新单飞',
      '响应信封自动解包、NormalizedError 错误归一化与只读会话视图',
    ],
    example: {
      label: '装配客户端与会话',
      code: `import { createHttp } from '@vueboot/http'

const { http, session } = createHttp({
  baseURL: '/api',
  storage: { key: 'app.auth', strategy: 'same' },
  refresh: async ({ http, refreshToken, signal }) => {
    const { data } = await http.post(
      '/auth/refresh',
      { refreshToken },
      { signal, skipAuth: true },
    )
    return { accessToken: data.access_token, refreshToken: data.refresh_token }
  },
})

await session.restore()
session.login(tokens)`,
    },
    links: [
      { label: '用法文档（README）', url: `${repoBase}/tree/main/packages/http#readme` },
      { label: '接口参考（API）', url: `${repoBase}/blob/main/packages/http/docs/API.md` },
      { label: 'npm 页面', url: 'https://www.npmjs.com/package/@vueboot/http' },
    ],
  },
  {
    id: 'event',
    name: '@vueboot/event',
    title: '类型安全事件总线',
    tagline: '基于 EffectScope 自动清理，多 App / SSR 可隔离。',
    description:
      '组件内在 setup 同步阶段注册的监听随组件卸载自动清理，组件外可手动管理；单个 handler 抛错不影响其他监听器。核心 EventManager 同构、零第三方依赖，也可通过 @vueboot/event/core 脱离 Vue 使用。',
    peer: 'vue ^3.2',
    install: 'pnpm add @vueboot/event vue',
    highlights: [
      'useEvent / useEventOnce 随组件卸载自动 off，避免监听器泄漏',
      '事件名与参数由 TypeScript 类型推导',
      '支持多 App 与 SSR 隔离；@vueboot/event/core 可用于 Node / Worker',
      '单监听器抛错只记录日志，不影响后续监听器',
    ],
    example: {
      label: '组件内自动清理的监听',
      code: `import { EventPlugin, useEvent, eventBus } from '@vueboot/event'

app.use(EventPlugin)

// useEvent 必须在组件 setup 同步阶段调用
useEvent('user:update', (user) => console.log(user))

eventBus.emit('user:update', user)`,
    },
    links: [
      { label: '用法文档（README）', url: `${repoBase}/tree/main/packages/event#readme` },
      { label: '接口参考（API）', url: `${repoBase}/blob/main/packages/event/docs/API.md` },
      { label: 'npm 页面', url: 'https://www.npmjs.com/package/@vueboot/event' },
    ],
  },
  {
    id: 'composables',
    name: '@vueboot/composables',
    title: '环境状态与请求封装',
    tagline: '模块级只读响应式状态：主题、横竖屏、User-Agent 与 HTTP 请求句柄。',
    description:
      '把每个 Vue 3 项目都要写一遍的环境判断收敛成两行调用：主题（auto / light / dark）、横竖屏、视口尺寸与 UA 解析。另有 use-http 子路径提供响应式请求句柄 useHttp 与 Promise 风格的 useHttpPromise。',
    peer: 'vue ^3.5（use-http 可选 axios ^1.7）',
    install: 'pnpm add @vueboot/composables vue',
    highlights: [
      'useEnvironment 管理主题（含跨标签页同步）与横竖屏',
      'useUserAgent 解析系统 / 浏览器 / 内核 / App 容器',
      'setupEnvironment 对接第三方 UI 的亮色 / 暗色 class',
      'user-agent / orientation / environment / use-user-agent / use-http 独立子路径入口',
    ],
    example: {
      label: '读取环境与 UA 状态',
      code: `import { useEnvironment, useUserAgent } from '@vueboot/composables'

const env = useEnvironment()
const ua = useUserAgent()

env.isPortrait // boolean，已解包，不要写 .value
ua.isWeChat`,
    },
    links: [
      {
        label: '用法文档（README）',
        url: `${repoBase}/tree/main/packages/composables#readme`,
      },
      {
        label: '接口参考（API）',
        url: `${repoBase}/blob/main/packages/composables/docs/API.md`,
      },
      { label: 'npm 页面', url: 'https://www.npmjs.com/package/@vueboot/composables' },
    ],
  },
  {
    id: 'mapper',
    name: '@vueboot/mapper',
    title: '零依赖字段映射',
    tagline: '候选键按序回退、类型不符兜底、原型链安全、错误一次性聚合。',
    description:
      '专治接口返回结构不稳定：同一份数据换个后端就字段改名、数字给成字符串、字段时有时无。链式 MapperQuery 适合单值取值，声明式 Mapper.define 适合实体映射，两者共享同一套候选解析与转换规则。',
    peer: '无',
    install: 'pnpm add @vueboot/mapper',
    highlights: [
      'MapperQuery 链式取值：候选键按序回退，遇到第一个匹配即返回',
      'Mapper.define 声明式实体映射：一次解析并聚合全部错误',
      'MapperError.issues 逐条列出字段路径与失败原因',
      '零依赖纯函数，不访问 DOM，可用于 Node / SSR',
    ],
    example: {
      label: '链式取值与实体映射',
      code: `import { MapperQuery, Mapper } from '@vueboot/mapper'

const name = MapperQuery(api)
  .keys('nickname', 'name', ['user', 'displayName'])
  .string('匿名')

const card = Mapper.define({
  cardId: Mapper.integer().required(),
  isLimit: Mapper.bool(),
})`,
    },
    links: [
      { label: '用法文档（README）', url: `${repoBase}/tree/main/packages/mapper#readme` },
      { label: '接口参考（API）', url: `${repoBase}/blob/main/packages/mapper/docs/API.md` },
      { label: 'npm 页面', url: 'https://www.npmjs.com/package/@vueboot/mapper' },
    ],
  },
  {
    id: 'helper',
    name: '@vueboot/helper',
    title: '通用工具函数',
    tagline: '断言、验证、字符串、数字格式化、随机、对象函数与颜色工具。',
    description:
      '把日常业务里反复重写的判断、转换、格式化、随机与组合逻辑收敛成一组具名导出的纯函数。不依赖 Vue、不访问 DOM，可在 Node / SSR / 浏览器使用，具名导入可 tree-shake。',
    peer: '无',
    install: 'pnpm add @vueboot/helper',
    highlights: [
      '断言：类型收窄、范围 / 精度 / 整数 / 成员范围断言与 assertTo* 返回包装',
      '验证：空值、邮箱、URL、手机号、身份证、统一社会信用代码等',
      '字符串 / 数字：命名转换、按码点截断、脱敏、区间、金额 / 字节 / K·W 格式化',
      '深拷贝合并、防抖节流、随机工具与颜色计算（HEX / rgb / OKLCH / 对比度 / 色差）',
    ],
    example: {
      label: '常用工具调用',
      code: `import { isEmpty, isEmail, camelCase, rangeClamp, assertToInteger } from '@vueboot/helper'

isEmpty('  ') // false —— 空白字符串不算空
isEmail('dev@example.com') // true
camelCase('user_profile-name') // 'userProfileName'
rangeClamp(120, 0, 100) // 100
assertToInteger('42', { coerce: true }) // 42`,
    },
    links: [
      { label: '用法文档（README）', url: `${repoBase}/tree/main/packages/helper#readme` },
      { label: '接口参考（API）', url: `${repoBase}/blob/main/packages/helper/docs/API.md` },
      { label: 'npm 页面', url: 'https://www.npmjs.com/package/@vueboot/helper' },
    ],
  },
]

export function findPackageDoc(id: string | string[] | undefined): PackageDoc | undefined {
  const key = Array.isArray(id) ? id[0] : id
  return packageDocs.find((item) => item.id === key)
}