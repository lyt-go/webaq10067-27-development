/**
 * 脚本预算凭证 / 报告复核清单 / 浏览器重跑申请 / 分段实测证据 的领域逻辑。
 *
 * 关键不变量：
 * 1. 凭证（BudgetCredential）只追加、不改写：管理员调整预算只会为同一生产发布
 *    新建一个版本凭证，旧凭证的真实字节、摘要、预算与条件永远保留。
 * 2. 报告复核清单批准时，把“实际采用的凭证”按值复制成 AdoptionSnapshot，
 *    之后预算链的任何变化都不会改动已交付报告的确认值。
 * 3. 同一复核存在两个预算条件时，reconcileRerun 依据新凭证的在途效力裁定：
 *    continue-old（仍按曾获准的值继续）或 stop-reapply（原复跑停下重新申请）。
 * 4. 不同条件下的复测只追加 MeasureEvidence，可独立查回，绝不回写旧确认。
 */

import { sha256Text } from './sha256'

export const LEDGER_STORAGE_KEY = 'perf-profile-desk:budget-ledger:v1'
export const ATLAS_TRANSFER_KEY = 'perf-profile-desk:atlas-transfer:v1'

export const ATLAS_RELEASE_KEY = 'beiling-atlas'
export const ATLAS_RELEASE_NAME = '北岭步道图册（北坡 · 山脊 · 东谷三段观察路线）'
export const ATLAS_RELEASE_VERSION = '1.3.0'
export const ATLAS_SCRIPT_PATH = '/profile.js'
export const ATLAS_REPORT_CODE = 'REPO-0005'

/** 生产图册根目录 profile.js 的磁盘事实（vite 开发中间件按原样传输同一文件）。 */
export const ATLAS_SCRIPT_SOURCE_BYTES = 394
export const ATLAS_SCRIPT_SOURCE_SHA256 =
  'f0170950e172e6bb0a1f117192ed3bba5be772b48ed0bf1220bc71a964239a00'

export type CacheStatus = 'miss' | 'hit' | 'revalidated' | 'unknown'
export type BudgetPolicy = 'continue-old' | 'stop-reapply'
export type CredentialStatus = 'issued' | 'approved' | 'superseded'
export type ChecklistStatus = 'pending' | 'approved' | 'rejected'
export type RerunStatus = 'in-flight' | 'continued' | 'needs-reapply' | 'stopped' | 'completed'
export type VerdictOutcome = 'continue-old' | 'stop-reapply'
export type EvidenceSource = 'atlas-click' | 'workbench-capture' | 'manual'

export interface RouteShard {
  shardNo: string
  name: string
  startMeters: number
  finishMeters: number
  rawRange: string
}

export interface CaptureConditions {
  observedAt: string
  sourceUrl: string
  cacheStatus: CacheStatus
  cachePolicy: string
  transferSize?: number
  encodedBodySize?: number
  decodedBodySize?: number
  durationMs?: number
  environment: string
  note?: string
}

export interface BudgetReceipt {
  receiptNo: string
  algorithm: 'SHA-256'
  canonical: string
  checksum: string
  issuedAt: string
}

export interface BudgetCredential {
  id: string
  chainId: string
  releaseKey: string
  releaseName: string
  releaseVersion: string
  seq: number
  versionLabel: string
  scriptPath: string
  scriptName: string
  /** 当时真实传输字节（回执口径，采集自实际响应）。 */
  bytes: number
  digestAlgorithm: 'SHA-256'
  digest: string
  /** 该版本获准的脚本预算（字节）。 */
  budgetBytes: number
  conditions: CaptureConditions
  shards: RouteShard[]
  status: CredentialStatus
  createdBy: string
  createdAt: string
  approvedBy?: string
  approvedAt?: string
  approvalNote?: string
  /** 预算调整版本对“已用旧批准发出的在途重跑”的效力。 */
  inFlightPolicy?: BudgetPolicy
  changeReason?: string
  parentId?: string
  receipt: BudgetReceipt
}

export interface AdoptionSnapshot {
  credentialId: string
  versionLabel: string
  seq: number
  releaseKey: string
  scriptPath: string
  bytes: number
  digest: string
  budgetBytes: number
  cacheStatus: CacheStatus
  cachePolicy: string
  conditions: CaptureConditions
  shards: RouteShard[]
  receiptChecksum: string
  receiptIssuedAt: string
  frozenAt: string
  reviewer: string
}

export interface ChecklistItem {
  id: string
  reportCode: string
  reportTitle: string
  title: string
  requirement: string
  status: ChecklistStatus
  reviewer?: string
  decidedAt?: string
  adoptedCredentialId?: string
  snapshot?: AdoptionSnapshot
  note?: string
  createdAt: string
}

export interface BudgetCompliance {
  bytes: number
  budgetBytes: number
  within: boolean
  headroom: number
}

export interface RerunVerdict {
  outcome: VerdictOutcome
  title: string
  reason: string
  evaluatedAt: string
  oldCredentialId: string
  oldVersionLabel: string
  oldBudgetBytes: number
  newerCredentialId?: string
  newerVersionLabel?: string
  newBudgetBytes?: number
  policy?: BudgetPolicy
  compliance?: BudgetCompliance
}

export interface RerunRequest {
  id: string
  applicationCode: string
  reportCode: string
  checklistItemId: string
  reviewer: string
  credentialId: string
  releaseKey: string
  launchedAt: string
  status: RerunStatus
  approvedBytes: number
  approvedDigest: string
  approvedBudgetBytes: number
  evidenceIds: string[]
  verdict?: RerunVerdict
  verdictAt?: string
  reapplyRunId?: string
  completedAt?: string
  note?: string
}

export interface SegmentMeasurement {
  shardNo: string
  name: string
  durationMs?: number
  bytes?: number
  note?: string
}

export interface MeasureEvidence {
  id: string
  reportCode?: string
  runId?: string
  credentialId: string
  releaseKey: string
  conditionLabel: string
  cacheStatus: CacheStatus
  measuredAt: string
  source: EvidenceSource
  scriptPath: string
  bytes?: number
  digest?: string
  shards: RouteShard[]
  segmentMetrics?: SegmentMeasurement[]
  note?: string
  createdAt: string
}

export interface AtlasTransferObs {
  url: string
  name: string
  observedAt: string
  durationMs: number
  transferSize: number
  encodedBodySize: number
  decodedBodySize: number
  cacheStatus: CacheStatus
  renderedShards: string[]
}

export interface LedgerCounters {
  credential: number
  checklist: number
  rerun: number
  evidence: number
}

export interface LedgerState {
  schema: 1
  credentials: BudgetCredential[]
  checklist: ChecklistItem[]
  reruns: RerunRequest[]
  evidence: MeasureEvidence[]
  counters: LedgerCounters
  updatedAt: string
}

export interface CredentialInput {
  releaseKey: string
  releaseName: string
  releaseVersion: string
  scriptPath: string
  bytes: number
  digest: string
  budgetBytes: number
  conditions: CaptureConditions
  shards: RouteShard[]
  createdBy: string
  approvedBy?: string
  approvalNote?: string
  createdAt?: string
  status?: CredentialStatus
  inFlightPolicy?: BudgetPolicy
  changeReason?: string
  parentId?: string
}

export interface AdjustBudgetInput {
  budgetBytes: number
  by: string
  reason: string
  policy: BudgetPolicy
  at?: string
}

export interface ApproveChecklistInput {
  reviewer: string
  credentialId: string
  note?: string
  at?: string
}

export interface LaunchRerunInput {
  checklistItemId: string
  reviewer?: string
  at?: string
  note?: string
}

export interface EvidenceInput {
  credentialId: string
  reportCode?: string
  runId?: string
  conditionLabel: string
  cacheStatus: CacheStatus
  measuredAt?: string
  source?: EvidenceSource
  scriptPath: string
  bytes?: number
  digest?: string
  shards: RouteShard[]
  segmentMetrics?: SegmentMeasurement[]
  note?: string
}

export const RERUN_STATUS_LABELS: Record<RerunStatus, string> = {
  'in-flight': '复跑进行中（按旧批准）',
  continued: '仍按曾获准的值继续',
  'needs-reapply': '需停下并重新申请',
  stopped: '原复跑已停止',
  completed: '重跑已完成',
}

export const VERDICT_TITLES: Record<VerdictOutcome, string> = {
  'continue-old': '裁定：仍可按曾获准的值继续',
  'stop-reapply': '裁定：新的批准要求原复跑停下重新申请',
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function pad4(value: number): string {
  return String(value).padStart(4, '0')
}

/** 从生产图册 profile.js 源码文本中解析三段路线分片（北坡/山脊/东谷）。 */
export function parseRouteShards(sourceText: string): RouteShard[] {
  const pattern = /\[\s*['"]([^'"]+)['"]\s*,\s*(\d+)\s*,\s*(\d+)\s*\]/g
  const shards: RouteShard[] = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(sourceText)) !== null) {
    const name = match[1].trim()
    const startMeters = Number(match[2])
    const finishMeters = Number(match[3])
    if (!name || Number.isNaN(startMeters) || Number.isNaN(finishMeters)) continue
    if (shards.some((item) => item.name === name)) continue
    shards.push({
      shardNo: `SHARD-${pad4(shards.length + 1)}`,
      name,
      startMeters,
      finishMeters,
      rawRange: `${startMeters} 至 ${finishMeters} 米`,
    })
  }
  return shards
}

/** 从图册页面渲染后的 <li> 文本回读分片（desk.js 埋点使用同一套口径）。 */
export function parseRenderedShardText(text: string, index: number): RouteShard | null {
  const match = text.match(/^(.+?)[:：]\s*(\d+)\s*至\s*(\d+)\s*米\s*$/)
  if (!match) return null
  return {
    shardNo: `SHARD-${pad4(index + 1)}`,
    name: match[1].trim(),
    startMeters: Number(match[2]),
    finishMeters: Number(match[3]),
    rawRange: `${match[2]} 至 ${match[3]} 米`,
  }
}

/** 规范化预算回执文本：字段顺序固定，任何人拿到脚本字节与预算都能复算。 */
export function canonicalReceipt(input: {
  credentialId: string
  chainId: string
  scriptPath: string
  bytes: number
  digest: string
  budgetBytes: number
  shards: RouteShard[]
  issuedAt: string
}): string {
  const shardLine = input.shards
    .map((shard) => `${shard.shardNo}:${shard.name}:${shard.startMeters}-${shard.finishMeters}`)
    .join('|')
  return [
    'PERF-DESK::SCRIPT-BUDGET-RECEIPT::v1',
    `credentialId=${input.credentialId}`,
    `chainId=${input.chainId}`,
    `scriptPath=${input.scriptPath}`,
    `bytes=${input.bytes}`,
    `sha256=${input.digest.toLowerCase()}`,
    `budgetBytes=${input.budgetBytes}`,
    `shards=${shardLine}`,
    `issuedAt=${input.issuedAt}`,
  ].join('\n')
}

export function buildReceipt(
  credentialId: string,
  chainId: string,
  fields: {
    scriptPath: string
    bytes: number
    digest: string
    budgetBytes: number
    shards: RouteShard[]
  },
  issuedAt: string,
): BudgetReceipt {
  const canonical = canonicalReceipt({ credentialId, chainId, ...fields, issuedAt })
  return {
    receiptNo: `RCPT-${credentialId.replace(/^BVC-/, '')}`,
    algorithm: 'SHA-256',
    canonical,
    checksum: sha256Text(canonical),
    issuedAt,
  }
}

export function budgetCompliance(credential: { bytes: number; budgetBytes: number }): BudgetCompliance {
  return {
    bytes: credential.bytes,
    budgetBytes: credential.budgetBytes,
    within: credential.bytes <= credential.budgetBytes,
    headroom: credential.budgetBytes - credential.bytes,
  }
}

export interface ReceiptCheck {
  name: string
  ok: boolean
  detail: string
}

/** 不依赖网络的回执自洽复算：重算规范化回执校验和与预算合规。 */
export function verifyCredentialReceipt(credential: BudgetCredential): ReceiptCheck[] {
  const recomputed = canonicalReceipt({
    credentialId: credential.id,
    chainId: credential.chainId,
    scriptPath: credential.scriptPath,
    bytes: credential.bytes,
    digest: credential.digest,
    budgetBytes: credential.budgetBytes,
    shards: credential.shards,
    issuedAt: credential.receipt.issuedAt,
  })
  const checksumOk = sha256Text(recomputed) === credential.receipt.checksum
  const digestShapeOk = /^[a-f0-9]{64}$/i.test(credential.digest)
  const compliance = budgetCompliance(credential)
  return [
    {
      name: '回执校验和',
      ok: checksumOk,
      detail: checksumOk ? '规范化回执重算一致' : '回执校验和与字段不一致，凭证可能被改写',
    },
    {
      name: '脚本摘要格式',
      ok: digestShapeOk,
      detail: digestShapeOk ? 'SHA-256 摘要为 64 位十六进制' : '摘要不是合法 SHA-256',
    },
    {
      name: '预算额度复算',
      ok: compliance.within,
      detail: compliance.within
        ? `真实 ${compliance.bytes} B ≤ 预算 ${compliance.budgetBytes} B，余量 ${compliance.headroom} B`
        : `真实 ${compliance.bytes} B 超出预算 ${compliance.budgetBytes} B，超支 ${-compliance.headroom} B`,
    },
  ]
}

export function verifySnapshot(snapshot: AdoptionSnapshot): ReceiptCheck[] {
  const canonical = canonicalReceipt({
    credentialId: snapshot.credentialId,
    chainId: snapshot.releaseKey,
    scriptPath: snapshot.scriptPath,
    bytes: snapshot.bytes,
    digest: snapshot.digest,
    budgetBytes: snapshot.budgetBytes,
    shards: snapshot.shards,
    issuedAt: snapshot.receiptIssuedAt || snapshot.frozenAt,
  })
  const checksumOk = sha256Text(canonical) === snapshot.receiptChecksum
  const compliance = budgetCompliance(snapshot)
  return [
    {
      name: '采用快照冻结值',
      ok: checksumOk,
      detail: checksumOk
        ? `快照回执复算一致（${snapshot.credentialId} ${snapshot.versionLabel}）`
        : '快照回执复算失败，冻结值已损坏',
    },
    {
      name: '快照预算复算',
      ok: compliance.within,
      detail: compliance.within
        ? `冻结真实字节 ${compliance.bytes} B ≤ 获准预算 ${compliance.budgetBytes} B`
        : `冻结真实字节 ${compliance.bytes} B > 获准预算 ${compliance.budgetBytes} B`,
    },
  ]
}

export function credentialsForChain(state: LedgerState, chainId: string): BudgetCredential[] {
  return state.credentials
    .filter((item) => item.chainId === chainId)
    .sort((a, b) => a.seq - b.seq)
}

export function latestCredentialForChain(state: LedgerState, chainId: string): BudgetCredential | undefined {
  const chain = credentialsForChain(state, chainId)
  return chain[chain.length - 1]
}

export function findCredential(state: LedgerState, id?: string): BudgetCredential | undefined {
  if (!id) return undefined
  return state.credentials.find((item) => item.id === id)
}

function nextCredentialId(state: LedgerState): string {
  state.counters.credential += 1
  return `BVC-${pad4(state.counters.credential)}`
}

function nextChecklistId(state: LedgerState): string {
  state.counters.checklist += 1
  return `CHK-${pad4(state.counters.checklist)}`
}

function nextRerunId(state: LedgerState): { id: string; applicationCode: string } {
  state.counters.rerun += 1
  const id = `RUN-${pad4(state.counters.rerun)}`
  return { id, applicationCode: `APL-${pad4(state.counters.rerun)}` }
}

function nextEvidenceId(state: LedgerState): string {
  state.counters.evidence += 1
  return `EV-${pad4(state.counters.evidence)}`
}

/** 追加一张凭证（不触碰任何既有凭证）。 */
export function createCredential(state: LedgerState, input: CredentialInput, at: string = nowIso()): {
  state: LedgerState
  credential: BudgetCredential
} {
  const next: LedgerState = structuredClone(state)
  const id = nextCredentialId(next)
  const chain = credentialsForChain(next, input.releaseKey)
  const seq = chain.length ? Math.max(...chain.map((item) => item.seq)) + 1 : 1
  const issuedAt = input.createdAt ?? at
  const credential: BudgetCredential = {
    id,
    chainId: input.releaseKey,
    releaseKey: input.releaseKey,
    releaseName: input.releaseName,
    releaseVersion: input.releaseVersion,
    seq,
    versionLabel: `v${seq}`,
    scriptPath: input.scriptPath,
    scriptName: input.scriptPath.split('/').pop() || input.scriptPath,
    bytes: input.bytes,
    digestAlgorithm: 'SHA-256',
    digest: input.digest.toLowerCase(),
    budgetBytes: input.budgetBytes,
    conditions: { ...input.conditions, observedAt: input.conditions.observedAt || issuedAt },
    shards: input.shards.map((shard) => ({ ...shard })),
    status: input.status ?? (input.approvedBy ? 'approved' : 'issued'),
    createdBy: input.createdBy,
    createdAt: issuedAt,
    approvedBy: input.approvedBy,
    approvedAt: input.approvedBy ? issuedAt : undefined,
    approvalNote: input.approvalNote,
    inFlightPolicy: input.inFlightPolicy,
    changeReason: input.changeReason,
    parentId: input.parentId ?? (chain.length ? chain[chain.length - 1].id : undefined),
    receipt: buildReceipt(id, input.releaseKey, {
      scriptPath: input.scriptPath,
      bytes: input.bytes,
      digest: input.digest,
      budgetBytes: input.budgetBytes,
      shards: input.shards,
    }, issuedAt),
  }
  next.credentials.push(credential)
  next.updatedAt = at
  return { state: next, credential }
}

/**
 * 管理员调整预算：为同一生产发布新建版本凭证。
 * 旧凭证原样保留；随后重算该发布下所有在途/待裁定重跑的对账结论。
 */
export function adjustBudget(
  state: LedgerState,
  baseCredentialId: string | undefined,
  input: AdjustBudgetInput,
  at: string = nowIso(),
): { state: LedgerState; credential: BudgetCredential } {
  const next: LedgerState = structuredClone(state)
  const base =
    (baseCredentialId ? findCredential(next, baseCredentialId) : undefined) ??
    next.credentials[next.credentials.length - 1]
  if (!base) throw new Error('没有可调整预算的生产发布凭证')
  const result = createCredential(
    next,
    {
      releaseKey: base.releaseKey,
      releaseName: base.releaseName,
      releaseVersion: base.releaseVersion,
      scriptPath: base.scriptPath,
      bytes: base.bytes,
      digest: base.digest,
      budgetBytes: input.budgetBytes,
      conditions: { ...base.conditions, observedAt: at, note: `预算调整时沿用的脚本真实条件：${base.conditions.cacheStatus}` },
      shards: base.shards.map((shard) => ({ ...shard })),
      createdBy: input.by,
      approvedBy: input.by,
      approvalNote: input.reason,
      status: 'approved',
      inFlightPolicy: input.policy,
      changeReason: input.reason,
      parentId: base.id,
      createdAt: at,
    },
    at,
  )
  const reconciled = reconcileRuns(result.state, at)
  return { state: reconciled, credential: result.credential }
}

/** 批准复核清单项，并把实际采用凭证的当时条件与分片按值冻结为快照。 */
export function approveChecklist(
  state: LedgerState,
  itemId: string,
  input: ApproveChecklistInput,
  at: string = nowIso(),
): { state: LedgerState; item: ChecklistItem } {
  const next = structuredClone(state)
  const item = next.checklist.find((entry) => entry.id === itemId)
  if (!item) throw new Error(`没有找到复核清单项 ${itemId}`)
  const credential = findCredential(next, input.credentialId)
  if (!credential) throw new Error(`没有找到实际采用的凭证 ${input.credentialId}`)
  const snapshot: AdoptionSnapshot = {
    credentialId: credential.id,
    versionLabel: credential.versionLabel,
    seq: credential.seq,
    releaseKey: credential.releaseKey,
    scriptPath: credential.scriptPath,
    bytes: credential.bytes,
    digest: credential.digest,
    budgetBytes: credential.budgetBytes,
    cacheStatus: credential.conditions.cacheStatus,
    cachePolicy: credential.conditions.cachePolicy,
    conditions: structuredClone(credential.conditions),
    shards: credential.shards.map((shard) => ({ ...shard })),
    receiptChecksum: credential.receipt.checksum,
    receiptIssuedAt: credential.receipt.issuedAt,
    frozenAt: at,
    reviewer: input.reviewer,
  }
  item.status = 'approved'
  item.reviewer = input.reviewer
  item.decidedAt = at
  item.adoptedCredentialId = credential.id
  item.snapshot = snapshot
  item.note = input.note || item.note
  next.updatedAt = at
  return { state: next, item }
}

export function rejectChecklist(
  state: LedgerState,
  itemId: string,
  reviewer: string,
  note: string,
  at: string = nowIso(),
): LedgerState {
  const next = structuredClone(state)
  const item = next.checklist.find((entry) => entry.id === itemId)
  if (!item) throw new Error(`没有找到复核清单项 ${itemId}`)
  item.status = 'rejected'
  item.reviewer = reviewer
  item.decidedAt = at
  item.note = note
  next.updatedAt = at
  return next
}

export function addChecklistItem(
  state: LedgerState,
  input: { reportCode: string; reportTitle: string; title: string; requirement: string; createdAt?: string },
  at: string = nowIso(),
): { state: LedgerState; item: ChecklistItem } {
  const next = structuredClone(state)
  const id = nextChecklistId(next)
  const item: ChecklistItem = {
    id,
    reportCode: input.reportCode,
    reportTitle: input.reportTitle,
    title: input.title,
    requirement: input.requirement,
    status: 'pending',
    createdAt: input.createdAt ?? at,
  }
  next.checklist.push(item)
  next.updatedAt = at
  return { state: next, item }
}

/** 复查人凭已批准清单的旧批准发起一次新的浏览器重跑。 */
export function launchRerun(
  state: LedgerState,
  input: LaunchRerunInput,
  at: string = nowIso(),
): { state: LedgerState; run: RerunRequest } {
  const next = structuredClone(state)
  const item = next.checklist.find((entry) => entry.id === input.checklistItemId)
  if (!item) throw new Error(`没有找到复核清单项 ${input.checklistItemId}`)
  if (item.status !== 'approved' || !item.snapshot) {
    throw new Error('该复核项尚未批准并采用凭证，不能凭旧批准发起重跑')
  }
  const { id, applicationCode } = nextRerunId(next)
  const reviewer = input.reviewer?.trim() || item.reviewer || '复查人'
  const run: RerunRequest = {
    id,
    applicationCode,
    reportCode: item.reportCode,
    checklistItemId: item.id,
    reviewer,
    credentialId: item.snapshot.credentialId,
    releaseKey: item.snapshot.releaseKey,
    launchedAt: at,
    status: 'in-flight',
    approvedBytes: item.snapshot.bytes,
    approvedDigest: item.snapshot.digest,
    approvedBudgetBytes: item.snapshot.budgetBytes,
    evidenceIds: [],
    note: input.note,
  }
  next.reruns.push(run)
  const reconciled = reconcileRuns(next, at)
  const created = reconciled.reruns.find((entry) => entry.id === id)!
  return { state: reconciled, run: created }
}

/** 登记一条不同条件下重新测得的证据；只追加，不修改任何报告/凭证/快照。 */
export function addEvidence(
  state: LedgerState,
  input: EvidenceInput,
  at: string = nowIso(),
): { state: LedgerState; evidence: MeasureEvidence } {
  const next = structuredClone(state)
  const id = nextEvidenceId(next)
  const evidence: MeasureEvidence = {
    id,
    reportCode: input.reportCode,
    runId: input.runId,
    credentialId: input.credentialId,
    releaseKey: findCredential(next, input.credentialId)?.releaseKey ?? ATLAS_RELEASE_KEY,
    conditionLabel: input.conditionLabel,
    cacheStatus: input.cacheStatus,
    measuredAt: input.measuredAt ?? at,
    source: input.source ?? 'manual',
    scriptPath: input.scriptPath,
    bytes: input.bytes,
    digest: input.digest?.toLowerCase(),
    shards: input.shards.map((shard) => ({ ...shard })),
    segmentMetrics: input.segmentMetrics?.map((metric) => ({ ...metric })),
    note: input.note,
    createdAt: at,
  }
  next.evidence.push(evidence)
  if (input.runId) {
    const run = next.reruns.find((entry) => entry.id === input.runId)
    if (run && !run.evidenceIds.includes(id)) run.evidenceIds.push(id)
  }
  next.updatedAt = at
  return { state: next, evidence }
}

export function completeRerun(state: LedgerState, runId: string, at: string = nowIso()): LedgerState {
  const next = structuredClone(state)
  const run = next.reruns.find((entry) => entry.id === runId)
  if (!run) throw new Error(`没有找到重跑申请 ${runId}`)
  if (run.status !== 'stopped') {
    run.status = 'completed'
    run.completedAt = at
  }
  next.updatedAt = at
  return next
}

/** 新批准要求停下时，按最新预算凭证重新申请一次重跑，并把原申请标记为已停止。 */
export function reapplyRerun(
  state: LedgerState,
  runId: string,
  reviewer?: string,
  at: string = nowIso(),
): { state: LedgerState; oldRun: RerunRequest; newRun: RerunRequest } {
  const next = structuredClone(state)
  const oldRun = next.reruns.find((entry) => entry.id === runId)
  if (!oldRun) throw new Error(`没有找到原重跑申请 ${runId}`)
  const latest = latestCredentialForChain(next, oldRun.releaseKey)
  if (!latest) throw new Error('同一生产发布缺少新的预算凭证，无法重新申请')
  const { id, applicationCode } = nextRerunId(next)
  const newRun: RerunRequest = {
    id,
    applicationCode,
    reportCode: oldRun.reportCode,
    checklistItemId: oldRun.checklistItemId,
    reviewer: reviewer?.trim() || oldRun.reviewer,
    credentialId: latest.id,
    releaseKey: latest.releaseKey,
    launchedAt: at,
    status: 'in-flight',
    approvedBytes: latest.bytes,
    approvedDigest: latest.digest,
    approvedBudgetBytes: latest.budgetBytes,
    evidenceIds: [],
    note: `按 ${latest.id} ${latest.versionLabel} 新预算重新申请；原申请 ${oldRun.applicationCode} 应停止`,
  }
  next.reruns.push(newRun)
  oldRun.status = 'stopped'
  oldRun.reapplyRunId = id
  next.updatedAt = at
  const reconciled = reconcileRuns(next, at)
  return {
    state: reconciled,
    oldRun: reconciled.reruns.find((entry) => entry.id === runId)!,
    newRun: reconciled.reruns.find((entry) => entry.id === id)!,
  }
}

/** 计算单个重跑申请面对的两个预算条件与裁定。 */
export function reconcileRerun(run: RerunRequest, state: LedgerState, at: string = nowIso()): RerunVerdict {
  const adopted = findCredential(state, run.credentialId)
  const chain = credentialsForChain(state, run.releaseKey)
  const adoptedSeq = adopted?.seq ?? 0
  const newer = chain.filter((item) => item.seq > adoptedSeq).sort((a, b) => b.seq - a.seq)[0]
  const oldBudget = run.approvedBudgetBytes
  const oldLabel = adopted?.versionLabel ?? 'v1'

  if (!newer) {
    return {
      outcome: 'continue-old',
      title: VERDICT_TITLES['continue-old'],
      reason: `同一生产发布没有比 ${run.credentialId}（${oldLabel}）更新的预算条件，原复跑继续按曾获准的 ${oldBudget} B 预算执行，已确认值不受影响。`,
      evaluatedAt: at,
      oldCredentialId: run.credentialId,
      oldVersionLabel: oldLabel,
      oldBudgetBytes: oldBudget,
    }
  }

  const compliance = budgetCompliance({ bytes: newer.bytes, budgetBytes: newer.budgetBytes })
  const policy: BudgetPolicy = newer.inFlightPolicy ?? 'continue-old'
  const policyText =
    policy === 'stop-reapply'
      ? `新批准凭证 ${newer.id}（${newer.versionLabel}）明确要求：已用旧批准发出的原复跑停下，按新预算重新申请。`
      : `新预算凭证 ${newer.id}（${newer.versionLabel}）的效力为不溯及在途复跑，仅对后续申请生效。`
  const complianceText = compliance.within
    ? `回执复算：脚本真实 ${compliance.bytes} B 仍在新预算 ${compliance.budgetBytes} B 内（余量 ${compliance.headroom} B）。`
    : `回执复算：脚本真实 ${compliance.bytes} B 已超出新预算 ${compliance.budgetBytes} B（超支 ${-compliance.headroom} B），新条件不可直接沿用。`

  if (policy === 'stop-reapply') {
    return {
      outcome: 'stop-reapply',
      title: VERDICT_TITLES['stop-reapply'],
      reason: `${policyText}${complianceText}旧凭证 ${run.credentialId} 的 ${oldBudget} B 已确认值保持冻结，不会被新预算改写。`,
      evaluatedAt: at,
      oldCredentialId: run.credentialId,
      oldVersionLabel: oldLabel,
      oldBudgetBytes: oldBudget,
      newerCredentialId: newer.id,
      newerVersionLabel: newer.versionLabel,
      newBudgetBytes: newer.budgetBytes,
      policy,
      compliance,
    }
  }

  return {
    outcome: 'continue-old',
    title: VERDICT_TITLES['continue-old'],
    reason: `${policyText}原申请 ${run.applicationCode} 仍可按曾获准的 ${oldBudget} B（${run.credentialId} ${oldLabel}）继续；${complianceText}新预算 ${newer.budgetBytes} B 只约束重新申请。`,
    evaluatedAt: at,
    oldCredentialId: run.credentialId,
    oldVersionLabel: oldLabel,
    oldBudgetBytes: oldBudget,
    newerCredentialId: newer.id,
    newerVersionLabel: newer.versionLabel,
    newBudgetBytes: newer.budgetBytes,
    policy,
    compliance,
  }
}

/** 重算全部重跑申请的裁定并回写结论/状态（已停止、已完成的人工终态保留）。 */
export function reconcileRuns(state: LedgerState, at: string = nowIso()): LedgerState {
  const next = structuredClone(state)
  for (const run of next.reruns) {
    const verdict = reconcileRerun(run, next, at)
    run.verdict = verdict
    run.verdictAt = verdict.evaluatedAt
    if (run.status === 'stopped' || run.status === 'completed') {
      // 人工终态（已停止重新申请 / 已完成）保留，只刷新对账结论。
      continue
    }
    // 非终态的状态由最新预算条件的裁定派生：最新条件要求停 → 待重新申请；
    // 否则原申请仍按其采用的获准值继续。
    run.status = verdict.outcome === 'stop-reapply' ? 'needs-reapply' : 'continued'
  }
  next.updatedAt = at
  return next
}

/** 生产图册三段分片的固定事实（与 frontend/profile.js 一致）。 */
export function atlasSeedShards(): RouteShard[] {
  return [
    { shardNo: 'SHARD-0001', name: '北坡', startMeters: 116, finishMeters: 238, rawRange: '116 至 238 米' },
    { shardNo: 'SHARD-0002', name: '山脊', startMeters: 238, finishMeters: 351, rawRange: '238 至 351 米' },
    { shardNo: 'SHARD-0003', name: '东谷', startMeters: 351, finishMeters: 127, rawRange: '351 至 127 米' },
  ]
}

function seedConditions(overrides: Partial<CaptureConditions> = {}): CaptureConditions {
  return {
    observedAt: '2026-12-08T09:12:05+08:00',
    sourceUrl: 'http://127.0.0.1:5173/profile.js',
    cacheStatus: 'miss',
    cachePolicy: 'no-cache',
    transferSize: 712,
    encodedBodySize: ATLAS_SCRIPT_SOURCE_BYTES,
    decodedBodySize: ATLAS_SCRIPT_SOURCE_BYTES,
    durationMs: 23,
    environment: 'Chromium 浏览器进入生产图册并点击“查看沿线剖面”',
    note: '首次进入沿线图册，动态 import 真实传输 profile.js',
    ...overrides,
  }
}

/**
 * 首次打开时播种的“故事现场”：
 * 已交付的 REPO-0005 报告复核清单批准了 BVC-0001（旧预算 512B）并冻结快照；
 * 复查员 lisi 凭旧批准发出 RUN-0001；管理员周衡并发把预算调整为 BVC-0002（256B，
 * 效力 stop-reapply）；系统据此裁定原复跑停下重新申请；
 * EV-0001/EV-0002 是不同条件下可独立查回的三段实测证据。
 */
export function seedLedger(): LedgerState {
  const base: LedgerState = {
    schema: 1,
    credentials: [],
    checklist: [],
    reruns: [],
    evidence: [],
    counters: { credential: 0, checklist: 0, rerun: 0, evidence: 0 },
    updatedAt: '2026-12-09T08:30:00+08:00',
  }

  const v1Created = createCredential(
    base,
    {
      releaseKey: ATLAS_RELEASE_KEY,
      releaseName: ATLAS_RELEASE_NAME,
      releaseVersion: ATLAS_RELEASE_VERSION,
      scriptPath: ATLAS_SCRIPT_PATH,
      bytes: ATLAS_SCRIPT_SOURCE_BYTES,
      digest: ATLAS_SCRIPT_SOURCE_SHA256,
      budgetBytes: 512,
      conditions: seedConditions(),
      shards: atlasSeedShards(),
      createdBy: 'zhangsan',
      approvedBy: 'lisi',
      approvalNote: '复查人核对真实传输字节、SHA-256 回执与三段分片后批准',
      status: 'approved',
      createdAt: '2026-12-08T09:12:05+08:00',
    },
    '2026-12-08T09:40:00+08:00',
  )
  const v1 = v1Created.state

  // 报告 REPO-0005 的复核清单第一项：批准动作落到清单，并采用 BVC-0001。
  const chk1Created = addChecklistItem(
    v1,
    {
      reportCode: ATLAS_REPORT_CODE,
      reportTitle: '北岭图册沿线剖面性能报告',
      title: '沿线剖面真实脚本与预算回执复核',
      requirement: '复查人从实际采用的凭证读取当时真实条件（缓存/传输）与北坡、山脊、东谷三段分片，复算字节与 SHA-256 回执后批准。',
      createdAt: '2026-12-08T09:30:00+08:00',
    },
    '2026-12-08T09:30:00+08:00',
  )
  const chk1Id = chk1Created.item.id
  const approvedState = approveChecklist(
    chk1Created.state,
    chk1Id,
    { reviewer: 'lisi', credentialId: 'BVC-0001', note: '已交付报告 REPO-0005 的复核批准；采用凭证 BVC-0001 的当时条件与分片。', at: '2026-12-08T09:42:00+08:00' },
    '2026-12-08T09:42:00+08:00',
  ).state

  const withChk2 = addChecklistItem(
    approvedState,
    {
      reportCode: ATLAS_REPORT_CODE,
      reportTitle: '北岭图册沿线剖面性能报告',
      title: '三段复测证据独立归档复核',
      requirement: '核对热缓存等不同条件下重新测得的三段证据是否独立查回，且未回写原报告确认值。',
      createdAt: '2026-12-09T08:10:00+08:00',
    },
    '2026-12-09T08:10:00+08:00',
  ).state

  const runLaunched = launchRerun(
    withChk2,
    { checklistItemId: chk1Id, reviewer: 'lisi', note: '复查员凭 BVC-0001 旧批准发出新的浏览器重跑', at: '2026-12-08T10:05:00+08:00' },
    '2026-12-08T10:05:00+08:00',
  ).state
  const run1 = runLaunched.reruns[0]

  const adjusted = adjustBudget(
    runLaunched,
    'BVC-0001',
    {
      budgetBytes: 256,
      by: '管理员·周衡',
      reason: '并发调整同一生产发布预算：收紧北岭图册沿线脚本预算至 256 B',
      policy: 'stop-reapply',
      at: '2026-12-08T10:07:00+08:00',
    },
    '2026-12-08T10:07:00+08:00',
  ).state

  const withEv1 = addEvidence(
    adjusted,
    {
      reportCode: ATLAS_REPORT_CODE,
      credentialId: 'BVC-0001',
      conditionLabel: '冷缓存首次沿线实测（原确认证据）',
      cacheStatus: 'miss',
      measuredAt: '2026-12-08T09:12:05+08:00',
      source: 'atlas-click',
      scriptPath: ATLAS_SCRIPT_PATH,
      bytes: ATLAS_SCRIPT_SOURCE_BYTES,
      digest: ATLAS_SCRIPT_SOURCE_SHA256,
      shards: atlasSeedShards(),
      segmentMetrics: [
        { shardNo: 'SHARD-0001', name: '北坡', durationMs: 8, note: '116 至 238 米区间剖面渲染' },
        { shardNo: 'SHARD-0002', name: '山脊', durationMs: 7, note: '238 至 351 米区间剖面渲染' },
        { shardNo: 'SHARD-0003', name: '东谷', durationMs: 6, note: '351 至 127 米区间剖面渲染' },
      ],
      note: '生产图册点击“查看沿线剖面”时的真实脚本传输与三段分片，支撑 REPO-0005 原确认。',
    },
    '2026-12-08T09:15:00+08:00',
  ).state

  const withEv2 = addEvidence(
    withEv1,
    {
      reportCode: ATLAS_REPORT_CODE,
      runId: run1.id,
      credentialId: 'BVC-0001',
      conditionLabel: '热缓存二次复测（另一三段图册实测）',
      cacheStatus: 'revalidated',
      measuredAt: '2026-12-09T08:20:00+08:00',
      source: 'atlas-click',
      scriptPath: ATLAS_SCRIPT_PATH,
      bytes: ATLAS_SCRIPT_SOURCE_BYTES,
      digest: ATLAS_SCRIPT_SOURCE_SHA256,
      shards: atlasSeedShards(),
      segmentMetrics: [
        { shardNo: 'SHARD-0001', name: '北坡', durationMs: 3 },
        { shardNo: 'SHARD-0002', name: '山脊', durationMs: 3 },
        { shardNo: 'SHARD-0003', name: '东谷', durationMs: 2 },
      ],
      note: '复查员旧批准重跑中的另一三段实测；条件不同，独立归档，不改进原确认。',
    },
    '2026-12-09T08:22:00+08:00',
  ).state

  return reconcileRuns(withEv2, '2026-12-09T08:30:00+08:00')
}

/** 从任意文本中提取版本号式编号（兜底）。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(2)} KiB`
}
