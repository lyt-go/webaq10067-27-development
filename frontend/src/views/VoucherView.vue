<template>
  <section class="page voucher-page" data-testid="voucher-view" data-module="voucher">
    <header class="page-head">
      <div>
        <h2>脚本预算凭证</h2>
        <p class="page-desc">
          为生产图册真实传输的剖面脚本建立可复算的预算回执：冻结真实字节与 SHA-256，
          记录当时缓存条件与三段分片；预算调整只追加新版本，绝不改写已确认凭证。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" type="button" data-testid="capture-credential" @click="openCapture">
          采集图册真实脚本生成凭证
        </button>
        <button class="btn" type="button" data-testid="create-credential" @click="openManual">
          手工登记凭证
        </button>
        <button class="btn ghost" type="button" data-testid="reset-ledger" @click="resetAll">
          重置凭证台账
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card"><span class="stat-label">凭证总数</span><strong class="stat-value">{{ stats.total }}</strong></article>
      <article class="stat-card"><span class="stat-label">已批准凭证</span><strong class="stat-value">{{ stats.approved }}</strong></article>
      <article class="stat-card"><span class="stat-label">预算版本（含调整）</span><strong class="stat-value">{{ stats.versions }}</strong></article>
      <article class="stat-card"><span class="stat-label">回执复算超预算</span><strong class="stat-value" :class="{ 'over-budget': stats.overBudget > 0 }">{{ stats.overBudget }}</strong></article>
    </div>

    <div v-if="latestTransfer" class="transfer-banner" data-testid="atlas-transfer-banner">
      <div>
        <h3>检测到生产图册点击的真实脚本传输</h3>
        <p>
          {{ latestTransfer.observedAt.replace('T', ' ').slice(0, 19) }} ｜
          <code>{{ latestTransfer.url }}</code> ｜
          传输 {{ latestTransfer.transferSize }} B / 正文 {{ latestTransfer.decodedBodySize }} B ｜
          缓存：{{ cacheLabel(latestTransfer.cacheStatus) }} ｜ 耗时 {{ latestTransfer.durationMs }} ms
        </p>
        <p v-if="latestTransfer.renderedShards.length" class="transfer-shards">
          图册渲染分片：{{ latestTransfer.renderedShards.join('；') }}
        </p>
      </div>
      <button class="btn primary" type="button" data-testid="use-transfer-capture" @click="openCapture">
        用该笔传输生成凭证
      </button>
    </div>

    <div class="rule-note">
      凭证是<b>只追加</b>的预算回执。同一生产发布调整预算会生成新的版本凭证；
      报告复核清单批准时采用的是某一张具体凭证的<b>值快照</b>，因此并发的预算调整
      不会悄悄改掉之前的已确认值。重跑申请的继续/停止裁定见
      <RouterLink to="/review" data-testid="voucher-goto-review">报告复核清单台</RouterLink>。
    </div>

    <div v-for="chain in chains" :key="chain.chainId" class="chain-block" :data-testid="`chain-${chain.chainId}`">
      <header class="chain-head">
        <div>
          <h3>{{ chain.releaseName }}</h3>
          <p class="chain-meta">
            发布标识 <code>{{ chain.chainId }}</code> ｜ 生产版本 {{ chain.releaseVersion }} ｜
            预算链 {{ chain.credentials.length }} 个版本 ｜ 当前最新
            <b>{{ chain.latest.id }}（{{ chain.latest.versionLabel }}，预算 {{ chain.latest.budgetBytes }} B）</b>
          </p>
        </div>
        <button
          class="btn"
          type="button"
          :data-testid="`adjust-budget-chain-${chain.chainId}`"
          @click="openAdjust(chain.latest)"
        >
          调整预算 · 新建凭证版本
        </button>
      </header>

      <div class="cred-grid">
        <article
          v-for="cred in chain.credentials"
          :key="cred.id"
          class="cred-card"
          :data-testid="`credential-${cred.id}`"
          :data-status="cred.status"
        >
          <div class="cred-card-head">
            <div class="cred-id-line">
              <span class="cred-id">{{ cred.id }}</span>
              <span class="version-tag">{{ cred.versionLabel }}</span>
              <span class="badge" :class="cred.status === 'approved' ? 'badge-approved' : 'badge-issued'">
                {{ cred.status === 'approved' ? '已批准' : cred.status === 'superseded' ? '已被新版本取代' : '已签发' }}
              </span>
              <span v-if="cred.parentId" class="parent-link">← 基于 {{ cred.parentId }}</span>
            </div>
            <button class="link" type="button" :data-testid="`adjust-budget-${cred.id}`" @click="openAdjust(cred)">
              调整此预算
            </button>
          </div>

          <dl class="cred-facts">
            <div><dt>脚本路径</dt><dd><code>{{ cred.scriptPath }}</code></dd></div>
            <div><dt>真实字节</dt><dd class="mono strong">{{ cred.bytes }} B</dd></div>
            <div><dt>预算额度</dt><dd class="mono strong" :class="compliance(cred).within ? 'ok-text' : 'bad-text'">
              {{ cred.budgetBytes }} B（{{ compliance(cred).within ? `余量 ${compliance(cred).headroom} B` : `超支 ${-compliance(cred).headroom} B` }}）
            </dd></div>
            <div><dt>SHA-256</dt><dd class="mono digest" :title="cred.digest">{{ cred.digest }}</dd></div>
            <div><dt>当时缓存条件</dt><dd>{{ cacheLabel(cred.conditions.cacheStatus) }} ／ {{ cred.conditions.cachePolicy }}</dd></div>
            <div><dt>采集时刻</dt><dd>{{ cred.conditions.observedAt.replace('T', ' ').slice(0, 19) }}</dd></div>
            <div><dt>登记 / 批准</dt><dd>{{ cred.createdBy }}<template v-if="cred.approvedBy"> ／ 批准 {{ cred.approvedBy }}</template></dd></div>
            <div v-if="cred.changeReason"><dt>调整原因</dt><dd>{{ cred.changeReason }}</dd></div>
            <div v-if="cred.inFlightPolicy"><dt>在途重跑效力</dt><dd>
              <span :class="cred.inFlightPolicy === 'stop-reapply' ? 'bad-text' : 'ok-text'">
                {{ cred.inFlightPolicy === 'stop-reapply' ? '原复跑停下重新申请' : '不溯及在途，按旧值继续' }}
              </span>
            </dd></div>
          </dl>

          <div class="cred-shards">
            <h4>当时真实分片（{{ cred.shards.length }} 段）</h4>
            <table class="shard-table">
              <thead><tr><th>分片编号</th><th>路段</th><th>真实区间</th></tr></thead>
              <tbody>
                <tr v-for="shard in cred.shards" :key="shard.shardNo">
                  <td class="mono">{{ shard.shardNo }}</td>
                  <td>{{ shard.name }}</td>
                  <td>{{ shard.rawRange }}</td>
                </tr>
                <tr v-if="!cred.shards.length"><td colspan="3" class="empty-hint">未记录分片</td></tr>
              </tbody>
            </table>
          </div>

          <div class="receipt-box" :data-testid="`receipt-${cred.id}`">
            <div class="receipt-head">
              <span>预算回执 {{ cred.receipt.receiptNo }}（可复算）</span>
              <span class="receipt-checksum mono" :title="cred.receipt.checksum">校验 {{ cred.receipt.checksum.slice(0, 16) }}…</span>
            </div>
            <pre class="receipt-canonical">{{ cred.receipt.canonical }}</pre>
            <div class="receipt-actions">
              <button class="btn" type="button" :data-testid="`verify-receipt-${cred.id}`" @click="verifyReceipt(cred)">复算回执</button>
              <button class="btn" type="button" :data-testid="`verify-network-${cred.id}`" :disabled="networkBusyId === cred.id" @click="verifyNetwork(cred)">
                {{ networkBusyId === cred.id ? '联网复算中…' : '联网复算真实脚本' }}
              </button>
            </div>
            <ul v-if="verifyMap[cred.id]?.receipts" class="check-list" :data-testid="`verify-result-${cred.id}`">
              <li v-for="check in (verifyMap[cred.id]?.receipts ?? [])" :key="check.name" :class="check.ok ? 'check-ok' : 'check-bad'">
                {{ check.ok ? '✓' : '✗' }} {{ check.name }}：{{ check.detail }}
              </li>
            </ul>
            <p v-if="verifyMap[cred.id]?.network" class="network-result" :class="verifyMap[cred.id]?.network?.match ? 'check-ok' : 'check-bad'" data-testid="network-result">
              {{ verifyMap[cred.id]?.network?.match ? '✓' : '✗' }} {{ verifyMap[cred.id]?.network?.message }}
            </p>
          </div>
        </article>
      </div>
    </div>

    <!-- 凭证登记 / 采集弹窗 -->
    <div v-if="formOpen" class="modal-backdrop" data-testid="credential-form-modal" @click.self="closeForm">
      <form class="modal wide-modal" @submit.prevent="submitCredential">
        <h3>{{ formMode === 'capture' ? '采集真实脚本并生成预算凭证' : '手工登记脚本预算凭证' }}</h3>
        <p class="modal-hint">字节与 SHA-256 取自实际脚本响应；回执规范化文本可被任何人复算。</p>

        <div class="form-grid">
          <label class="create-field"><span>生产发布标识</span>
            <input v-model="form.releaseKey" data-testid="cred-release-key" />
          </label>
          <label class="create-field"><span>生产发布名称</span>
            <input v-model="form.releaseName" data-testid="cred-release-name" />
          </label>
          <label class="create-field"><span>生产版本</span>
            <input v-model="form.releaseVersion" data-testid="cred-release-version" placeholder="1.3.0" />
          </label>
          <label class="create-field"><span>脚本路径 / URL</span>
            <input v-model="form.scriptPath" data-testid="cred-script-path" />
          </label>
          <label class="create-field"><span>预算额度（字节）</span>
            <input v-model="form.budgetBytes" type="number" min="0" step="1" data-testid="cred-budget-bytes" required />
          </label>
          <label class="create-field"><span>真实字节（采集回填，可核对）</span>
            <input v-model="form.bytes" type="number" min="0" data-testid="cred-bytes" required />
          </label>
          <label class="create-field form-span-2"><span>SHA-256 摘要</span>
            <input v-model="form.digest" data-testid="cred-digest" placeholder="64 位十六进制" required />
          </label>
          <label class="create-field"><span>登记人</span>
            <input v-model="form.createdBy" data-testid="cred-created-by" />
          </label>
          <label class="create-field"><span>批准人（填写后凭证为已批准）</span>
            <input v-model="form.approvedBy" data-testid="cred-approved-by" placeholder="如 lisi" />
          </label>
          <label class="create-field"><span>缓存条件</span>
            <select v-model="form.cacheStatus" data-testid="cred-cache-status" class="select-input">
              <option value="miss">缓存未命中（真实传输）</option>
              <option value="hit">缓存命中</option>
              <option value="revalidated">重新校验（304）</option>
              <option value="unknown">未知</option>
            </select>
          </label>
          <label class="create-field"><span>缓存策略</span>
            <input v-model="form.cachePolicy" data-testid="cred-cache-policy" />
          </label>
          <label class="create-field form-span-2"><span>真实采集环境 / 条件说明</span>
            <input v-model="form.environment" data-testid="cred-environment" />
          </label>
        </div>

        <div class="capture-row">
          <button class="btn" type="button" data-testid="cred-capture" :disabled="capturing" @click="runCapture">
            {{ capturing ? '正在采集…' : '采集 / 复算真实脚本' }}
          </button>
          <span class="capture-status" data-testid="cred-capture-status" :class="captureError ? 'check-bad' : captured ? 'check-ok' : ''">
            {{ captureStatusText }}
          </span>
        </div>

        <div v-if="formShards.length" class="form-shards">
          <h4>解析到的分片（{{ formShards.length }} 段，将写入凭证当时快照）</h4>
          <table class="shard-table">
            <thead><tr><th>编号</th><th>路段</th><th>区间</th></tr></thead>
            <tbody>
              <tr v-for="shard in formShards" :key="shard.shardNo"><td class="mono">{{ shard.shardNo }}</td><td>{{ shard.name }}</td><td>{{ shard.rawRange }}</td></tr>
            </tbody>
          </table>
        </div>

        <div v-if="formMessage" class="error-text" data-testid="cred-form-message">{{ formMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="closeForm">取消</button>
          <button class="btn primary" type="submit" data-testid="cred-submit" :disabled="submitting">
            {{ submitting ? '生成中…' : '生成预算凭证与回执' }}
          </button>
        </div>
      </form>
    </div>

    <!-- 预算调整弹窗 -->
    <div v-if="adjustOpen" class="modal-backdrop" data-testid="adjust-modal" @click.self="closeAdjust">
      <form class="modal" @submit.prevent="submitAdjust">
        <h3>调整预算并新建凭证版本</h3>
        <p class="modal-hint">
          基于 {{ adjustTarget?.id }}（{{ adjustTarget?.versionLabel }}，当前预算 {{ adjustTarget?.budgetBytes }} B）
          为同一生产发布创建新版本；旧凭证与所有已采用快照保持冻结。
        </p>
        <label class="create-field"><span>新预算额度（字节）</span>
          <input v-model="adjustForm.budgetBytes" type="number" min="0" step="1" data-testid="adjust-budget-input" required />
        </label>
        <label class="create-field"><span>调整人（管理员）</span>
          <input v-model="adjustForm.by" data-testid="adjust-by-input" required />
        </label>
        <label class="create-field"><span>调整原因</span>
          <input v-model="adjustForm.reason" data-testid="adjust-reason-input" required />
        </label>
        <fieldset class="policy-fieldset">
          <legend>新批准对已发出的在途浏览器重跑的效力</legend>
          <label class="policy-option">
            <input type="radio" value="continue-old" v-model="adjustForm.policy" data-testid="adjust-policy-continue" />
            <span>不溯及在途：原复跑仍按曾获准的值继续</span>
          </label>
          <label class="policy-option">
            <input type="radio" value="stop-reapply" v-model="adjustForm.policy" data-testid="adjust-policy-stop" />
            <span>新批准覆盖旧批准：原复跑停下，按新预算重新申请</span>
          </label>
        </fieldset>
        <div v-if="adjustMessage" class="error-text" data-testid="adjust-message">{{ adjustMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="closeAdjust">取消</button>
          <button class="btn primary" type="submit" data-testid="adjust-submit" :disabled="adjusting">
            {{ adjusting ? '提交中…' : '提交预算调整（追加新版本）' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>台账保存在本机浏览器 localStorage（{{ storageKey }}），可在报告复核清单台查看重跑裁定与独立证据。</span>
      <span v-if="pageMessage" class="error-text">{{ pageMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import {
  actionAdjustBudget,
  actionCreateCredential,
  captureScript,
  getLedger,
  readAtlasTransfers,
  resetLedger,
  subscribeLedger,
  verifyCredentialNetwork,
  type NetworkVerifyResult,
  type ScriptCapture,
} from '@/data/ledger-store'
import {
  ATLAS_RELEASE_KEY,
  ATLAS_RELEASE_NAME,
  ATLAS_RELEASE_VERSION,
  ATLAS_SCRIPT_PATH,
  LEDGER_STORAGE_KEY,
  atlasSeedShards,
  budgetCompliance,
  verifyCredentialReceipt,
  type AtlasTransferObs,
  type BudgetCredential,
  type BudgetPolicy,
  type CacheStatus,
  type LedgerState,
  type ReceiptCheck,
  type RouteShard,
} from '@/domain/budget-ledger'

const storageKey = LEDGER_STORAGE_KEY
const ledger = ref<LedgerState>(getLedger())
const transfers = ref<AtlasTransferObs[]>(readAtlasTransfers())
const pageMessage = ref('')
let unsubscribe: (() => void) | null = null

interface VerifyEntry {
  receipts?: ReceiptCheck[]
  network?: NetworkVerifyResult
}
const verifyMap = ref<Record<string, VerifyEntry>>({})
const networkBusyId = ref<string | null>(null)

const stats = computed(() => {
  const creds = ledger.value.credentials
  return {
    total: creds.length,
    approved: creds.filter((item) => item.status === 'approved').length,
    versions: creds.filter((item) => Boolean(item.parentId)).length + new Set(creds.map((item) => item.chainId)).size,
    overBudget: creds.filter((item) => !budgetCompliance(item).within).length,
  }
})

interface ChainView {
  chainId: string
  releaseName: string
  releaseVersion: string
  credentials: BudgetCredential[]
  latest: BudgetCredential
}

const chains = computed<ChainView[]>(() => {
  const order: string[] = []
  const groups = new Map<string, BudgetCredential[]>()
  for (const cred of ledger.value.credentials) {
    if (!groups.has(cred.chainId)) {
      groups.set(cred.chainId, [])
      order.push(cred.chainId)
    }
    groups.get(cred.chainId)!.push(cred)
  }
  return order.map((chainId) => {
    const credentials = groups.get(chainId)!.sort((a, b) => a.seq - b.seq)
    const latest = credentials[credentials.length - 1]
    return {
      chainId,
      releaseName: latest.releaseName,
      releaseVersion: latest.releaseVersion,
      credentials,
      latest,
    }
  })
})

const latestTransfer = computed<AtlasTransferObs | undefined>(() => transfers.value[0])

function reload() {
  ledger.value = getLedger()
  transfers.value = readAtlasTransfers()
}

function cacheLabel(status: CacheStatus): string {
  switch (status) {
    case 'hit':
      return '缓存命中'
    case 'miss':
      return '缓存未命中'
    case 'revalidated':
      return '重新校验'
    default:
      return '条件未知'
  }
}

function compliance(cred: BudgetCredential) {
  return budgetCompliance(cred)
}

// ---- 凭证表单 ----
const formOpen = ref(false)
const formMode = ref<'capture' | 'manual'>('capture')
const submitting = ref(false)
const capturing = ref(false)
const captureError = ref(false)
const captureStatusText = ref('尚未采集')
const captured = ref<ScriptCapture | null>(null)
const formMessage = ref('')

const emptyForm = () => ({
  releaseKey: ATLAS_RELEASE_KEY,
  releaseName: ATLAS_RELEASE_NAME,
  releaseVersion: ATLAS_RELEASE_VERSION,
  scriptPath: ATLAS_SCRIPT_PATH,
  budgetBytes: '512',
  bytes: '',
  digest: '',
  createdBy: 'zhangsan',
  approvedBy: 'lisi',
  cacheStatus: 'miss' as CacheStatus,
  cachePolicy: 'no-cache',
  environment: 'Chromium 浏览器进入生产图册点击“查看沿线剖面”',
})
const form = ref(emptyForm())

const formShards = computed<RouteShard[]>(() => {
  if (captured.value?.shards?.length) return captured.value.shards
  if (form.value.releaseKey === ATLAS_RELEASE_KEY) return atlasSeedShards()
  return []
})

function openCapture() {
  form.value = emptyForm()
  captured.value = null
  formMessage.value = ''
  captureError.value = false
  captureStatusText.value = '准备采集…'
  formMode.value = 'capture'
  formOpen.value = true
  void runCapture()
}

function openManual() {
  form.value = emptyForm()
  captured.value = null
  formMessage.value = ''
  captureError.value = false
  captureStatusText.value = '可手工填写字节与摘要，或点击采集自动回填'
  formMode.value = 'manual'
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
}

async function runCapture() {
  capturing.value = true
  captureError.value = false
  captureStatusText.value = `正在请求 ${form.value.scriptPath} …`
  try {
    const result = await captureScript(form.value.scriptPath.trim())
    captured.value = result
    form.value.bytes = String(result.bytes)
    form.value.digest = result.digest
    if (result.cacheStatus !== 'unknown') form.value.cacheStatus = result.cacheStatus
    captureStatusText.value = `采集成功：实际 ${result.bytes} B，解析到 ${result.shards.length} 个分片，SHA-256 ${result.digest.slice(0, 16)}…`
  } catch (error) {
    captureError.value = true
    captureStatusText.value = `采集失败：${error instanceof Error ? error.message : String(error)}（可手工填写真实字节与摘要）`
  } finally {
    capturing.value = false
  }
}

function submitCredential() {
  formMessage.value = ''
  const budget = Number(form.value.budgetBytes)
  const bytes = Number(form.value.bytes)
  if (!form.value.scriptPath.trim()) {
    formMessage.value = '请填写脚本路径'
    return
  }
  if (!Number.isFinite(budget) || budget < 0) {
    formMessage.value = '预算额度必须为非负整数（字节）'
    return
  }
  if (!Number.isFinite(bytes) || bytes < 0 || !form.value.digest.trim()) {
    formMessage.value = '请先采集脚本，或手工填写真实字节与 SHA-256 摘要'
    return
  }
  if (!/^[a-fA-F0-9]{64}$/.test(form.value.digest.trim())) {
    formMessage.value = 'SHA-256 摘要应为 64 位十六进制'
    return
  }
  submitting.value = true
  try {
    actionCreateCredential({
      releaseKey: form.value.releaseKey.trim() || ATLAS_RELEASE_KEY,
      releaseName: form.value.releaseName.trim() || ATLAS_RELEASE_NAME,
      releaseVersion: form.value.releaseVersion.trim() || ATLAS_RELEASE_VERSION,
      scriptPath: form.value.scriptPath.trim(),
      bytes,
      digest: form.value.digest.trim(),
      budgetBytes: budget,
      conditions: {
        observedAt: new Date().toISOString(),
        sourceUrl: form.value.scriptPath.trim(),
        cacheStatus: form.value.cacheStatus,
        cachePolicy: form.value.cachePolicy.trim() || 'unknown',
        transferSize: captured.value?.transferSize,
        encodedBodySize: captured.value?.encodedBodySize,
        decodedBodySize: captured.value?.decodedBodySize ?? bytes,
        durationMs: captured.value?.durationMs,
        environment: form.value.environment.trim() || '浏览器实测',
        note: formMode.value === 'capture' ? '由工作台对真实脚本响应采集生成' : '手工登记凭证',
      },
      shards: formShards.value,
      createdBy: form.value.createdBy.trim() || '登记人',
      approvedBy: form.value.approvedBy.trim() || undefined,
    })
    formOpen.value = false
    reload()
    pageMessage.value = '脚本预算凭证已生成，回执可在卡片上复算'
  } catch (error) {
    formMessage.value = error instanceof Error ? error.message : '凭证生成失败'
  } finally {
    submitting.value = false
  }
}

// ---- 预算调整 ----
const adjustOpen = ref(false)
const adjusting = ref(false)
const adjustTarget = ref<BudgetCredential | null>(null)
const adjustMessage = ref('')
const adjustForm = ref({ budgetBytes: '512', by: '管理员·周衡', reason: '管理员调整同一生产发布的脚本预算', policy: 'continue-old' as BudgetPolicy })

function openAdjust(cred: BudgetCredential) {
  adjustTarget.value = cred
  adjustMessage.value = ''
  adjustForm.value = {
    budgetBytes: String(cred.budgetBytes),
    by: '管理员·周衡',
    reason: '管理员调整同一生产发布的脚本预算',
    policy: 'continue-old',
  }
  adjustOpen.value = true
}

function closeAdjust() {
  adjustOpen.value = false
  adjustTarget.value = null
}

function submitAdjust() {
  if (!adjustTarget.value) return
  const budget = Number(adjustForm.value.budgetBytes)
  if (!Number.isFinite(budget) || budget < 0) {
    adjustMessage.value = '新预算必须为非负整数（字节）'
    return
  }
  if (!adjustForm.value.by.trim() || !adjustForm.value.reason.trim()) {
    adjustMessage.value = '请填写调整人与调整原因'
    return
  }
  adjusting.value = true
  try {
    const result = actionAdjustBudget(adjustTarget.value.id, {
      budgetBytes: budget,
      by: adjustForm.value.by.trim(),
      reason: adjustForm.value.reason.trim(),
      policy: adjustForm.value.policy,
    })
    adjustOpen.value = false
    adjustTarget.value = null
    reload()
    pageMessage.value = `已追加新凭证 ${result.credential.id}（${result.credential.versionLabel}）；旧凭证确认值未改动，相关重跑裁定已重新对账`
  } catch (error) {
    adjustMessage.value = error instanceof Error ? error.message : '预算调整失败'
  } finally {
    adjusting.value = false
  }
}

// ---- 回执复算 ----
function verifyReceipt(cred: BudgetCredential) {
  const checks = verifyCredentialReceipt(cred)
  verifyMap.value = { ...verifyMap.value, [cred.id]: { ...verifyMap.value[cred.id], receipts: checks } }
}

async function verifyNetwork(cred: BudgetCredential) {
  networkBusyId.value = cred.id
  try {
    const network = await verifyCredentialNetwork(cred)
    verifyMap.value = { ...verifyMap.value, [cred.id]: { ...verifyMap.value[cred.id], network } }
  } finally {
    networkBusyId.value = null
  }
}

function resetAll() {
  if (!window.confirm('确认重置脚本预算凭证台账？将恢复为内置的复核现场示例数据。')) return
  resetLedger()
  verifyMap.value = {}
  reload()
  pageMessage.value = '凭证台账已重置为示例现场'
}

onMounted(() => {
  reload()
  unsubscribe = subscribeLedger(reload)
})

onUnmounted(() => {
  unsubscribe?.()
})
</script>

<style scoped>
.transfer-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  background: #eef3ef;
  border: 1px solid #b9cdc0;
  border-left: 4px solid #175849;
  border-radius: 10px;
  padding: 14px 16px;
  margin-bottom: 14px;
}
.transfer-banner h3 { margin: 0 0 6px; font-size: 14px; color: #163e32; }
.transfer-banner p { margin: 3px 0; font-size: 12.5px; color: #344e40; line-height: 1.6; }
.transfer-shards { color: #175849 !important; }
.rule-note {
  background: #fff8ec;
  border: 1px solid #ecd9b8;
  border-radius: 10px;
  padding: 12px 16px;
  font-size: 13px;
  line-height: 1.8;
  color: #5c4419;
  margin-bottom: 18px;
}
.rule-note a { color: #175849; font-weight: 700; }
.chain-block {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 14px;
  padding: 18px;
  margin-bottom: 22px;
}
.chain-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
  border-bottom: 1px solid #e2eae4;
  padding-bottom: 12px;
  margin-bottom: 14px;
}
.chain-head h3 { margin: 0 0 6px; font-size: 17px; color: #163e32; }
.chain-meta { margin: 0; font-size: 12.5px; color: #50665e; line-height: 1.7; }
.chain-meta code { font-family: 'IBM Plex Mono', monospace; color: #175849; }
.cred-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(460px, 1fr)); gap: 16px; }
.cred-card {
  border: 1px solid #d8e2db;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fcfdfc;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cred-card[data-status='approved'] { border-top: 3px solid #2f7d5b; }
.cred-card[data-status='issued'] { border-top: 3px solid #ab6e29; }
.cred-card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.cred-id-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cred-id { font-family: 'IBM Plex Mono', monospace; font-weight: 700; color: #163e32; font-size: 14px; }
.version-tag { background: #173c32; color: #d5e4db; border-radius: 4px; padding: 1px 8px; font-size: 12px; font-family: 'IBM Plex Mono', monospace; }
.parent-link { font-size: 12px; color: #50665e; }
.badge { display: inline-block; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
.badge-approved { background: #dce9cc; color: #163e32; }
.badge-issued { background: #f6e7d2; color: #8a5418; }
.cred-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; margin: 0; }
.cred-facts dt { font-size: 11.5px; color: #50665e; }
.cred-facts dd { margin: 1px 0 0; font-size: 12.5px; color: #1f2927; word-break: break-all; }
.mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.strong { font-weight: 700; }
.digest { font-size: 11px; line-height: 1.5; }
.ok-text { color: #1d6b46; font-weight: 700; }
.bad-text { color: #b42318; font-weight: 700; }
.cred-shards h4, .form-shards h4 { margin: 4px 0 6px; font-size: 13px; color: #344e40; }
.shard-table { width: 100%; border-collapse: collapse; background: #fff; }
.shard-table th, .shard-table td { border: 1px solid #d8e2db; padding: 5px 8px; font-size: 12.5px; text-align: left; }
.shard-table th { background: #eef3ef; color: #344e40; }
.empty-hint { color: #50665e; text-align: center; }
.receipt-box { border: 1px solid #cdd9d1; border-radius: 8px; background: #f4f7f4; padding: 10px 12px; }
.receipt-head { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; font-weight: 700; color: #163e32; }
.receipt-checksum { font-weight: 400; color: #50665e; font-size: 11px; }
.receipt-canonical {
  margin: 8px 0;
  padding: 8px 10px;
  background: #1e293b;
  color: #cfe8d8;
  border-radius: 6px;
  font-size: 10.5px;
  line-height: 1.55;
  overflow-x: auto;
  white-space: pre;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
}
.receipt-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.check-list { list-style: none; margin: 8px 0 0; padding: 0; font-size: 12px; line-height: 1.7; }
.check-ok { color: #1d6b46; }
.check-bad { color: #b42318; }
.network-result { margin: 6px 0 0; font-size: 12px; line-height: 1.6; }
.wide-modal { width: min(760px, 100%); }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.form-span-2 { grid-column: 1 / -1; }
.select-input { width: 100%; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; font: inherit; background: #fff; }
.capture-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 6px 0 10px; }
.capture-status { font-size: 12.5px; color: #50665e; line-height: 1.6; }
.form-shards { margin: 8px 0; }
.modal-actions { justify-content: flex-end; margin-top: 12px; }
.policy-fieldset { border: 1px solid #d8e2db; border-radius: 8px; padding: 10px 12px; margin: 8px 0; }
.policy-fieldset legend { font-size: 12.5px; color: #344e40; padding: 0 6px; font-weight: 700; }
.policy-option { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; padding: 6px 0; cursor: pointer; }
.over-budget { color: #b42318; }
@media (max-width: 720px) {
  .cred-grid { grid-template-columns: 1fr; }
  .cred-facts { grid-template-columns: 1fr; }
  .form-grid { grid-template-columns: 1fr; }
}
</style>
