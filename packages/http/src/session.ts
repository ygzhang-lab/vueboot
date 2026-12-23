/**
 * Session —— 会话领域核心。
 *
 * 合并了状态、事件、持久化、过期调度、刷新编排与启动恢复：
 * - token 的唯一数据源；业务层只通过本对象读写
 * - 显式 restore() 完成水合、跨 tab 同步、过期调度与静默刷新
 * - 刷新单飞 + 会话代际守卫：并发请求只刷新一次，旧会话结果不会覆盖新会话
 * - 跨 tab 刷新互斥：支持 Web Locks 时同一存储的多个 tab 串行刷新，锁内先重读存储
 * - 失败冷却按原因拆分：proactive 短冷却，unauthorized 使用常规冷却，bootstrap 不写冷却
 * - 刷新失败只派发 invalid / refresh-failed 事件，不自动登出（由业务决定跳转）；
 *   invalid payload 携带脱敏 error 与 recoverable，业务可据此区分瞬态失败与权威失效
 */
import type {
  AuthTokens,
  RefreshReason,
  SessionStorage,
  TokenSnapshot,
  TokenStatus,
} from "./types";
import { sanitizeErrorForPayload } from "./errors";
import { warnDev } from "./dev-warning";
import { hasControlChars } from "./header-safety";

/** refreshToken 自身状态；missing 表示当前策略下本地没有 refreshToken（如 cookie 模式） */
export type RefreshTokenStatus =
  | "missing"
  | "valid"
  | "expiring"
  | "expired"
  | "unknown";

export interface SessionEventPayload {
  type: SessionEventType;
  snapshot: TokenSnapshot;
  previous: TokenSnapshot | null;
  /** 事件原因；refresh-failed 并发时可能是 "proactive+unauthorized" 这样的汇总值 */
  reason?: string;
  /** invalid / refresh-failed 携带：失败原因，已脱敏 */
  error?: unknown;
  /**
   * invalid / refresh-failed 携带：本次失败是否可能自愈。
   * - true：客户端主动刷新（bootstrap / proactive）遇到瞬态失败（network / timeout / HTTP >= 500），
   *   通常不应据此登出；
   * - false：权威失效（unauthorized）、本地凭据缺失或非瞬态错误；
   * - undefined：未经判定（如手动调用 markInvalid）。
   */
  recoverable?: boolean;
}

export type SessionEventType =
  | "change"
  | "hydrate"
  | "login"
  | "refresh"
  | "expire"
  | "invalid"
  | "clear"
  | "refresh-failed";

/** 已知会话事件集合：on 对未知类型抛错，off 静默忽略 */
const SESSION_EVENT_TYPES: ReadonlySet<SessionEventType> = new Set([
  "change",
  "hydrate",
  "login",
  "refresh",
  "expire",
  "invalid",
  "clear",
  "refresh-failed",
]);

/** 负数秒数是非法的有效期；非数字仍按「未提供」处理，保持既有兜底语义 */
function assertNonNegativeSeconds(value: unknown, label: string): void {
  if (typeof value === "number" && Number.isFinite(value) && value < 0) {
    throw new RangeError(`[session] ${label} must not be negative`);
  }
}

export type RestoreStatus =
  | "anonymous"
  | "authenticated"
  | "refreshed"
  | "expired";

/** 启动恢复过程中刷新尝试的结果 */
export type RestoreRefresh =
  /** token 可用，未尝试刷新 */
  | "not-needed"
  /** 需要刷新，但未配置 refresh 回调 */
  | "no-handler"
  /** 需要刷新，但本地没有 refreshToken（非 cookie 模式） */
  | "no-token"
  | "succeeded"
  | "failed";

export interface RestoreResult {
  /**
   * 身份恢复结果：
   * - anonymous：没有任何 token
   * - authenticated：有可用 token（含 expiring / unknown，或刷新失败但仍可用）
   * - refreshed：启动刷新成功且结果可用
   * - expired：有 token，但 accessToken 已不可用
   */
  status: RestoreStatus;
  tokenStatus: TokenStatus;
  /** 刷新尝试的结果；需要区分“刷新失败”与“token 不可用”时看这里 */
  refresh: RestoreRefresh;
  /** 等价于 session.isAuthenticated()，建议业务用它判断能否访问受保护页面 */
  authenticated: boolean;
  /** refresh 为 failed / no-handler / no-token 时的原始错误 */
  error?: unknown;
}

export interface RestoreOptions {
  /** cookie 模式：本地无 token 时也尝试一次刷新，用于按需探测会话 */
  cookieProbe?: boolean;
}

/** 恢复事务的意图与决策状态；closed 后 probe 不再加入该事务，避免被已定的匿名结果短路 */
interface RecoveryGate {
  probeRequested: boolean;
  closed: boolean;
}

export type SessionRefresh = (
  refreshToken: string | undefined,
  signal: AbortSignal,
  reason: RefreshReason,
) => Promise<AuthTokens>;

export interface SessionOptions {
  /**
   * 会话持久化适配器（`SessionStorage`），与浏览器 `localStorage` / `sessionStorage` 无关。
   * null / 省略表示不持久化（纯内存）；createHttp 会按 `storage` 配置构造适配器传入或传 null。
   */
  storage?: SessionStorage | null;
  refresh?: SessionRefresh;
  /** refreshToken 只存在于 httpOnly cookie（strategy = 'omit'） */
  cookieMode?: boolean;
  /** 刷新超时，默认 10s；超时会 abort signal */
  refreshTimeoutMs?: number;
  /** unauthorized / bootstrap 失败冷却，默认 10s */
  refreshCooldownMs?: number;
  /** proactive 失败冷却，默认 3s；不阻塞 401 刷新 */
  proactiveCooldownMs?: number;
  /**
   * getStatus / isExpiringSoon / getRefreshTokenStatus 的默认临近过期阈值（毫秒），
   * 同时用于 accessToken / refreshToken 的视图 expiring 时间边界调度；默认 60s
   */
  expiringThresholdMs?: number;
  /**
   * invalid / refresh-failed 的 `recoverable` 判定。
   *
   * @param error 本次刷新失败的错误（createHttp 链路下通常是 NormalizedError）
   * @param reasons 本次刷新参与的所有原因（并发时可能多于一个）
   * @returns 是否可按「可自愈的瞬态失败」处理；只认严格 `true`
   *
   * 默认规则：`reasons` 含 `unauthorized` → false；否则 network / timeout /
   * HTTP >= 500 → true。需要放宽（例如把 401 后的网络超时也视为可自愈）时传入自定义函数。
   */
  isRecoverableError?: (
    error: unknown,
    reasons: readonly RefreshReason[],
  ) => boolean;
  /**
   * 跨 tab 刷新互斥使用的 Web Locks 名称；`false` 关闭。
   * 默认 `"vueboot:http:refresh"`；`createHttp` 会按 storage key 派生。
   * 没有 `storage` 适配器或环境没有 `navigator.locks`（SSR / 非安全上下文 /
   * 旧浏览器）时自动跳过，行为与未启用时一致。
   */
  refreshLockName?: string | false;
}

/**
 * Session 的只读状态视图，可安全用于界面展示或响应式状态。
 *
 * 所有时间字段的单位都是**秒**。accessToken / refreshToken 故意不暴露，
 * 避免凭据随视图进入界面状态、日志或调试工具；字段均为原始值，不含嵌套对象。
 */
export interface SessionView {
  readonly tokenStatus: TokenStatus;
  readonly authenticated: boolean;
  readonly refreshTokenStatus: RefreshTokenStatus;
  /** accessToken 过期时间（秒）；未提供时为 undefined */
  readonly expiresAt?: number;
  /** refreshToken 过期时间（秒）；未提供时为 undefined */
  readonly refreshExpiresAt?: number;
  readonly version: number;
  readonly sessionId?: string;
}

type Listener = (payload: SessionEventPayload) => void;
type ViewListener = (view: SessionView) => void;

const EMPTY: TokenSnapshot = { tokenType: "Bearer", version: 0 };

const DEFAULT_REFRESH_COOLDOWN_MS = 10_000;
const DEFAULT_PROACTIVE_COOLDOWN_MS = 3_000;

const MAX_TIMEOUT_MS = 2_147_483_647;

/** 从一次 token 状态采样派生登录态：expiring / unknown 仍交给 401 兜底 */
function isAuthenticatedStatus(status: TokenStatus): boolean {
  return status === "valid" || status === "expiring" || status === "unknown";
}

function normalizeExpiresAt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return value;
}

function normalizeToken(value: unknown): string | undefined {
  // 空字符串按「没有 token」处理，避免 Authorization: "Bearer "
  return typeof value === "string" && value ? value : undefined;
}

function createSessionId(): string {
  const cryptoRef = globalThis.crypto as
    | { randomUUID?: () => string }
    | undefined;
  if (typeof cryptoRef?.randomUUID === "function") {
    return cryptoRef.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 版本号必须是安全正整数且不能贴近 MAX_SAFE_INTEGER，否则 nextVersion 会饱和导致跨 tab 同步失效 */
function normalizeVersion(value: unknown): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value < Number.MAX_SAFE_INTEGER
    ? value
    : 0;
}

/** 毫秒配置：非负有限数字才采用（0 是合法值，表示关闭对应定时器 / 冷却） */
function normalizeDuration(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

/** 阈值允许负数（表示不提前判定），接受任意有限数字 */
function normalizeThreshold(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

/** 时间戳参数：非有限数字回落到当前时间，避免 NaN 比较静默失效 */
function normalizeNow(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : Date.now();
}

function toReason(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function normalizeRefreshReason(value: unknown): RefreshReason {
  return value === "bootstrap" || value === "unauthorized"
    ? value
    : "proactive";
}

function isStorageAdapter(value: unknown): value is SessionStorage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const adapter = value as Partial<SessionStorage>;
    return (
      typeof adapter.read === "function" &&
      typeof adapter.write === "function" &&
      (adapter.subscribe === undefined ||
        typeof adapter.subscribe === "function")
    );
  } catch {
    // Proxy / 抛错 getter：形状不可判定，按非法适配器处理
    return false;
  }
}

function normalizeSnapshot(raw: unknown): TokenSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const snapshot = raw as Partial<TokenSnapshot>;
  const accessToken = normalizeToken(snapshot.accessToken);
  const refreshToken = normalizeToken(snapshot.refreshToken);
  if (!accessToken && !refreshToken) return null;
  return {
    accessToken,
    refreshToken,
    tokenType:
      typeof snapshot.tokenType === "string" && snapshot.tokenType
        ? snapshot.tokenType
        : "Bearer",
    expiresAt: normalizeExpiresAt(snapshot.expiresAt),
    refreshExpiresAt: normalizeExpiresAt(snapshot.refreshExpiresAt),
    sessionId:
      typeof snapshot.sessionId === "string" && snapshot.sessionId
        ? snapshot.sessionId
        : undefined,
    version: normalizeVersion(snapshot.version),
  };
}

function refreshError(kind: "timeout" | "unknown", message: string): Error {
  const error = new Error(message);
  Object.assign(error, { kind });
  return error;
}

/**
 * 默认瞬态判定：只有传输层抖动视为「可自愈」。
 * createHttp 链路下 error 是 NormalizedError；直接使用 Session 时业务可能抛
 * 原生 AxiosError 或普通 Error，因此按属性鸭子类型判断，读取异常按 false。
 */
function isTransientRefreshError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  try {
    const candidate = error as {
      kind?: unknown;
      status?: unknown;
      response?: { status?: unknown };
    };
    if (candidate.kind === "network" || candidate.kind === "timeout") {
      return true;
    }
    if (candidate.kind === "http") {
      return typeof candidate.status === "number" && candidate.status >= 500;
    }
    // 原生 AxiosError 没有归一化的 kind，退回 HTTP 状态码
    const status = candidate.response?.status;
    return typeof status === "number" && status >= 500;
  } catch {
    return false;
  }
}

interface LockManagerLike {
  request<T>(
    name: string,
    options: { signal?: AbortSignal },
    callback: (lock: unknown) => Promise<T> | T,
  ): Promise<T>;
}

/** Web Locks 仅在支持的浏览器 / 安全上下文可用；不可用时静默回退到无锁路径 */
function getLockManager(): LockManagerLike | null {
  try {
    if (typeof navigator === "undefined") return null;
    const locks = (navigator as unknown as { locks?: LockManagerLike }).locks;
    return locks && typeof locks.request === "function" ? locks : null;
  } catch {
    return null;
  }
}

/** 跨 tab 采纳存储快照时，要求 accessToken 存在且未过期（无 expiresAt 视为可用） */
function hasUsableAccessToken(snapshot: TokenSnapshot): boolean {
  if (!snapshot.accessToken) return false;
  if (snapshot.expiresAt === undefined) return true;
  return snapshot.expiresAt * 1000 > Date.now();
}

/**
 * 会话核心：token 的唯一数据源，负责状态、事件、持久化、刷新与启动恢复。
 *
 * 业务层通常通过 `createHttp(...).session` 使用；也可以在测试中单独实例化。
 * 所有 `expiresAt` / `expiresIn` / `refreshExpiresAt` / `refreshExpiresIn`
 * 的单位都是**秒**，毫秒配置项以 `Ms` 结尾。
 */
export class Session {
  private state: TokenSnapshot = { ...EMPTY };
  private hydrated = false;
  private hydratePromise: Promise<boolean> | null = null;
  /** 进行中的恢复事务：同 Session 的重叠 restore / probe 共享编排，由探测意图决定语义 */
  private recovery: {
    promise: Promise<RestoreResult>;
    gate: RecoveryGate;
  } | null = null;
  private inflight: Promise<TokenSnapshot> | null = null;
  /** 当前 inflight 的所有参与原因：并发调用方可能来自 proactive / unauthorized / bootstrap */
  private inflightReasons: Set<RefreshReason> | null = null;
  private lastProactiveFailedAt = 0;
  /** 只由 unauthorized 刷新失败写入；bootstrap 失败不得阻塞随后的 401 刷新 */
  private lastUnauthorizedFailedAt = 0;
  private expirationTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshController: AbortController | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  /** 跨 tab 锁等待的取消句柄；dispose 时中止 */
  private lockController: AbortController | null = null;
  /** 最近一次持久化写入；锁内刷新成功后等待它完成再释放锁 */
  private lastPersist: Promise<void> | null = null;
  /** dispose 时主动结算 inflight，避免刷新实现忽略 abort 后请求永久挂起 */
  private rejectInflightOnDispose: ((error: unknown) => void) | null = null;
  private disposed = false;
  private expiredEmitted = false;
  private sideEffectsInstalled = false;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly listeners = new Map<SessionEventType, Set<Listener>>();
  private readonly viewListeners = new Set<ViewListener>();
  /** 最后一次实际通知给视图订阅者的视图，用于过滤无变化的重复通知 */
  private lastNotifiedView: SessionView | null = null;
  /** 视图通知代次：监听者同步写入状态触发重入通知时，外层循环据此停止投递旧视图 */
  private viewNotifySeq = 0;
  private readonly storage: SessionStorage | null;
  private readonly refreshImpl?: SessionRefresh;
  private readonly refreshTimeoutMs: number;
  private readonly refreshCooldownMs: number;
  private readonly proactiveCooldownMs: number;
  private readonly expiringThresholdMs: number;
  private readonly isRecoverableError?: (
    error: unknown,
    reasons: readonly RefreshReason[],
  ) => boolean;
  /** 跨 tab 刷新锁名；false 表示关闭 */
  private readonly refreshLockName: string | false;
  /** refreshToken 只存在于 httpOnly cookie */
  readonly cookieMode: boolean;

  constructor(options: SessionOptions = {}) {
    // 独立实例化时同样要防御 JS 调用方传 null / 非对象
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      throw new TypeError("[session] options must be an object");
    }
    // Proxy / 抛错 getter 在读取阶段统一转成文档化 TypeError。
    let opts: SessionOptions;
    try {
      opts = {
        storage: options.storage,
        refresh: options.refresh,
        cookieMode: options.cookieMode,
        refreshTimeoutMs: options.refreshTimeoutMs,
        refreshCooldownMs: options.refreshCooldownMs,
        proactiveCooldownMs: options.proactiveCooldownMs,
        expiringThresholdMs: options.expiringThresholdMs,
        isRecoverableError: options.isRecoverableError,
        refreshLockName: options.refreshLockName,
      };
    } catch {
      throw new TypeError("[session] failed to read options; please pass a plain object");
    }
    const storage = opts.storage ?? null;
    if (storage !== null && !isStorageAdapter(storage)) {
      throw new TypeError("[session] storage must implement read / write");
    }
    if (opts.refresh !== undefined && typeof opts.refresh !== "function") {
      throw new TypeError("[session] refresh must be a function");
    }
    if (
      opts.isRecoverableError !== undefined &&
      typeof opts.isRecoverableError !== "function"
    ) {
      throw new TypeError("[session] isRecoverableError must be a function");
    }
    if (
      opts.refreshLockName !== undefined &&
      opts.refreshLockName !== false &&
      (typeof opts.refreshLockName !== "string" || !opts.refreshLockName)
    ) {
      throw new TypeError("[session] refreshLockName must be a non-empty string or false");
    }
    this.storage = storage;
    this.refreshImpl = opts.refresh;
    // 只认严格 true，避免 "false" / 1 这类真值泄漏到公开布尔字段
    this.cookieMode = opts.cookieMode === true;
    this.refreshTimeoutMs = normalizeDuration(opts.refreshTimeoutMs, 10_000);
    this.refreshCooldownMs = normalizeDuration(
      opts.refreshCooldownMs,
      DEFAULT_REFRESH_COOLDOWN_MS,
    );
    this.proactiveCooldownMs = normalizeDuration(
      opts.proactiveCooldownMs,
      DEFAULT_PROACTIVE_COOLDOWN_MS,
    );
    this.expiringThresholdMs =
      normalizeThreshold(opts.expiringThresholdMs) ?? 60_000;
    this.isRecoverableError = opts.isRecoverableError;
    this.refreshLockName =
      typeof opts.refreshLockName === "string" && opts.refreshLockName
        ? opts.refreshLockName
        : opts.refreshLockName === false
          ? false
          : "vueboot:http:refresh";
  }

  // ───────────────────────── 启动恢复 ─────────────────────────

  /**
   * 水合 + 安装副作用 + 按状态静默恢复。可重复调用。
   * 不会抛出：存储 / 刷新失败都折算成 RestoreResult。
   *
   * 同一 Session 内重叠调用共享一次恢复事务所算出的状态结果，
   * 探测意图在事务决策前会升级整个事务；每次调用仍返回独立结果对象。
   * 事务结算后立即清除，不缓存结果。
   *
   * `status` 只表示身份是否可用；刷新是否尝试/成功看 `refresh`，
   * 判断能否访问受保护页面请用 `authenticated`（或 isAuthenticated()）。
   *
   * @param options 恢复选项；`null` / 非对象按默认值处理
   * @returns 身份状态、刷新结果与是否已认证
   */
  async restore(options: RestoreOptions = {}): Promise<RestoreResult> {
    // dispose 是终态：不再水合、不重新安装订阅
    if (this.disposed) return this.currentRestoreResult();

    // restore 承诺不抛错：options 传 null / 非对象 / 读取抛错时按默认值处理
    let cookieProbe = false;
    try {
      cookieProbe = options?.cookieProbe === true;
    } catch {
      cookieProbe = false;
    }
    return this.recover(cookieProbe);
  }

  /** 加入进行中的恢复事务，或创建新事务；探测意图在决策前可升级现有事务 */
  private async recover(probeRequested: boolean): Promise<RestoreResult> {
    const active = this.recovery;
    // 已决策结束的事务不能再被 probe 加入，否则匿名结果会短路后到的探测
    if (active && !(probeRequested && active.gate.closed)) {
      if (probeRequested) active.gate.probeRequested = true;
      return this.copyRestoreResult(await active.promise);
    }
    const gate: RecoveryGate = { probeRequested, closed: false };
    const promise = this.runRecovery(gate).finally(() => {
      if (this.recovery?.gate === gate) this.recovery = null;
    });
    this.recovery = { promise, gate };
    return this.copyRestoreResult(await promise);
  }

  /** 单次恢复事务：水合 → 安装副作用 → 按意图与状态决策 → 可能 bootstrap 刷新 */
  private async runRecovery(gate: RecoveryGate): Promise<RestoreResult> {
    try {
      await this.hydrate();
    } catch {
      /* 存储异常按未登录继续 */
    }
    this.installSideEffects();

    const tokenStatus = this.getStatus();
    if (tokenStatus === "anonymous") {
      // 非 cookie 模式没有可探测的凭据；cookieProbe 才值得尝试刷新
      if (!gate.probeRequested || !this.cookieMode) {
        gate.closed = true;
        return this.restoreResultFromStatus(tokenStatus, "anonymous", "not-needed");
      }
      return this.restoreWithRefresh();
    }

    if (tokenStatus === "valid") {
      gate.closed = true;
      return this.restoreResultFromStatus(tokenStatus, "authenticated", "not-needed");
    }

    // expiring / expired / unknown → 尝试静默刷新
    return this.restoreWithRefresh();
  }

  /** 已 dispose 时返回当前状态（不水合、不安装副作用） */
  private currentRestoreResult(): RestoreResult {
    const tokenStatus = this.getStatus();
    const authenticated = isAuthenticatedStatus(tokenStatus);
    return {
      status:
        tokenStatus === "anonymous"
          ? "anonymous"
          : authenticated
            ? "authenticated"
            : "expired",
      tokenStatus,
      refresh: "not-needed",
      authenticated,
    };
  }

  /** 由同一次 tokenStatus 采样派生全部身份字段，保证结果内部自洽 */
  private restoreResultFromStatus(
    tokenStatus: TokenStatus,
    status: RestoreResult["status"],
    refresh: RestoreRefresh,
  ): RestoreResult {
    return {
      status,
      tokenStatus,
      refresh,
      authenticated: isAuthenticatedStatus(tokenStatus),
    };
  }

  /** 每个调用方获得独立结果对象，避免共享引用被改写 */
  private copyRestoreResult(result: RestoreResult): RestoreResult {
    return { ...result };
  }

  /** 执行一次 bootstrap 刷新，并把结果拆成身份 + 刷新结果两个维度 */
  private async restoreWithRefresh(): Promise<RestoreResult> {
    const unavailable: RestoreRefresh | null = !this.refreshImpl
      ? "no-handler"
      : !this.cookieMode && !this.hasRefreshToken()
        ? "no-token"
        : null;

    try {
      await this.refresh("bootstrap");
      const tokenStatus = this.getStatus();
      const authenticated = isAuthenticatedStatus(tokenStatus);
      return {
        // 刷新成功但后端给了已过期 token 时，身份仍然是不可用
        status:
          tokenStatus === "anonymous"
            ? "anonymous"
            : authenticated
              ? "refreshed"
              : "expired",
        tokenStatus,
        refresh: "succeeded",
        authenticated,
      };
    } catch (error) {
      const tokenStatus = this.getStatus();
      const authenticated = isAuthenticatedStatus(tokenStatus);
      return {
        // 刷新失败但 token 仍可用（如 expiring / unknown）→ 保持 authenticated
        status:
          tokenStatus === "anonymous"
            ? "anonymous"
            : authenticated
              ? "authenticated"
              : "expired",
        tokenStatus,
        refresh: unavailable ?? "failed",
        authenticated,
        // 失败原因同样脱敏，避免业务记录 RestoreResult 时泄露认证头
        error: sanitizeErrorForPayload(error),
      };
    }
  }

  /**
   * cookie 模式下按需探测会话；非 cookie 模式等价于 restore。
   * 重叠调用共享当前恢复事务，并在事务决策前把探测意图升级给所有等待方。
   */
  probe(): Promise<RestoreResult> {
    return this.restore({ cookieProbe: true });
  }

  /** 从存储恢复；仅执行一次，失败后可重试 */
  private hydrate(): Promise<boolean> {
    if (this.hydrated) {
      return Promise.resolve(
        Boolean(this.state.accessToken || this.state.refreshToken),
      );
    }
    if (!this.hydratePromise) {
      this.hydratePromise = this.hydrateOnce().finally(() => {
        this.hydratePromise = null;
      });
    }
    return this.hydratePromise;
  }

  private async hydrateOnce(): Promise<boolean> {
    const versionAtStart = this.state.version;
    const raw = await Promise.resolve(this.storage?.read() ?? null);
    // 慢存储读取期间可能已被 dispose，不能再覆盖状态或标记已水合
    if (this.disposed) return false;
    this.hydrated = true;
    const normalized = normalizeSnapshot(raw);
    if (!normalized) return false;

    const previous = this.getSnapshot();
    // 慢存储读取期间可能已经登录 / 登出 / 刷新 / 收到跨 tab 新状态：
    // 版本已前进时，更旧的持久化快照不得回写覆盖当前状态（包括登出后的空状态）
    if (
      previous.version > versionAtStart &&
      normalized.version < previous.version
    ) {
      return false;
    }
    this.state = {
      ...normalized,
      // 旧版本快照可能没有 sessionId：水合时补发，后续请求才能绑定会话
      sessionId: normalized.sessionId ?? createSessionId(),
      version: Math.max(normalized.version, previous.version + 1),
    };
    this.expiredEmitted = false;
    this.scheduleExpiration();
    this.emit("hydrate", previous, "storage-restore");
    return true;
  }

  private installSideEffects(): void {
    if (this.disposed || this.sideEffectsInstalled) return;
    // 先完成订阅再标记已安装：自定义 subscribe 同步抛错时允许后续 restore 重试
    const unsubscribe = this.storage?.subscribe?.((snapshot) => {
      this.hydrateFromExternal(snapshot);
    });
    if (unsubscribe) this.unsubscribers.push(unsubscribe);
    this.sideEffectsInstalled = true;
    // 已有定时器说明 token 写入时已按当前时间排期；
    // 此处重排会取消已跨过 expiring 边界但尚未触发的定时器
    if (!this.expirationTimer) {
      this.scheduleExpiration();
    }
  }

  /** 从其他 tab 注入状态；version 守卫防止旧数据回退 */
  private hydrateFromExternal(snapshot: TokenSnapshot | null): void {
    if (snapshot === null) {
      if (!this.state.accessToken && !this.state.refreshToken) return;
      const previous = this.getSnapshot();
      this.state = {
        tokenType: this.state.tokenType ?? "Bearer",
        version: this.nextVersion(),
      };
      this.expiredEmitted = false;
      this.scheduleExpiration();
      this.emit("clear", previous, "external-sync");
      return;
    }

    const normalized = normalizeSnapshot(snapshot);
    if (!normalized || normalized.version <= this.state.version) return;

    const previous = this.getSnapshot();
    this.state = {
      ...normalized,
      // 旧版本写出的快照可能没有 sessionId，本 tab 补发一个
      sessionId: normalized.sessionId ?? createSessionId(),
    };
    this.expiredEmitted = false;
    // 其他 tab 已拿到可用 token，本 tab 的失败冷却随之失效
    this.resetCooldown();
    this.scheduleExpiration();
    const type: SessionEventType = previous.accessToken ? "refresh" : "login";
    this.emit(type, previous, "external-sync");
  }

  // ───────────────────────── 业务入口 ─────────────────────────

  /**
   * 登录成功：业务完成 token 适配后按契约交进来。
   *
   * @param tokens 标准 token 信封；`accessToken` 必填
   * @returns 写入后的快照
   * @throws {TypeError} `tokens` 非对象或 `accessToken` 缺失 / 非字符串
   * @throws {Error} 会话已 dispose
   * @throws {RangeError} `expiresIn` / `refreshExpiresIn` 为负数
   */
  login(tokens: AuthTokens): TokenSnapshot {
    return this.setTokens(tokens, { event: "login" });
  }

  /**
   * 本地登出；是否调用退出接口由业务决定。
   *
   * @param reason 事件原因，默认 `"logout"`
   */
  logout(reason = "logout"): void {
    this.clear(toReason(reason) ?? "logout");
  }

  /**
   * 写入 token 并派发 `login` / `refresh` 事件。
   *
   * @param tokens 标准 token 信封；`accessToken` 必填
   * @param options 事件类型与原因；`null` / 非对象按默认事件类型处理
   * @returns 写入后的快照
   * @throws {TypeError} `tokens` 非对象或 `accessToken` 非法
   * @throws {Error} 会话已 dispose
   * @throws {RangeError} `expiresIn` / `refreshExpiresIn` 为负数
   */
  setTokens(
    tokens: AuthTokens,
    options: { event?: "login" | "refresh"; reason?: string } = {},
  ): TokenSnapshot {
    if (this.disposed) throw new Error("[session] disposed");
    if (tokens === null || typeof tokens !== "object" || Array.isArray(tokens)) {
      throw new TypeError("[session] tokens must be an object");
    }
    // 白名单字段快照：Proxy / 抛错 getter 在这里统一转成 TypeError
    let tokensCopy: AuthTokens;
    try {
      tokensCopy = {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenType: tokens.tokenType,
        expiresIn: tokens.expiresIn,
        expiresAt: tokens.expiresAt,
        refreshExpiresIn: tokens.refreshExpiresIn,
        refreshExpiresAt: tokens.refreshExpiresAt,
      };
    } catch {
      throw new TypeError("[session] failed to read tokens; please pass a plain object");
    }
    if (
      typeof tokensCopy.accessToken !== "string" ||
      !tokensCopy.accessToken
    ) {
      throw new TypeError("[session] accessToken is required");
    }
    // 含 CR / LF 等控制字符的 token / tokenType 按回退告警处理（1.x 不收紧入参）：
    // 请求拦截器不会把此类凭据写入 Authorization，避免旧版 axios / 自定义 adapter 下头注入
    if (
      hasControlChars(tokensCopy.accessToken) ||
      (typeof tokensCopy.refreshToken === "string" &&
        hasControlChars(tokensCopy.refreshToken)) ||
      (typeof tokensCopy.tokenType === "string" &&
        hasControlChars(tokensCopy.tokenType))
    ) {
      warnDev(
        "Token or tokenType contains control characters; the session stores it but auth headers will not be injected. Fix the token source and re-authenticate.",
      );
    }
    const previous = this.getSnapshot();
    const now = Date.now();
    const rawExpiresAt =
      typeof tokensCopy.expiresAt === "number" && Number.isFinite(tokensCopy.expiresAt)
        ? tokensCopy.expiresAt
        : undefined;
    assertNonNegativeSeconds(tokensCopy.expiresIn, "expiresIn");
    const rawExpiresIn =
      typeof tokensCopy.expiresIn === "number" && Number.isFinite(tokensCopy.expiresIn)
        ? tokensCopy.expiresIn
        : undefined;
    const expiresAt =
      rawExpiresAt ??
      (rawExpiresIn !== undefined
        ? Math.floor(now / 1000) + rawExpiresIn
        : undefined);

    // refreshToken 过期时间与 refreshToken 成对维护：
    // - 本次给了 refreshToken / refresh 过期信息 → 以本次为准；
    // - 只给新 refreshToken 没给过期信息 → 过期时间置为未知（不沿用旧 token 的）
    // - 两者都没给（accessToken 续期、不轮换 refreshToken）→ 保留旧值
    const rawRefreshExpiresAt =
      typeof tokensCopy.refreshExpiresAt === "number" &&
      Number.isFinite(tokensCopy.refreshExpiresAt)
        ? tokensCopy.refreshExpiresAt
        : undefined;
    assertNonNegativeSeconds(tokensCopy.refreshExpiresIn, "refreshExpiresIn");
    const rawRefreshExpiresIn =
      typeof tokensCopy.refreshExpiresIn === "number" &&
      Number.isFinite(tokensCopy.refreshExpiresIn)
        ? tokensCopy.refreshExpiresIn
        : undefined;
    let refreshExpiresAt = this.state.refreshExpiresAt;
    if (rawRefreshExpiresAt !== undefined) {
      refreshExpiresAt = rawRefreshExpiresAt;
    } else if (rawRefreshExpiresIn !== undefined) {
      refreshExpiresAt = Math.floor(now / 1000) + rawRefreshExpiresIn;
    } else if (tokensCopy.refreshToken !== undefined) {
      refreshExpiresAt = undefined;
    }

    // options 传 null / 非对象 / 读取抛错时按默认事件类型处理
    let requestedEvent: unknown;
    let reasonText: unknown;
    try {
      requestedEvent = options?.event;
      reasonText = options?.reason;
    } catch {
      requestedEvent = undefined;
      reasonText = undefined;
    }
    const type: SessionEventType =
      requestedEvent === "login" || requestedEvent === "refresh"
        ? requestedEvent
        : previous.accessToken
          ? "refresh"
          : "login";
    this.state = {
      accessToken: tokensCopy.accessToken,
      // 显式传入空字符串表示「移除 refreshToken」，缺省则沿用旧值；
      // 非字符串脏值按未提供处理，避免快照里出现非字符串 token
      refreshToken:
        tokensCopy.refreshToken === undefined
          ? this.state.refreshToken
          : typeof tokensCopy.refreshToken === "string" && tokensCopy.refreshToken
            ? tokensCopy.refreshToken
            : undefined,
      tokenType:
        (typeof tokensCopy.tokenType === "string" && tokensCopy.tokenType) ||
        this.state.tokenType ||
        "Bearer",
      expiresAt,
      refreshExpiresAt,
      // 新的登录换会话标识；刷新沿用，避免把旧请求重放到新会话上
      // cookieMode 可能从不调用 login：任何首次拿到 token 的写入都补发会话标识
      sessionId:
        type === "login" || !this.state.sessionId
          ? createSessionId()
          : this.state.sessionId,
      version: this.nextVersion(),
    };
    this.expiredEmitted = false;
    // 新登录意味着上一次失败冷却不再适用（例如登出后立刻重新登录）
    if (type === "login") this.resetCooldown();
    this.persist();
    this.scheduleExpiration();
    this.emit(type, previous, toReason(reasonText));
    return this.getSnapshot();
  }

  /**
   * 局部更新已有 token，派发 `refresh` 事件（不会生成新会话标识）。
   *
   * @param partial 要更新的字段；`tokenType` / `accessToken` 必须是字符串
   * @param reason 事件原因
   * @returns 更新后的快照
   * @throws {TypeError} 参数非对象或字段类型非法
   * @throws {Error} 当前没有 accessToken
   * @throws {RangeError} `expiresIn` / `refreshExpiresIn` 为负数
   */
  updateTokens(partial: Partial<AuthTokens>, reason?: string): TokenSnapshot {
    // 参数类型优先于会话状态：匿名会话传 null 也应得到 TypeError
    if (!partial || typeof partial !== "object" || Array.isArray(partial)) {
      throw new TypeError("[session] updateTokens requires an object argument");
    }
    let partialCopy: Partial<AuthTokens>;
    try {
      partialCopy = {
        accessToken: partial.accessToken,
        refreshToken: partial.refreshToken,
        tokenType: partial.tokenType,
        expiresIn: partial.expiresIn,
        expiresAt: partial.expiresAt,
        refreshExpiresIn: partial.refreshExpiresIn,
        refreshExpiresAt: partial.refreshExpiresAt,
      };
    } catch {
      throw new TypeError("[session] failed to read updateTokens argument; please pass a plain object");
    }
    if (!this.state.accessToken) {
      throw new Error("[session] updateTokens requires existing token");
    }
    if (
      partialCopy.accessToken !== undefined &&
      typeof partialCopy.accessToken !== "string"
    ) {
      throw new TypeError("[session] updateTokens accessToken must be a string");
    }
    if (
      partialCopy.tokenType !== undefined &&
      typeof partialCopy.tokenType !== "string"
    ) {
      throw new TypeError("[session] updateTokens tokenType must be a string");
    }
    const previous = this.state;
    const accessToken = partialCopy.accessToken ?? previous.accessToken;
    if (!accessToken) {
      throw new Error("[session] updateTokens requires existing token");
    }
    // 只有合法的有限数字才算「显式给出了过期信息」；类型错误的值按未提供处理，
    // 避免脏值把已有的 expiresAt 静默清空。
    const hasExpiresAt = normalizeThreshold(partialCopy.expiresAt) !== undefined;
    const hasExpiresIn = normalizeThreshold(partialCopy.expiresIn) !== undefined;
    const expiresAt = hasExpiresAt
      ? partialCopy.expiresAt
      : hasExpiresIn
        ? undefined
        : previous.expiresAt;
    return this.setTokens(
      {
        accessToken,
        // 只在显式传入时覆盖 refreshToken / 过期信息，避免局部更新把它清掉；
        // 非字符串 refreshToken 视为未提供。
        refreshToken:
          typeof partialCopy.refreshToken === "string"
            ? partialCopy.refreshToken
            : undefined,
        refreshExpiresIn: normalizeThreshold(partialCopy.refreshExpiresIn),
        refreshExpiresAt: normalizeThreshold(partialCopy.refreshExpiresAt),
        tokenType: partialCopy.tokenType ?? previous.tokenType,
        expiresIn: hasExpiresIn ? partialCopy.expiresIn : undefined,
        expiresAt,
      },
      { event: "refresh", reason: toReason(reason) },
    );
  }

  /**
   * 清空 token 并派发 `clear` 事件。
   *
   * @param reason 事件原因，默认 `"logout"`
   */
  clear(reason = "logout"): void {
    const resolvedReason = toReason(reason) ?? "logout";
    const previous = this.getSnapshot();
    this.state = {
      tokenType: this.state.tokenType ?? "Bearer",
      version: this.nextVersion(),
    };
    this.expiredEmitted = false;
    // 写 null 而非空快照：存储层删除 key，其他 tab 才能感知登出
    this.persist(null);
    this.cancelExpiration();
    this.emit("clear", previous, resolvedReason);
  }

  /**
   * 派发一次 `invalid`（不清理 token）。供内部与高级场景使用。
   *
   * @param reason 事件原因
   * @param error 失败原因；会经 `sanitizeErrorForPayload` 脱敏后写入 payload。
   *   手动调用时 `recoverable` 不判定，保持 `undefined`。
   */
  markInvalid(reason = "invalid", error?: unknown): void {
    this.dispatchInvalid(reason, error, undefined);
  }

  markExpired(reason = "expired"): void {
    if (this.expiredEmitted) return;
    this.expiredEmitted = true;
    this.emit("expire", this.getSnapshot(), toReason(reason) ?? "expired");
  }

  // ───────────────────────── 刷新 ─────────────────────────

  /**
   * 刷新 token。jwt 插件（proactive / unauthorized）、restore（bootstrap）
   * 与调试面板共用。并发调用共享同一个 inflight。
   */
  async refresh(reason: RefreshReason = "proactive"): Promise<TokenSnapshot> {
    // 非文档化原因值统一按 proactive 处理，避免冷却 / 事件 reason 出现脏值
    const resolvedReason = normalizeRefreshReason(reason);
    if (this.disposed) {
      throw refreshError("unknown", "[session] disposed");
    }
    if (this.inflight) {
      // 加入已有刷新：记录参与原因，失败时一并进入冷却
      this.inflightReasons?.add(resolvedReason);
      return this.inflight;
    }

    if (
      resolvedReason !== "bootstrap" &&
      this.isCoolingDown(resolvedReason)
    ) {
      throw refreshError("unknown", "Session expired, please try again later");
    }

    const refreshImpl = this.refreshImpl;
    if (!refreshImpl) {
      throw refreshError("unknown", "No refresh handler is configured");
    }
    // cookie 模式下刷新凭据只走 httpOnly cookie
    const refreshToken = this.cookieMode
      ? undefined
      : this.state.refreshToken;
    const versionBefore = this.state.version;
    const reasons = new Set<RefreshReason>([resolvedReason]);
    this.inflightReasons = reasons;

    const core = (async () => {
      try {
        return await this.runWithCrossTabLock(versionBefore, () =>
          this.executeRefresh(
            refreshImpl,
            refreshToken,
            versionBefore,
            resolvedReason,
          ),
        );
      } catch (error) {
        // 失败副作用只在共享的 inflight 内执行一次，
        // 并发等待者不会重复派发 invalid / refresh-failed；
        // 冷却按本次所有参与原因记录，避免 unauthorized 等待者下次立即重试
        this.recordFailure(error, reasons);
        throw error;
      }
    })();

    const disposal = new Promise<never>((_, reject) => {
      this.rejectInflightOnDispose = reject;
    });
    this.inflight = Promise.race([core, disposal]);

    try {
      return await this.inflight;
    } finally {
      this.inflight = null;
      this.inflightReasons = null;
      this.refreshController = null;
      this.refreshTimer = null;
      this.rejectInflightOnDispose = null;
    }
  }

  /** 实际刷新：本地凭据校验 → 请求 → 版本守卫 → 写入 */
  private async executeRefresh(
    refreshImpl: SessionRefresh,
    refreshToken: string | undefined,
    versionBefore: number,
    resolvedReason: RefreshReason,
  ): Promise<TokenSnapshot> {
    // 落盘策略下 refreshToken 已过期时不再发起无意义请求，直接按会话失效处理。
    // cookie 模式以浏览器 cookie 为准，本地过期时间可能不可靠，不做本地拦截。
    if (!this.cookieMode && this.isRefreshTokenExpired()) {
      throw refreshError("unknown", "Refresh token has expired, please log in again");
    }
    // 落盘策略下没有 refreshToken 时刷新没有意义；放在 inflight 内，
    // 并发调用共享同一次失败，避免重复派发 invalid
    if (!refreshToken && !this.cookieMode) {
      throw refreshError("unknown", "Session is no longer valid, please log in again");
    }
    const tokens = await this.withTimeout((signal) =>
      refreshImpl(refreshToken, signal, resolvedReason),
    );
    // 刷新返回时会话已变化（登出 / 重新登录 / 跨 tab 同步）→ 丢弃结果
    if (this.state.version !== versionBefore) {
      return this.getSnapshot();
    }
    // 后端不返回过期信息时沿用旧值，避免会话退化成 unknown 后不再主动刷新；
    // 但旧值已经过去时不能沿用，否则刷新成功会被立即判为过期。
    const hasExpiry =
      (typeof tokens.expiresAt === "number" &&
        Number.isFinite(tokens.expiresAt)) ||
      (typeof tokens.expiresIn === "number" &&
        Number.isFinite(tokens.expiresIn));
    const reusableExpiry =
      this.state.expiresAt !== undefined &&
      this.state.expiresAt * 1000 > Date.now();
    const nextTokens =
      !hasExpiry && reusableExpiry
        ? { ...tokens, expiresAt: this.state.expiresAt }
        : tokens;
    const snapshot = this.setTokens(nextTokens, { event: "refresh" });
    this.lastProactiveFailedAt = 0;
    this.lastUnauthorizedFailedAt = 0;
    return snapshot;
  }

  /**
   * 跨 tab 刷新互斥：同一 origin + 同一存储的多个页面串行刷新。
   * 无 storage / 关闭锁 / 环境不支持 LockManager 时直接执行，行为与旧版一致。
   */
  private async runWithCrossTabLock(
    versionBefore: number,
    run: () => Promise<TokenSnapshot>,
  ): Promise<TokenSnapshot> {
    if (!this.storage || this.refreshLockName === false) return run();
    const locks = getLockManager();
    if (!locks) return run();

    const controller = new AbortController();
    this.lockController = controller;
    // 等待锁同样受刷新超时约束，避免被挂死的 tab 永久阻塞
    const waitTimer =
      this.refreshTimeoutMs > 0
        ? setTimeout(() => controller.abort(), this.refreshTimeoutMs)
        : null;
    (waitTimer as unknown as { unref?: () => void } | null)?.unref?.();

    let acquired = false;
    let result: TokenSnapshot | undefined;
    let failure: unknown;
    let failed = false;
    try {
      await locks.request(
        this.refreshLockName,
        { signal: controller.signal },
        async () => {
          acquired = true;
          try {
            result = await this.runUnderLock(versionBefore, run);
          } catch (error) {
            failed = true;
            failure = error;
          }
        },
      );
    } catch (lockError) {
      if (this.disposed) {
        throw refreshError("unknown", "[session] disposed");
      }
      // 回调内的刷新失败已被捕获，这里只可能是锁 API 自身异常或等待超时
      if (acquired) throw lockError;
      // 先看其他 tab 是否已写入新 token；仍未命中则降级为无锁执行（可用性优先）
      const adopted = await this.adoptFromStorage(versionBefore);
      return adopted ?? run();
    } finally {
      if (waitTimer) clearTimeout(waitTimer);
      if (this.lockController === controller) this.lockController = null;
    }

    if (failed) throw failure;
    return result ?? this.getSnapshot();
  }

  /** 锁内刷新：先重读存储，命中其他 tab 的新 token 就直接采纳，不再请求 */
  private async runUnderLock(
    versionBefore: number,
    run: () => Promise<TokenSnapshot>,
  ): Promise<TokenSnapshot> {
    if (this.disposed) {
      throw refreshError("unknown", "[session] disposed");
    }
    // 等待锁期间其他 tab 可能已经完成刷新
    const adopted = await this.adoptFromStorage(versionBefore);
    if (adopted) return adopted;
    // 等待锁期间本实例状态已变化（登录 / 登出 / 跨 tab 同步）：不再发起请求
    if (this.state.version !== versionBefore) {
      return this.getSnapshot();
    }
    const snapshot = await run();
    // 异步存储适配器：确认写入完成后再释放锁，其他 tab 才能读到新快照
    await this.flushPersist();
    return snapshot;
  }

  /**
   * 从存储采纳比本次刷新更新的可用快照（与跨 tab 同步语义一致）。
   *
   * @returns 采纳后的快照；未命中返回 null
   */
  private async adoptFromStorage(
    versionBefore: number,
  ): Promise<TokenSnapshot | null> {
    const stored = await this.readStoredSnapshot();
    if (!stored || stored.version <= versionBefore) return null;
    if (!hasUsableAccessToken(stored)) return null;
    this.hydrateFromExternal(stored);
    return this.getSnapshot();
  }

  private async readStoredSnapshot(): Promise<TokenSnapshot | null> {
    try {
      const raw = await Promise.resolve(this.storage?.read() ?? null);
      if (this.disposed) return null;
      return normalizeSnapshot(raw);
    } catch {
      return null;
    }
  }

  isCoolingDown(reason: RefreshReason = "proactive"): boolean {
    const resolvedReason = normalizeRefreshReason(reason);
    // bootstrap 是可绕过冷却的恢复入口，任何原因都不报告为冷却中
    if (resolvedReason === "bootstrap") return false;
    const failedAt =
      resolvedReason === "proactive"
        ? this.lastProactiveFailedAt
        : this.lastUnauthorizedFailedAt;
    const cooldownMs =
      resolvedReason === "proactive"
        ? this.proactiveCooldownMs
        : this.refreshCooldownMs;
    return Date.now() - failedAt < cooldownMs;
  }

  resetCooldown(): void {
    this.lastProactiveFailedAt = 0;
    this.lastUnauthorizedFailedAt = 0;
  }

  private recordFailure(
    error: unknown,
    reasons: ReadonlySet<RefreshReason>,
  ): void {
    if (this.disposed) return;
    const now = Date.now();
    if (reasons.has("proactive")) this.lastProactiveFailedAt = now;
    // 只有 unauthorized 是权威认证失败；bootstrap 失败不得阻塞随后的 401 刷新
    if (reasons.has("unauthorized")) this.lastUnauthorizedFailedAt = now;

    // 服务端 401（unauthorized）是权威失效；proactive / bootstrap 是客户端主动刷新，
    // 只有 accessToken 已不可用时才判失效，避免网络抖动把手机会话踢下线。
    const hasUnauthorized = reasons.has("unauthorized");
    const sessionStillUsable = !hasUnauthorized && this.isAccessTokenValid();
    const nothingToInvalidate =
      !this.hasAccessToken() && !this.hasRefreshToken();
    const reasonLabel = [...reasons].join("+");
    const recoverable = this.isRecoverableFailure(error, reasons);
    if (!sessionStillUsable && !nothingToInvalidate) {
      this.dispatchInvalid(`refresh failed: ${reasonLabel}`, error, recoverable);
    }
    this.dispatch("refresh-failed", {
      type: "refresh-failed",
      snapshot: this.getSnapshot(),
      previous: null,
      // 并发刷新可能同时服务多个原因，例如 "proactive+unauthorized"
      reason: reasonLabel,
      error: sanitizeErrorForPayload(error),
      recoverable,
    });
  }

  /** recoverable 判定：默认只把客户端的瞬态失败视为可自愈 */
  private isRecoverableFailure(
    error: unknown,
    reasons: ReadonlySet<RefreshReason>,
  ): boolean {
    if (this.isRecoverableError) {
      try {
        return (
          this.isRecoverableError(error, [...reasons]) === true
        );
      } catch {
        return false;
      }
    }
    if (reasons.has("unauthorized")) return false;
    return isTransientRefreshError(error);
  }

  private withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    this.refreshController = controller;
    const promise = run(controller.signal);
    if (!this.refreshTimeoutMs) return promise;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.refreshTimer = null;
        controller.abort();
        reject(refreshError("timeout", "Refresh timed out, please try again later"));
      }, this.refreshTimeoutMs);
      this.refreshTimer = timer;
      (timer as unknown as { unref?: () => void }).unref?.();
      promise.then(
        (value) => {
          clearTimeout(timer);
          if (this.refreshTimer === timer) this.refreshTimer = null;
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          if (this.refreshTimer === timer) this.refreshTimer = null;
          reject(error);
        },
      );
    });
  }

  // ───────────────────────── 读取 ─────────────────────────

  /**
   * 当前 accessToken。
   *
   * @returns 未登录时为 `undefined`
   */
  getAccessToken(): string | undefined {
    return this.state.accessToken;
  }

  getRefreshToken(): string | undefined {
    return this.state.refreshToken;
  }

  getTokenType(): string {
    return this.state.tokenType;
  }

  getVersion(): number {
    return this.state.version;
  }

  /** 当前登录会话标识；未登录时为 undefined */
  getSessionId(): string | undefined {
    return this.state.sessionId;
  }

  /**
   * 当前状态快照。
   *
   * @returns 浅拷贝：字段都是原始值（string / number），修改返回对象不会影响会话；
   *   这不是深拷贝，也没有嵌套业务对象
   */
  getSnapshot(): TokenSnapshot {
    return { ...this.state };
  }

  /**
   * 获取当前状态的只读视图；每次调用返回新对象，修改返回值不影响会话。
   *
   * `tokenStatus`、`authenticated`、`refreshTokenStatus` 与对应 getter 的当前语义一致，
   * 过期时间、版本与会话标识来自当前状态。视图**不包含 accessToken / refreshToken**
   * 等凭据，需要读取 token 的底层场景请使用各自的 getter 或 `getSnapshot()`。
   * `tokenStatus` 与 `authenticated` 基于同一次 token 状态采样。
   *
   * 返回对象在类型层面字段为 `readonly`，运行时未冻结；即使通过断言改写，也不会影响会话状态。
   *
   * @returns 新的 `SessionView`；只含不含凭据的状态字段，时间单位为秒
   * @example
   * const view = session.getViewState();
   * console.log(view.authenticated, view.tokenStatus);
   */
  getViewState(): SessionView {
    const tokenStatus = this.getStatus();
    return {
      tokenStatus,
      authenticated: isAuthenticatedStatus(tokenStatus),
      refreshTokenStatus: this.getRefreshTokenStatus(),
      expiresAt: this.state.expiresAt,
      refreshExpiresAt: this.state.refreshExpiresAt,
      version: this.state.version,
      sessionId: this.state.sessionId,
    };
  }

  hasAccessToken(): boolean {
    return Boolean(this.state.accessToken);
  }

  hasRefreshToken(): boolean {
    return Boolean(this.state.refreshToken);
  }

  /** refreshToken 是否已过期；无 refreshToken 或无过期时间时返回 false */
  isRefreshTokenExpired(now = Date.now()): boolean {
    return this.getRefreshTokenStatus(undefined, now) === "expired";
  }

  /**
   * refreshToken 自身状态。cookie 模式下本地没有 refreshToken，返回 missing；
   * 后端未下发 refresh 过期时间时返回 unknown。
   */
  getRefreshTokenStatus(
    thresholdMs?: number,
    now = Date.now(),
  ): RefreshTokenStatus {
    const { refreshToken, refreshExpiresAt } = this.state;
    if (!refreshToken) return "missing";
    if (refreshExpiresAt === undefined) return "unknown";
    const threshold =
      normalizeThreshold(thresholdMs) ?? this.expiringThresholdMs;
    const remain = refreshExpiresAt * 1000 - normalizeNow(now);
    if (remain <= 0) return "expired";
    if (remain <= threshold) return "expiring";
    return "valid";
  }

  isHydrated(): boolean {
    return this.hydrated;
  }

  isAccessTokenValid(): boolean {
    return this.hasAccessToken() && this.getStatus() !== "expired";
  }

  isExpiringSoon(thresholdMs?: number): boolean {
    if (this.state.expiresAt === undefined || !this.state.accessToken) {
      return false;
    }
    const threshold =
      normalizeThreshold(thresholdMs) ?? this.expiringThresholdMs;
    const remain = this.state.expiresAt * 1000 - Date.now();
    return remain > 0 && remain <= threshold;
  }

  /** 路由守卫用；unknown 视为已登录（交给 401 兜底） */
  isAuthenticated(): boolean {
    return isAuthenticatedStatus(this.getStatus());
  }

  /**
   * 当前 accessToken 状态。
   *
   * @param thresholdMs 临近过期阈值（毫秒），默认取构造时的 `expiringThresholdMs`
   * @returns `anonymous` / `valid` / `expiring` / `expired` / `unknown`
   */
  getStatus(thresholdMs?: number): TokenStatus {
    const snapshot = this.state;
    if (!snapshot.accessToken) {
      return snapshot.refreshToken ? "expired" : "anonymous";
    }
    if (snapshot.expiresAt === undefined) return "unknown";
    const threshold =
      normalizeThreshold(thresholdMs) ?? this.expiringThresholdMs;
    const remain = snapshot.expiresAt * 1000 - Date.now();
    if (remain <= 0) return "expired";
    if (remain <= threshold) return "expiring";
    return "valid";
  }

  // ───────────────────────── 事件 ─────────────────────────

  /**
   * 订阅会话事件。
   *
   * @param type 已知的会话事件类型
   * @param listener 事件回调
   * @returns 取消订阅函数
   * @throws {TypeError} 事件类型未知或 listener 不是函数
   */
  on(type: SessionEventType, listener: Listener): () => void {
    if (!SESSION_EVENT_TYPES.has(type)) {
      throw new TypeError("[session] unknown session event type");
    }
    if (typeof listener !== "function") {
      throw new TypeError("[session] listener must be a function");
    }
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
    return () => this.off(type, listener);
  }

  /**
   * 取消订阅；未知事件类型或非法 listener 静默忽略。
   *
   * @param type 会话事件类型
   * @param listener 之前注册的回调
   */
  off(type: SessionEventType, listener: Listener): void {
    if (!SESSION_EVENT_TYPES.has(type)) return;
    if (typeof listener !== "function") return;
    this.listeners.get(type)?.delete(listener);
  }

  /**
   * 订阅只读状态视图；状态写入完成事件与 change 派发后收到最新视图。
   *
   * 注册时不会立即回调，需要初始状态时请先调用 `getViewState()`。
   *
   * @param listener 视图回调
   * @returns 幂等的取消订阅函数
   * @throws {TypeError} listener 不是函数
   * @example
   * const stop = session.subscribeView((view) => {
   *   console.log(view.tokenStatus);
   * });
   * stop();
   */
  subscribeView(listener: ViewListener): () => void {
    if (typeof listener !== "function") {
      throw new TypeError("[session] subscribeView listener must be a function");
    }
    if (this.disposed) return () => {};
    this.viewListeners.add(listener);
    return () => {
      this.viewListeners.delete(listener);
    };
  }

  // ───────────────────────── 生命周期 ─────────────────────────

  /** 停止过期调度、注销存储订阅；在途刷新会被中止且不再写回存储 */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const rejectInflight = this.rejectInflightOnDispose;
    this.rejectInflightOnDispose = null;
    this.refreshController?.abort();
    this.refreshController = null;
    // 中止仍在等待的跨 tab 锁，避免 dispose 后继续发起请求
    this.lockController?.abort();
    this.lockController = null;
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    // 刷新实现可能不响应 abort；显式结算 inflight，避免调用方永久等待
    rejectInflight?.(refreshError("unknown", "[session] disposed"));
    this.cancelExpiration();
    for (const unsubscribe of this.unsubscribers.splice(0)) {
      try {
        unsubscribe();
      } catch {
        /* 忽略 */
      }
    }
    this.listeners.clear();
    this.viewListeners.clear();
    this.viewNotifySeq++;
    this.lastNotifiedView = null;
  }

  // ───────────────────────── 内部 ─────────────────────────

  private nextVersion(): number {
    const previous = this.state.version;
    if (
      !Number.isSafeInteger(previous) ||
      previous >= Number.MAX_SAFE_INTEGER - 1
    ) {
      return Date.now();
    }
    return Math.max(previous + 1, Date.now());
  }

  private persist(snapshot: TokenSnapshot | null = this.state): void {
    if (this.disposed) return;
    try {
      const result = this.storage?.write(snapshot);
      // 记录最近一次写入；锁内刷新成功后可等待落盘完成再释放锁
      this.lastPersist = Promise.resolve(result).then(
        () => {},
        () => {},
      );
    } catch {
      this.lastPersist = Promise.resolve();
    }
  }

  /** 等待最近一次持久化写入完成；自定义异步 write 时保证跨 tab 可见性 */
  private async flushPersist(): Promise<void> {
    await this.lastPersist;
  }

  private emit(
    type: SessionEventType,
    previous: TokenSnapshot | null,
    reason?: string,
    extra?: Pick<SessionEventPayload, "error" | "recoverable">,
  ): void {
    const payload: SessionEventPayload = {
      type,
      snapshot: this.getSnapshot(),
      previous,
      reason,
      ...extra,
    };
    this.dispatch(type, payload);
    if (type !== "change") {
      this.dispatch("change", { ...payload, type: "change" });
    }
    if (
      type === "hydrate" ||
      type === "login" ||
      type === "refresh" ||
      type === "expire" ||
      type === "clear"
    ) {
      this.notifyView();
    }
  }

  private notifyView(): void {
    const view = Object.freeze(this.getViewState());
    const last = this.lastNotifiedView;
    if (
      last &&
      last.tokenStatus === view.tokenStatus &&
      last.authenticated === view.authenticated &&
      last.refreshTokenStatus === view.refreshTokenStatus &&
      last.expiresAt === view.expiresAt &&
      last.refreshExpiresAt === view.refreshExpiresAt &&
      last.version === view.version &&
      last.sessionId === view.sessionId
    ) {
      return;
    }
    this.lastNotifiedView = view;
    const seq = ++this.viewNotifySeq;
    const listeners = [...this.viewListeners];
    for (const listener of listeners) {
      // 监听者在回调中同步写入状态时，嵌套通知已递增代次并投递新视图
      if (seq !== this.viewNotifySeq) break;
      // 回调期间被取消订阅的监听者不再收到旧视图
      if (!this.viewListeners.has(listener)) continue;
      try {
        listener(view);
      } catch {
        /* 订阅者异常隔离 */
      }
    }
  }

  /** invalid 统一出口：error 脱敏，recoverable 由失败原因判定 */
  private dispatchInvalid(
    reason: string,
    error: unknown,
    recoverable: boolean | undefined,
  ): void {
    this.emit("invalid", this.getSnapshot(), toReason(reason) ?? "invalid", {
      ...(error === undefined
        ? {}
        : { error: sanitizeErrorForPayload(error) }),
      ...(recoverable === undefined ? {} : { recoverable }),
    });
  }

  private dispatch(type: SessionEventType, payload: SessionEventPayload): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(payload);
      } catch {
        /* 订阅者异常隔离 */
      }
    }
  }

  /** 按下一个时间边界调度（accessToken / refreshToken 的 expiring 与 expired）；token 变化时重排 */
  private scheduleExpiration(): void {
    if (this.disposed) return;
    this.cancelExpiration();
    const now = Date.now();
    const { accessToken, expiresAt, refreshToken, refreshExpiresAt } =
      this.state;
    const threshold = this.expiringThresholdMs;
    const candidates: number[] = [];

    if (accessToken && expiresAt !== undefined) {
      const expiry = expiresAt * 1000;
      // 已过期的 token 仍要在下一 tick 走 markExpired；已手动 markExpired 的只保留未来到期点
      if (!this.expiredEmitted || expiry > now) candidates.push(expiry);
      if (threshold > 0) {
        const expiringAt = expiry - threshold;
        if (expiringAt > now && expiringAt < expiry) {
          candidates.push(expiringAt);
        }
      }
    }
    if (refreshToken && refreshExpiresAt !== undefined) {
      const expiry = refreshExpiresAt * 1000;
      // 已过去的 refresh 边界无需再触发：状态变化已由写入时的视图通知覆盖
      if (expiry > now) candidates.push(expiry);
      if (threshold > 0) {
        const expiringAt = expiry - threshold;
        if (expiringAt > now && expiringAt < expiry) {
          candidates.push(expiringAt);
        }
      }
    }
    if (candidates.length === 0) return;

    const nextBoundary = Math.min(...candidates);
    const delay = Math.min(Math.max(nextBoundary - now, 0), MAX_TIMEOUT_MS);
    this.expirationTimer = setTimeout(() => {
      this.expirationTimer = null;
      if (this.disposed) return;
      const firedAt = Date.now();
      // 超时被 MAX_TIMEOUT_MS 截断时，未到点则继续排下一次
      if (firedAt < nextBoundary) {
        this.scheduleExpiration();
        return;
      }
      const accessExpiry =
        this.state.accessToken && this.state.expiresAt !== undefined
          ? this.state.expiresAt * 1000
          : null;
      if (
        accessExpiry !== null &&
        firedAt >= accessExpiry &&
        !this.expiredEmitted
      ) {
        // markExpired 的 emit 已包含视图通知，不再额外 notifyView
        this.markExpired("access token expired");
      } else {
        this.notifyView();
      }
      this.scheduleExpiration();
    }, delay);
    (
      this.expirationTimer as unknown as { unref?: () => void }
    ).unref?.();
  }

  private cancelExpiration(): void {
    if (this.expirationTimer) {
      clearTimeout(this.expirationTimer);
      this.expirationTimer = null;
    }
  }
}
