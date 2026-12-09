/**
 * 预算凭证台账的本地持久化与动作封装。
 * 数据保存在独立 localStorage 键 perf-profile-desk:budget-ledger:v1，
 * 与工作台通用 entries 存储互不影响；首次打开写入播种的故事现场。
 */

import {
  addChecklistItem as domainAddChecklistItem,
  addEvidence as domainAddEvidence,
  adjustBudget as domainAdjustBudget,
  approveChecklist as domainApproveChecklist,
  completeRerun as domainCompleteRerun,
  createCredential as domainCreateCredential,
  launchRerun as domainLaunchRerun,
  parseRouteShards,
  reapplyRerun as domainReapplyRerun,
  reconcileRuns,
  rejectChecklist as domainRejectChecklist,
  seedLedger,
  ATLAS_TRANSFER_KEY,
  LEDGER_STORAGE_KEY,
  type AdjustBudgetInput,
  type ApproveChecklistInput,
  type AtlasTransferObs,
  type ChecklistItem,
  type CredentialInput,
  type EvidenceInput,
  type LedgerState,
  type LaunchRerunInput,
  type BudgetCredential,
  type MeasureEvidence,
  type RerunRequest,
  type RouteShard,
  type CacheStatus,
} from '@/domain/budget-ledger'
import { sha256Bytes } from '@/domain/sha256'

let cache: LedgerState | null = null
const listeners = new Set<() => void>()

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readRaw(): LedgerState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as LedgerState
    if (!parsed || parsed.schema !== 1 || !Array.isArray(parsed.credentials) || !Array.isArray(parsed.checklist)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function getLedger(): LedgerState {
  if (cache) return cache
  const stored = readRaw()
  if (stored) {
    cache = stored
    return cache
  }
  const seeded = seedLedger()
  cache = seeded
  persist(seeded)
  return cache
}

export function persist(state: LedgerState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(state))
  }
  listeners.forEach((listener) => listener())
}

export function reloadLedger(): LedgerState {
  cache = readRaw()
  if (!cache) {
    cache = seedLedger()
    persist(cache)
  }
  return cache
}

export function resetLedger(): LedgerState {
  const seeded = seedLedger()
  persist(seeded)
  return seeded
}

/** 跨标签页并发：另一个标签（复查员重跑 / 管理员调预算）落盘后刷新本页缓存。 */
export function subscribeLedger(listener: () => void): () => void {
  listeners.add(listener)
  if (typeof window !== 'undefined') {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LEDGER_STORAGE_KEY) {
        cache = null
        listener()
      }
      if (event.key === ATLAS_TRANSFER_KEY) {
        listener()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }
  return () => listeners.delete(listener)
}

function commit(result: { state: LedgerState }): LedgerState {
  persist(result.state)
  return result.state
}

export function actionCreateCredential(input: CredentialInput): BudgetCredential {
  const result = domainCreateCredential(getLedger(), input)
  commit(result)
  return result.credential
}

export function actionAdjustBudget(
  baseCredentialId: string | undefined,
  input: AdjustBudgetInput,
): { credential: BudgetCredential; state: LedgerState } {
  const result = domainAdjustBudget(getLedger(), baseCredentialId, input)
  commit(result)
  return { credential: result.credential, state: result.state }
}

export function actionApproveChecklist(itemId: string, input: ApproveChecklistInput): ChecklistItem {
  const result = domainApproveChecklist(getLedger(), itemId, input)
  commit(result)
  return result.item
}

export function actionRejectChecklist(itemId: string, reviewer: string, note: string): LedgerState {
  const state = domainRejectChecklist(getLedger(), itemId, reviewer, note)
  return commit({ state })
}

export function actionAddChecklistItem(
  input: { reportCode: string; reportTitle: string; title: string; requirement: string },
): ChecklistItem {
  const result = domainAddChecklistItem(getLedger(), input)
  commit(result)
  return result.item
}

export function actionLaunchRerun(input: LaunchRerunInput): RerunRequest {
  const result = domainLaunchRerun(getLedger(), input)
  commit(result)
  return result.run
}

export function actionAddEvidence(input: EvidenceInput): MeasureEvidence {
  const result = domainAddEvidence(getLedger(), input)
  commit(result)
  return result.evidence
}

export function actionCompleteRerun(runId: string): LedgerState {
  return commit({ state: domainCompleteRerun(getLedger(), runId) })
}

export function actionReapplyRerun(runId: string, reviewer?: string): { oldRun: RerunRequest; newRun: RerunRequest } {
  const result = domainReapplyRerun(getLedger(), runId, reviewer)
  commit(result)
  return { oldRun: result.oldRun, newRun: result.newRun }
}

export function actionReconcile(): LedgerState {
  return commit({ state: reconcileRuns(getLedger()) })
}

// ---------------------------------------------------------------------------
// 生产图册真实脚本传输采集
// ---------------------------------------------------------------------------

export interface ScriptCapture {
  scriptPath: string
  sourceUrl: string
  bytes: number
  digest: string
  text: string
  shards: RouteShard[]
  capturedAt: string
  cacheStatus: CacheStatus
  transferSize?: number
  encodedBodySize?: number
  decodedBodySize?: number
  durationMs?: number
}

function deriveCacheStatus(entry: PerformanceResourceTiming | undefined): CacheStatus {
  if (!entry) return 'unknown'
  const status = (entry as PerformanceResourceTiming & { responseStatus?: number }).responseStatus
  if (status === 304) return 'revalidated'
  if (entry.transferSize === 0 && entry.decodedBodySize > 0) return 'hit'
  if (entry.transferSize > 0) return 'miss'
  return 'unknown'
}

/** 实际请求脚本 URL，对响应字节计算真实字节数与 SHA-256，并解析三段分片。 */
export async function captureScript(scriptPath: string): Promise<ScriptCapture> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    throw new Error('当前环境不支持浏览器采集')
  }
  const response = await fetch(scriptPath)
  if (!response.ok) throw new Error(`脚本采集失败：HTTP ${response.status} ${response.statusText}`)
  const buffer = await response.arrayBuffer()
  const bytes = buffer.byteLength
  const digest = sha256Bytes(new Uint8Array(buffer))
  const text = new TextDecoder('utf-8').decode(buffer)
  const shards = parseRouteShards(text)
  const sourceUrl = new URL(scriptPath, window.location.origin).href
  const entries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
    (entry) => entry.name === sourceUrl || entry.name.endsWith(scriptPath),
  )
  .sort((a, b) => b.startTime - a.startTime)
  const entry = entries[0]
  return {
    scriptPath,
    sourceUrl,
    bytes,
    digest,
    text,
    shards,
    capturedAt: new Date().toISOString(),
    cacheStatus: deriveCacheStatus(entry),
    transferSize: entry?.transferSize,
    encodedBodySize: entry?.encodedBodySize,
    decodedBodySize: entry?.decodedBodySize,
    durationMs: entry ? Math.round(entry.duration) : undefined,
  }
}

/** 读取 desk.js 在生产图册点击“查看沿线剖面”时写入的真实传输观测。 */
export function readAtlasTransfers(): AtlasTransferObs[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  const raw = window.localStorage.getItem(ATLAS_TRANSFER_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as AtlasTransferObs[]
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item) => item && typeof item.url === 'string')
      .sort((a, b) => (a.observedAt < b.observedAt ? 1 : -1))
  } catch {
    return []
  }
}

export interface NetworkVerifyResult {
  match: boolean
  message: string
  capture?: ScriptCapture
}

/** 用当前线上（dev server）实际传输复算凭证的字节与摘要。 */
export async function verifyCredentialNetwork(credential: BudgetCredential): Promise<NetworkVerifyResult> {
  try {
    const capture = await captureScript(credential.scriptPath)
    const bytesOk = capture.bytes === credential.bytes
    const digestOk = capture.digest === credential.digest.toLowerCase()
    if (bytesOk && digestOk) {
      return {
        match: true,
        message: `联网复算一致：实际传输 ${capture.bytes} B，SHA-256 ${capture.digest.slice(0, 16)}… 与凭证冻结值相同`,
        capture,
      }
    }
    const parts: string[] = []
    if (!bytesOk) parts.push(`字节不一致：凭证 ${credential.bytes} B / 实际 ${capture.bytes} B`)
    if (!digestOk) parts.push('SHA-256 不一致')
    return { match: false, message: `联网复算未通过：${parts.join('；')}`, capture }
  } catch (error) {
    return {
      match: false,
      message: `联网复算失败：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

// 供浏览器内自动化/复查脚本调用的稳定桥接（不依赖 Vue 组件）。
if (typeof window !== 'undefined') {
  const bridge = {
    storageKey: LEDGER_STORAGE_KEY,
    atlasTransferKey: ATLAS_TRANSFER_KEY,
    getLedger,
    resetLedger,
    reloadLedger,
    captureScript,
    readAtlasTransfers,
    createCredential: actionCreateCredential,
    adjustBudget: actionAdjustBudget,
    approveChecklist: actionApproveChecklist,
    launchRerun: actionLaunchRerun,
    addEvidence: actionAddEvidence,
    reapplyRerun: actionReapplyRerun,
    completeRerun: actionCompleteRerun,
    reconcile: actionReconcile,
  }
  ;(window as unknown as { __PERF_BUDGET_LEDGER__?: typeof bridge }).__PERF_BUDGET_LEDGER__ = bridge
}
