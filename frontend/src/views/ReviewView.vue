<template>
  <section class="page review-page" data-testid="review-view" data-module="review">
    <header class="page-head">
      <div>
        <h2>报告复核清单</h2>
        <p class="page-desc">
          批准动作落在报告复核清单；复查人从实际采用的凭证读取当时真实条件与分片。
          同一复核存在两个预算条件时，重开原申请即可看到「按曾获准值继续」或「停下重新申请」的裁定；
          不同条件下的复测证据独立归档、可分别查回。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" type="button" data-testid="add-checklist-open" @click="openAddItem">新增复核项</button>
        <button class="btn primary" type="button" data-testid="add-evidence-open" @click="openAddEvidence">登记三段实测证据</button>
        <button class="btn" type="button" data-testid="reconcile-btn" @click="reconcile">重新对账全部重跑</button>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card"><span class="stat-label">复核清单项</span><strong class="stat-value">{{ ledger.checklist.length }}</strong></article>
      <article class="stat-card"><span class="stat-label">已批准采用凭证</span><strong class="stat-value">{{ approvedCount }}</strong></article>
      <article class="stat-card"><span class="stat-label">浏览器重跑原申请</span><strong class="stat-value">{{ ledger.reruns.length }}</strong></article>
      <article class="stat-card"><span class="stat-label">裁定停下重新申请</span><strong class="stat-value bad-text">{{ stopCount }}</strong></article>
      <article class="stat-card"><span class="stat-label">独立实测证据</span><strong class="stat-value">{{ ledger.evidence.length }}</strong></article>
    </div>

    <!-- 复核清单 -->
    <section class="review-section" data-testid="review-checklist-section">
      <h3 class="section-title">报告复核清单与批准动作</h3>
      <article
        v-for="item in ledger.checklist"
        :key="item.id"
        class="review-item"
        :data-testid="`review-item-${item.id}`"
        :data-status="item.status"
      >
        <div class="review-item-head">
          <span class="check-id">{{ item.id }}</span>
          <strong>{{ item.title }}</strong>
          <span class="badge" :class="`badge-${item.status}`">{{ statusLabel(item.status) }}</span>
          <span class="report-ref">{{ item.reportCode }}｜{{ item.reportTitle }}</span>
        </div>
        <p class="requirement">{{ item.requirement }}</p>

        <div v-if="item.snapshot" class="adopt-box">
          <div class="adopt-line">
            <span>已采用凭证 <code>{{ item.snapshot.credentialId }}（{{ item.snapshot.versionLabel }}）</code></span>
            <span>复查人 {{ item.reviewer }}</span>
            <button class="link" type="button" :data-testid="`review-toggle-snapshot-${item.id}`" @click="toggleSnapshot(item.id)">
              {{ expandedSnapshot === item.id ? '收起凭证快照' : '读取当时真实条件和分片' }}
            </button>
            <button
              v-if="item.status === 'approved'"
              class="btn small primary"
              type="button"
              :data-testid="`launch-run-${item.id}`"
              @click="openLaunch(item)"
            >
              凭旧批准发起浏览器重跑
            </button>
          </div>
          <div class="snapshot-facts">
            <span>真实字节 <b>{{ item.snapshot.bytes }} B</b></span>
            <span>获准预算 <b>{{ item.snapshot.budgetBytes }} B</b></span>
            <span>缓存 <b>{{ cacheLabel(item.snapshot.cacheStatus) }} / {{ item.snapshot.cachePolicy }}</b></span>
            <span>SHA-256 <code :title="item.snapshot.digest">{{ item.snapshot.digest.slice(0, 18) }}…</code></span>
            <span>分片 <b>{{ item.snapshot.shards.length }} 段</b></span>
          </div>
          <div v-if="expandedSnapshot === item.id" class="snapshot-detail">
            <p class="cond-line">真实条件：{{ item.snapshot.conditions.environment }}。{{ item.snapshot.conditions.note || '' }}（观测时刻 {{ item.snapshot.conditions.observedAt }}）</p>
            <table class="shard-table">
              <thead><tr><th>分片编号</th><th>路段</th><th>当时区间</th></tr></thead>
              <tbody>
                <tr v-for="shard in item.snapshot.shards" :key="shard.shardNo">
                  <td class="mono">{{ shard.shardNo }}</td><td>{{ shard.name }}</td><td>{{ shard.rawRange }}</td>
                </tr>
              </tbody>
            </table>
            <p class="freeze-note">该快照在批准时按值冻结（回执校验和 {{ item.snapshot.receiptChecksum.slice(0, 16) }}…）；新预算版本不会改写它。</p>
          </div>
        </div>

        <div v-if="item.status === 'pending'" class="item-actions">
          <button class="btn primary" type="button" :data-testid="`review-approve-${item.id}`" @click="openApprove(item)">
            批准并采用凭证
          </button>
        </div>
      </article>
    </section>

    <!-- 重跑原申请与并发裁定 -->
    <section class="review-section" data-testid="rerun-section">
      <h3 class="section-title">浏览器重跑原申请 · 并发预算对账</h3>

      <div v-if="selectedRun" class="run-detail" :data-testid="`run-detail-${selectedRun.id}`">
        <div class="run-detail-head">
          <div>
            <span class="check-id">{{ selectedRun.applicationCode }}</span>
            <strong>{{ selectedRun.id }} 原申请</strong>
            <span class="badge" :class="`run-badge-${selectedRun.status}`">{{ rerunLabel(selectedRun.status) }}</span>
          </div>
          <button class="link" type="button" data-testid="close-run-detail" @click="closeRunDetail">关闭</button>
        </div>

        <div class="run-facts">
          <span>所属报告：{{ selectedRun.reportCode }}</span>
          <span>复查员：{{ selectedRun.reviewer }}</span>
          <span>发起时刻：{{ selectedRun.launchedAt.replace('T', ' ').slice(0, 16) }}</span>
          <span>旧批准凭证：<code>{{ selectedRun.credentialId }}</code></span>
          <span>曾获准预算：<b>{{ selectedRun.approvedBudgetBytes }} B</b>（真实 {{ selectedRun.approvedBytes }} B）</span>
          <span>脚本摘要：<code :title="selectedRun.approvedDigest">{{ selectedRun.approvedDigest.slice(0, 18) }}…</code></span>
        </div>

        <div
          v-if="selectedRun.verdict"
          class="verdict-banner"
          :class="selectedRun.verdict.outcome === 'stop-reapply' ? 'verdict-stop' : 'verdict-continue'"
          :data-testid="`verdict-banner-${selectedRun.id}`"
          :data-outcome="selectedRun.verdict.outcome"
        >
          <h4 data-testid="verdict-title">{{ selectedRun.verdict.title }}</h4>
          <p>{{ selectedRun.verdict.reason }}</p>
          <div class="budget-compare">
            <span class="budget-pill old">旧条件 {{ selectedRun.verdict.oldCredentialId }}：{{ selectedRun.verdict.oldBudgetBytes }} B（已确认值冻结）</span>
            <span v-if="selectedRun.verdict.newerCredentialId" class="budget-arrow">→</span>
            <span v-if="selectedRun.verdict.newerCredentialId" class="budget-pill new">
              新条件 {{ selectedRun.verdict.newerCredentialId }}（{{ selectedRun.verdict.newerVersionLabel }}）：{{ selectedRun.verdict.newBudgetBytes }} B
            </span>
          </div>
        </div>

        <div class="run-actions">
          <button
            v-if="selectedRun.verdict?.outcome === 'stop-reapply' && selectedRun.status === 'needs-reapply'"
            class="btn primary"
            type="button"
            :data-testid="`reapply-run-${selectedRun.id}`"
            @click="reapply(selectedRun)"
          >
            按新预算批准停下并重新申请
          </button>
          <button
            v-if="selectedRun.status === 'in-flight' || selectedRun.status === 'continued' || selectedRun.status === 'needs-reapply'"
            class="btn"
            type="button"
            :data-testid="`complete-run-${selectedRun.id}`"
            @click="complete(selectedRun)"
          >
            标记本次重跑完成
          </button>
          <RouterLink class="btn" :to="`/review?run=${selectedRun.id}#evidence`" data-testid="goto-evidence">查看该重跑证据</RouterLink>
        </div>
        <p v-if="actionMessage" class="error-text" data-testid="review-action-message">{{ actionMessage }}</p>
      </div>

      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr><th>原申请编号</th><th>重跑编号</th><th>复查员</th><th>采用旧凭证</th><th>旧获准预算</th><th>状态 / 裁定</th><th>证据</th><th>操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="run in ledger.reruns" :key="run.id" :data-testid="`run-row-${run.id}`">
              <td class="mono">{{ run.applicationCode }}</td>
              <td class="mono">{{ run.id }}</td>
              <td>{{ run.reviewer }}</td>
              <td><code>{{ run.credentialId }}</code></td>
              <td class="mono">{{ run.approvedBudgetBytes }} B</td>
              <td>
                <span class="badge" :class="`run-badge-${run.status}`">{{ rerunLabel(run.status) }}</span>
                <div v-if="run.verdict" class="cell-verdict" :class="`verdict-${run.verdict.outcome}`">{{ run.verdict.title.replace('裁定：', '') }}</div>
              </td>
              <td>{{ run.evidenceIds.length }} 条</td>
              <td class="row-actions">
                <button class="link" type="button" :data-testid="`reopen-run-${run.id}`" @click="openRun(run.id)">重新打开原申请</button>
              </td>
            </tr>
            <tr v-if="!ledger.reruns.length"><td colspan="8" class="empty-state">暂无浏览器重跑申请</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 独立证据 -->
    <section class="review-section" id="evidence" data-testid="evidence-section">
      <h3 class="section-title">不同条件下重新测得的证据（独立查回，不回写原确认）</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr><th>证据编号</th><th>条件标签</th><th>关联凭证</th><th>缓存</th><th>实测时刻</th><th>真实字节 / 摘要</th><th>三段分片</th><th>关联重跑</th><th>来源</th></tr>
          </thead>
          <tbody>
            <tr v-for="ev in ledger.evidence" :key="ev.id" :data-testid="`evidence-row-${ev.id}`">
              <td class="mono">{{ ev.id }}</td>
              <td>{{ ev.conditionLabel }}<div v-if="ev.note" class="cell-note">{{ ev.note }}</div></td>
              <td><code>{{ ev.credentialId }}</code></td>
              <td>{{ cacheLabel(ev.cacheStatus) }}</td>
              <td class="mono">{{ ev.measuredAt.replace('T', ' ').slice(0, 16) }}</td>
              <td>
                <template v-if="ev.bytes !== undefined">{{ ev.bytes }} B<div class="cell-note mono">{{ ev.digest?.slice(0, 16) }}…</div></template>
                <span v-else>-</span>
              </td>
              <td>
                <span v-for="shard in ev.shards" :key="shard.shardNo" class="shard-chip">{{ shard.name }} {{ shard.rawRange }}</span>
              </td>
              <td class="mono">{{ ev.runId || '—' }}</td>
              <td>{{ sourceLabel(ev.source) }}</td>
            </tr>
            <tr v-if="!ledger.evidence.length"><td colspan="9" class="empty-state">暂无实测证据，可登记三段图册复测</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 批准弹窗 -->
    <div v-if="approveOpen" class="modal-backdrop" data-testid="review-approve-modal" @click.self="approveOpen = false">
      <form class="modal" @submit.prevent="submitApprove">
        <h3>批准复核项 {{ approveTarget?.id }}</h3>
        <p class="modal-hint">{{ approveTarget?.title }}</p>
        <label class="create-field"><span>复查人</span>
          <input v-model="approveForm.reviewer" data-testid="review-approve-reviewer" required />
        </label>
        <label class="create-field"><span>实际采用的凭证</span>
          <select v-model="approveForm.credentialId" class="select-input" data-testid="review-approve-credential" required>
            <option v-for="cred in credentialOptions" :key="cred.id" :value="cred.id">
              {{ cred.id }} {{ cred.versionLabel }}｜预算 {{ cred.budgetBytes }} B｜真实 {{ cred.bytes }} B｜{{ cred.conditions.cacheStatus }}
            </option>
          </select>
        </label>
        <p class="modal-hint">批准后将按值冻结该凭证的真实字节、摘要、预算、条件与分片到清单快照。</p>
        <div v-if="modalMessage" class="error-text">{{ modalMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="approveOpen = false">取消</button>
          <button class="btn primary" type="submit" data-testid="review-approve-confirm">确认批准</button>
        </div>
      </form>
    </div>

    <!-- 发起重跑弹窗 -->
    <div v-if="launchOpen" class="modal-backdrop" data-testid="launch-modal" @click.self="launchOpen = false">
      <form class="modal" @submit.prevent="submitLaunch">
        <h3>凭旧批准发起浏览器重跑</h3>
        <p class="modal-hint">
          复核项 {{ launchTarget?.id }} 已采用 {{ launchTarget?.snapshot?.credentialId }}
          （曾获准预算 {{ launchTarget?.snapshot?.budgetBytes }} B）。重跑将固定读取该批准值。
        </p>
        <label class="create-field"><span>复查员姓名</span>
          <input v-model="launchForm.reviewer" data-testid="launch-reviewer-input" required />
        </label>
        <label class="create-field"><span>重跑说明</span>
          <input v-model="launchForm.note" data-testid="launch-note-input" placeholder="如：新的浏览器重跑，沿北岭三段路线采集" />
        </label>
        <div v-if="modalMessage" class="error-text">{{ modalMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="launchOpen = false">取消</button>
          <button class="btn primary" type="submit" data-testid="launch-submit">发出重跑申请</button>
        </div>
      </form>
    </div>

    <!-- 新增复核项弹窗 -->
    <div v-if="addItemOpen" class="modal-backdrop" data-testid="add-item-modal" @click.self="addItemOpen = false">
      <form class="modal" @submit.prevent="submitAddItem">
        <h3>新增报告复核项</h3>
        <label class="create-field"><span>关联性能报告</span>
          <select v-model="addItemForm.reportCode" class="select-input" data-testid="add-item-report" required>
            <option v-for="report in reportOptions" :key="String(report['登记编号'])" :value="String(report['登记编号'])">
              {{ report['登记编号'] }}｜{{ report['报告标题'] }}（{{ report.status }}）
            </option>
          </select>
        </label>
        <label class="create-field"><span>复核项标题</span>
          <input v-model="addItemForm.title" data-testid="add-item-title" required />
        </label>
        <label class="create-field"><span>复核要求</span>
          <textarea v-model="addItemForm.requirement" class="select-input textarea" rows="3" data-testid="add-item-requirement" required></textarea>
        </label>
        <div v-if="modalMessage" class="error-text">{{ modalMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="addItemOpen = false">取消</button>
          <button class="btn primary" type="submit" data-testid="add-item-submit">建立复核项</button>
        </div>
      </form>
    </div>

    <!-- 登记证据弹窗 -->
    <div v-if="evidenceOpen" class="modal-backdrop" data-testid="evidence-modal" @click.self="evidenceOpen = false">
      <form class="modal wide-modal" @submit.prevent="submitEvidence">
        <h3>登记不同条件下的三段实测证据</h3>
        <p class="modal-hint">证据只追加、独立查回；选择其测量时对应的预算凭证条件，不会改动任何已确认报告。</p>
        <div class="form-grid">
          <label class="create-field"><span>对应预算凭证（测量条件）</span>
            <select v-model="evidenceForm.credentialId" class="select-input" data-testid="evidence-credential" @change="onEvidenceCredentialChange">
              <option v-for="cred in credentialOptions" :key="cred.id" :value="cred.id">{{ cred.id }} {{ cred.versionLabel }}｜预算 {{ cred.budgetBytes }} B</option>
            </select>
          </label>
          <label class="create-field"><span>关联重跑申请（可选）</span>
            <select v-model="evidenceForm.runId" class="select-input" data-testid="evidence-run">
              <option value="">不关联</option>
              <option v-for="run in ledger.reruns" :key="run.id" :value="run.id">{{ run.applicationCode }} {{ run.id }}（{{ run.reviewer }}）</option>
            </select>
          </label>
          <label class="create-field"><span>条件标签</span>
            <input v-model="evidenceForm.conditionLabel" data-testid="evidence-condition" placeholder="如：热缓存二次复测" required />
          </label>
          <label class="create-field"><span>缓存条件</span>
            <select v-model="evidenceForm.cacheStatus" class="select-input" data-testid="evidence-cache">
              <option value="miss">缓存未命中</option>
              <option value="hit">缓存命中</option>
              <option value="revalidated">重新校验</option>
              <option value="unknown">未知</option>
            </select>
          </label>
          <label class="create-field"><span>实测时刻</span>
            <input v-model="evidenceForm.measuredAt" type="datetime-local" class="select-input" data-testid="evidence-time" />
          </label>
          <label class="create-field"><span>脚本路径</span>
            <input v-model="evidenceForm.scriptPath" data-testid="evidence-script-path" />
          </label>
          <label class="create-field"><span>真实字节（可选）</span>
            <input v-model="evidenceForm.bytes" type="number" min="0" data-testid="evidence-bytes" />
          </label>
          <label class="create-field"><span>SHA-256（可选）</span>
            <input v-model="evidenceForm.digest" data-testid="evidence-digest" />
          </label>
        </div>
        <div class="capture-row">
          <button class="btn" type="button" data-testid="evidence-parse-shards" :disabled="evidenceCapturing" @click="parseEvidenceShards">
            {{ evidenceCapturing ? '解析中…' : '从真实脚本解析三段分片' }}
          </button>
          <span class="capture-status" :class="evidenceCaptureError ? 'check-bad' : evidenceShards.length ? 'check-ok' : ''">
            {{ evidenceCaptureStatus }}
          </span>
        </div>
        <div v-if="evidenceShards.length" class="form-shards">
          <h4>三段分片（将随证据独立归档）</h4>
          <table class="shard-table">
            <thead><tr><th>编号</th><th>路段</th><th>区间</th></tr></thead>
            <tbody><tr v-for="shard in evidenceShards" :key="shard.shardNo"><td class="mono">{{ shard.shardNo }}</td><td>{{ shard.name }}</td><td>{{ shard.rawRange }}</td></tr></tbody>
          </table>
        </div>
        <label class="create-field"><span>备注</span>
          <input v-model="evidenceForm.note" data-testid="evidence-note" placeholder="该条件下的实测说明" />
        </label>
        <div v-if="modalMessage" class="error-text">{{ modalMessage }}</div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="evidenceOpen = false">取消</button>
          <button class="btn primary" type="submit" data-testid="evidence-submit">归档实测证据</button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { listRows } from '@/data/local-store'
import {
  actionAddChecklistItem,
  actionAddEvidence,
  actionApproveChecklist,
  actionCompleteRerun,
  actionLaunchRerun,
  actionReapplyRerun,
  getLedger,
  subscribeLedger,
  captureScript,
} from '@/data/ledger-store'
import {
  RERUN_STATUS_LABELS,
  atlasSeedShards,
  type CacheStatus,
  type ChecklistItem,
  type LedgerState,
  type MeasureEvidence,
  type RouteShard,
  type RerunStatus,
  type EvidenceSource,
} from '@/domain/budget-ledger'
import type { EntryRow } from '@/data/types'

const route = useRoute()
const router = useRouter()

const ledger = ref<LedgerState>(getLedger())
const actionMessage = ref('')
const modalMessage = ref('')
const expandedSnapshot = ref<string | null>(null)
let unsubscribe: (() => void) | null = null

const reportOptions: EntryRow[] = listRows('report')

const approvedCount = computed(() => ledger.value.checklist.filter((item) => item.status === 'approved').length)
const stopCount = computed(() => ledger.value.reruns.filter((run) => run.status === 'needs-reapply').length)
const credentialOptions = computed(() => [...ledger.value.credentials].sort((a, b) => b.seq - a.seq))

const selectedRunId = ref<string>(typeof route.query.run === 'string' ? route.query.run : '')
const selectedRun = computed(() => ledger.value.reruns.find((run) => run.id === selectedRunId.value))

function reload() {
  ledger.value = getLedger()
}

function statusLabel(status: ChecklistItem['status']): string {
  return status === 'approved' ? '已批准' : status === 'rejected' ? '已驳回' : '待批准'
}
function rerunLabel(status: RerunStatus): string {
  return RERUN_STATUS_LABELS[status] ?? status
}
function cacheLabel(status: CacheStatus): string {
  switch (status) {
    case 'hit': return '缓存命中'
    case 'miss': return '缓存未命中'
    case 'revalidated': return '重新校验'
    default: return '未知'
  }
}
function sourceLabel(source: EvidenceSource): string {
  return source === 'atlas-click' ? '图册点击传输' : source === 'workbench-capture' ? '工作台采集' : '手工登记'
}

function toggleSnapshot(id: string) {
  expandedSnapshot.value = expandedSnapshot.value === id ? null : id
}

function openRun(id: string) {
  selectedRunId.value = id
  void router.replace({ query: { run: id } })
}
function closeRunDetail() {
  selectedRunId.value = ''
  void router.replace({ query: {} })
}

function reconcile() {
  reload()
  actionMessage.value = '已按最新预算链重新对账全部重跑申请'
}

function reapply(run: NonNullable<typeof selectedRun.value>) {
  try {
    const result = actionReapplyRerun(run.id, run.reviewer)
    reload()
    selectedRunId.value = result.newRun.id
    void router.replace({ query: { run: result.newRun.id } })
    actionMessage.value = `原申请 ${run.applicationCode} 已停止；已按新预算凭证 ${result.newRun.credentialId} 建立重新申请 ${result.newRun.applicationCode}`
  } catch (error) {
    actionMessage.value = error instanceof Error ? error.message : '重新申请失败'
  }
}

function complete(run: NonNullable<typeof selectedRun.value>) {
  actionCompleteRerun(run.id)
  reload()
  actionMessage.value = `重跑 ${run.applicationCode} 已标记完成`
}

// ---- 批准弹窗 ----
const approveOpen = ref(false)
const approveTarget = ref<ChecklistItem | null>(null)
const approveForm = ref({ reviewer: 'lisi', credentialId: '' })

function openApprove(item: ChecklistItem) {
  approveTarget.value = item
  modalMessage.value = ''
  approveForm.value = { reviewer: item.reviewer ?? 'lisi', credentialId: credentialOptions.value[0]?.id ?? '' }
  approveOpen.value = true
}
function submitApprove() {
  if (!approveTarget.value) return
  if (!approveForm.value.reviewer.trim() || !approveForm.value.credentialId) {
    modalMessage.value = '请填写复查人并选择实际采用的凭证'
    return
  }
  try {
    actionApproveChecklist(approveTarget.value.id, {
      reviewer: approveForm.value.reviewer.trim(),
      credentialId: approveForm.value.credentialId,
    })
    approveOpen.value = false
    reload()
    actionMessage.value = `复核项 ${approveTarget.value.id} 已批准，采用凭证快照已冻结`
  } catch (error) {
    modalMessage.value = error instanceof Error ? error.message : '批准失败'
  }
}

// ---- 发起重跑弹窗 ----
const launchOpen = ref(false)
const launchTarget = ref<ChecklistItem | null>(null)
const launchForm = ref({ reviewer: 'lisi', note: '' })

function openLaunch(item: ChecklistItem) {
  launchTarget.value = item
  modalMessage.value = ''
  launchForm.value = { reviewer: item.reviewer ?? 'lisi', note: '凭已批准凭证发起新的浏览器重跑' }
  launchOpen.value = true
}
function submitLaunch() {
  if (!launchTarget.value) return
  try {
    const run = actionLaunchRerun({
      checklistItemId: launchTarget.value.id,
      reviewer: launchForm.value.reviewer.trim(),
      note: launchForm.value.note.trim(),
    })
    launchOpen.value = false
    reload()
    openRun(run.id)
    actionMessage.value = `已凭旧批准发出浏览器重跑 ${run.applicationCode}（采用 ${run.credentialId}，预算 ${run.approvedBudgetBytes} B 冻结）`
  } catch (error) {
    modalMessage.value = error instanceof Error ? error.message : '发起重跑失败'
  }
}

// ---- 新增复核项 ----
const addItemOpen = ref(false)
const addItemForm = ref({ reportCode: 'REPO-0005', title: '', requirement: '' })

function openAddItem() {
  modalMessage.value = ''
  addItemForm.value = { reportCode: reportOptions[0]?.['登记编号'] ? String(reportOptions[0]['登记编号']) : 'REPO-0005', title: '', requirement: '' }
  addItemOpen.value = true
}
function submitAddItem() {
  const report = reportOptions.find((row) => String(row['登记编号']) === addItemForm.value.reportCode)
  if (!addItemForm.value.title.trim() || !addItemForm.value.requirement.trim()) {
    modalMessage.value = '请填写复核项标题与要求'
    return
  }
  actionAddChecklistItem({
    reportCode: addItemForm.value.reportCode,
    reportTitle: report ? String(report['报告标题']) : addItemForm.value.reportCode,
    title: addItemForm.value.title.trim(),
    requirement: addItemForm.value.requirement.trim(),
  })
  addItemOpen.value = false
  reload()
  actionMessage.value = '复核项已建立，可执行批准动作'
}

// ---- 证据登记 ----
const evidenceOpen = ref(false)
const evidenceCapturing = ref(false)
const evidenceCaptureError = ref(false)
const evidenceCaptureStatus = ref('默认使用所选凭证冻结的三段分片；可从真实脚本重新解析')
const evidenceShards = ref<RouteShard[]>([])
const evidenceForm = ref({
  credentialId: '',
  runId: '',
  conditionLabel: '三段路线复测',
  cacheStatus: 'miss' as CacheStatus,
  measuredAt: '',
  scriptPath: '/profile.js',
  bytes: '',
  digest: '',
  note: '',
})

function nowLocalInput(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function openAddEvidence() {
  modalMessage.value = ''
  evidenceCaptureError.value = false
  evidenceCaptureStatus.value = '默认使用所选凭证冻结的三段分片；可从真实脚本重新解析'
  const cred = credentialOptions.value[0]
  evidenceForm.value = {
    credentialId: cred?.id ?? 'BVC-0001',
    runId: selectedRunId.value,
    conditionLabel: '不同条件三段实测',
    cacheStatus: 'miss',
    measuredAt: nowLocalInput(),
    scriptPath: cred?.scriptPath ?? '/profile.js',
    bytes: '',
    digest: '',
    note: '',
  }
  evidenceShards.value = cred?.shards ? cred.shards.map((shard) => ({ ...shard })) : atlasSeedShards()
  evidenceOpen.value = true
}

function onEvidenceCredentialChange() {
  const cred = ledger.value.credentials.find((item) => item.id === evidenceForm.value.credentialId)
  if (cred) {
    evidenceForm.value.scriptPath = cred.scriptPath
    evidenceShards.value = cred.shards.map((shard) => ({ ...shard }))
  }
}

async function parseEvidenceShards() {
  evidenceCapturing.value = true
  evidenceCaptureError.value = false
  evidenceCaptureStatus.value = `正在采集 ${evidenceForm.value.scriptPath} …`
  try {
    const capture = await captureScript(evidenceForm.value.scriptPath.trim())
    if (capture.shards.length) evidenceShards.value = capture.shards
    evidenceForm.value.bytes = String(capture.bytes)
    evidenceForm.value.digest = capture.digest
    evidenceCaptureStatus.value = `解析成功：${capture.bytes} B，${capture.shards.length} 段分片，摘要已回填`
  } catch (error) {
    evidenceCaptureError.value = true
    evidenceCaptureStatus.value = `解析失败：${error instanceof Error ? error.message : String(error)}（沿用凭证分片）`
  } finally {
    evidenceCapturing.value = false
  }
}

function submitEvidence() {
  if (!evidenceForm.value.credentialId) {
    modalMessage.value = '请选择测量对应的预算凭证'
    return
  }
  if (!evidenceForm.value.conditionLabel.trim()) {
    modalMessage.value = '请填写条件标签'
    return
  }
  let measuredAt = new Date().toISOString()
  if (evidenceForm.value.measuredAt) {
    const parsed = new Date(evidenceForm.value.measuredAt)
    if (!Number.isNaN(parsed.getTime())) measuredAt = parsed.toISOString()
  }
  const evidence: MeasureEvidence = actionAddEvidence({
    credentialId: evidenceForm.value.credentialId,
    runId: evidenceForm.value.runId || undefined,
    conditionLabel: evidenceForm.value.conditionLabel.trim(),
    cacheStatus: evidenceForm.value.cacheStatus,
    measuredAt,
    source: 'manual',
    scriptPath: evidenceForm.value.scriptPath.trim(),
    bytes: evidenceForm.value.bytes ? Number(evidenceForm.value.bytes) : undefined,
    digest: evidenceForm.value.digest.trim() || undefined,
    shards: evidenceShards.value.length ? evidenceShards.value : atlasSeedShards(),
    note: evidenceForm.value.note.trim() || undefined,
  })
  evidenceOpen.value = false
  reload()
  actionMessage.value = `证据 ${evidence.id} 已独立归档，可在证据表中查回；原报告确认值未改动`
}

onMounted(() => {
  reload()
  unsubscribe = subscribeLedger(reload)
})
onUnmounted(() => unsubscribe?.())
</script>

<style scoped>
.review-section {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 14px;
  padding: 18px;
  margin-bottom: 22px;
}
.section-title { margin: 0 0 14px; font-size: 17px; color: #163e32; }
.review-item {
  border: 1px solid #d8e2db;
  border-radius: 10px;
  padding: 14px 16px;
  margin-bottom: 12px;
  background: #fcfdfc;
}
.review-item[data-status='approved'] { border-left: 4px solid #2f7d5b; }
.review-item[data-status='pending'] { border-left: 4px solid #ab6e29; }
.review-item-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 14px; }
.check-id { font-family: 'IBM Plex Mono', monospace; font-size: 12px; color: #175849; background: #e6ede7; border-radius: 4px; padding: 2px 6px; }
.report-ref { font-size: 12px; color: #50665e; }
.requirement { margin: 8px 0; font-size: 13px; line-height: 1.7; color: #2c3d35; }
.badge { display: inline-block; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
.badge-approved { background: #dce9cc; color: #163e32; }
.badge-pending { background: #f6e7d2; color: #8a5418; }
.badge-rejected { background: #f6d9d6; color: #9b2c20; }
.adopt-box { border: 1px dashed #9eafa4; border-radius: 8px; background: #fff; padding: 10px 12px; margin-top: 8px; }
.adopt-line { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; font-size: 13px; }
.snapshot-facts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 8px; font-size: 12.5px; color: #344e40; }
.snapshot-detail { margin-top: 10px; border-top: 1px solid #e2eae4; padding-top: 8px; }
.cond-line, .freeze-note { font-size: 12px; color: #50665e; line-height: 1.6; margin: 4px 0; }
.shard-table { width: 100%; border-collapse: collapse; margin: 6px 0; background: #fff; }
.shard-table th, .shard-table td { border: 1px solid #d8e2db; padding: 5px 8px; font-size: 12.5px; text-align: left; }
.shard-table th { background: #eef3ef; color: #344e40; }
.item-actions { margin-top: 10px; }
.btn.small { min-height: 32px; padding: 4px 10px; font-size: 12.5px; }
.run-detail { border: 2px solid #b9cdc0; border-radius: 12px; padding: 16px; margin-bottom: 16px; background: #f7faf7; }
.run-detail-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
.run-detail-head > div { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 15px; }
.run-facts { display: flex; gap: 14px 22px; flex-wrap: wrap; font-size: 12.5px; color: #344e40; margin-bottom: 12px; }
.run-facts code { font-family: 'IBM Plex Mono', monospace; color: #175849; }
.verdict-banner { border-radius: 10px; padding: 14px 16px; margin: 10px 0; border: 1px solid; }
.verdict-banner h4 { margin: 0 0 6px; font-size: 16px; }
.verdict-banner p { margin: 0 0 10px; font-size: 13px; line-height: 1.75; }
.verdict-stop { background: #fdeeee; border-color: #e6b4ae; color: #7a1d14; }
.verdict-continue { background: #edf6ef; border-color: #b7d6c2; color: #14532d; }
.budget-compare { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.budget-pill { border-radius: 999px; padding: 5px 12px; font-size: 12.5px; font-weight: 600; }
.budget-pill.old { background: #e6ede7; color: #163e32; }
.budget-pill.new { background: #fff; border: 1px solid currentColor; }
.budget-arrow { font-weight: 700; }
.run-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.run-badge-needs-reapply { background: #f6d9d6; color: #9b2c20; }
.run-badge-continued, .run-badge-completed { background: #dce9cc; color: #163e32; }
.run-badge-in-flight { background: #dde8f7; color: #1d4e89; }
.run-badge-stopped { background: #e5e7eb; color: #374151; }
.cell-verdict { font-size: 11.5px; margin-top: 4px; font-weight: 700; }
.verdict-stop-reapply { color: #b42318; }
.verdict-continue-old { color: #1d6b46; }
.cell-note { font-size: 11px; color: #50665e; margin-top: 2px; max-width: 260px; }
.shard-chip { display: inline-block; background: #eef3ef; border: 1px solid #d8e2db; border-radius: 999px; padding: 1px 8px; font-size: 11.5px; margin: 1px 2px; white-space: nowrap; }
.mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.bad-text { color: #b42318; }
.select-input { width: 100%; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; font: inherit; background: #fff; }
.textarea { resize: vertical; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.capture-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 6px 0 10px; }
.capture-status { font-size: 12.5px; color: #50665e; }
.check-ok { color: #1d6b46; }
.check-bad { color: #b42318; }
.form-shards { margin: 8px 0; }
.modal-actions { justify-content: flex-end; margin-top: 12px; }
.modal-hint { font-size: 12.5px; color: #50665e; line-height: 1.6; }
@media (max-width: 720px) { .form-grid { grid-template-columns: 1fr; } }
</style>
