<template>
  <section class="checklist-panel" data-testid="report-checklist-panel">
    <header class="panel-head">
      <div>
        <h3>报告复核清单 · 脚本预算凭证</h3>
        <p class="panel-sub">
          批准动作落到复核清单；复查人按「实际采用的凭证」读取当时真实条件与三段分片，
          采用值按快照冻结，后续预算调整不改写已确认报告。
        </p>
      </div>
      <RouterLink class="btn primary" data-testid="goto-review-desk" :to="reviewLink">
        打开完整复核台（重跑与证据）
      </RouterLink>
    </header>

    <div v-if="!ledger.checklist.length" class="empty-hint">
      暂无报告复核清单项，可在完整复核台为性能报告建立复核条目。
    </div>

    <article
      v-for="item in ledger.checklist"
      :key="item.id"
      class="check-item"
      :data-testid="`checklist-item-${item.id}`"
      :data-status="item.status"
    >
      <div class="check-main">
        <div class="check-title-line">
          <span class="check-id">{{ item.id }}</span>
          <strong>{{ item.title }}</strong>
          <span class="badge" :class="`badge-${item.status}`">{{ statusLabel(item.status) }}</span>
        </div>
        <div class="check-meta">
          <span>报告：{{ item.reportCode }} {{ reportTitle(item.reportCode) || item.reportTitle }}</span>
          <span v-if="item.reviewer">复查人：{{ item.reviewer }}</span>
          <span v-if="item.decidedAt">批准时刻：{{ item.decidedAt.replace('T', ' ').slice(0, 16) }}</span>
        </div>
        <p class="check-requirement">{{ item.requirement }}</p>

        <div v-if="item.snapshot" class="snapshot-box" :data-testid="`checklist-snapshot-${item.id}`">
          <div class="snapshot-head">
            <span>
              实际采用凭证：<code>{{ item.snapshot.credentialId }}（{{ item.snapshot.versionLabel }}）</code>
            </span>
            <button class="link" type="button" :data-testid="`checklist-toggle-snapshot-${item.id}`" @click="toggleSnapshot(item.id)">
              {{ expandedId === item.id ? '收起当时条件与分片' : '查看当时真实条件与分片' }}
            </button>
          </div>
          <div class="snapshot-facts">
            <span>真实字节：<b>{{ item.snapshot.bytes }} B</b></span>
            <span>获准预算：<b>{{ item.snapshot.budgetBytes }} B</b></span>
            <span>缓存条件：<b>{{ cacheLabel(item.snapshot.cacheStatus) }} / {{ item.snapshot.cachePolicy }}</b></span>
            <span>摘要：<code :title="item.snapshot.digest">{{ item.snapshot.digest.slice(0, 20) }}…</code></span>
          </div>
          <div v-if="expandedId === item.id" class="snapshot-detail">
            <p class="cond-line">采集条件：{{ item.snapshot.conditions.environment }}；{{ item.snapshot.conditions.note || '无附加说明' }}</p>
            <table class="shard-table">
              <thead>
                <tr><th>分片编号</th><th>路段</th><th>当时区间</th></tr>
              </thead>
              <tbody>
                <tr v-for="shard in item.snapshot.shards" :key="shard.shardNo">
                  <td>{{ shard.shardNo }}</td>
                  <td>{{ shard.name }}</td>
                  <td>{{ shard.rawRange }}</td>
                </tr>
              </tbody>
            </table>
            <p class="freeze-note">快照冻结于 {{ item.snapshot.frozenAt.replace('T', ' ').slice(0, 16) }}；预算链新版本不会修改本快照。</p>
          </div>
        </div>

        <div v-if="item.status === 'pending'" class="check-actions">
          <button
            class="btn primary"
            type="button"
            :data-testid="`checklist-approve-${item.id}`"
            @click="openApprove(item)"
          >
            批准并采用凭证
          </button>
        </div>
      </div>
    </article>

    <div v-if="ledger.reruns.length" class="rerun-strip">
      <h4>浏览器重跑原申请的并发预算裁定</h4>
      <div v-for="run in ledger.reruns" :key="run.id" class="rerun-line" :data-testid="`panel-run-${run.id}`">
        <span class="run-code">{{ run.applicationCode }} / {{ run.id }}</span>
        <span class="run-reviewer">复查员 {{ run.reviewer }}</span>
        <span class="badge" :class="`run-badge-${run.status}`">{{ rerunLabel(run.status) }}</span>
        <span v-if="run.verdict" class="verdict-text" :class="`verdict-${run.verdict.outcome}`">{{ run.verdict.title }}</span>
        <RouterLink class="link" :to="`/review?run=${run.id}`" :data-testid="`open-run-${run.id}`">
          重新打开原申请
        </RouterLink>
      </div>
    </div>

    <div v-if="showApproveModal" class="modal-backdrop" data-testid="checklist-approve-modal" @click.self="closeApprove">
      <form class="modal" @submit.prevent="submitApprove">
        <h3>批准复核项：{{ approveTarget?.id }}</h3>
        <p class="modal-hint">{{ approveTarget?.title }}</p>
        <label class="create-field">
          <span>复查人</span>
          <input v-model="reviewerName" data-testid="approve-reviewer-input" placeholder="输入复查人姓名" required />
        </label>
        <label class="create-field">
          <span>实际采用的脚本预算凭证（读取其当时条件与分片）</span>
          <select v-model="chosenCredentialId" data-testid="approve-credential-select" class="select-input" required>
            <option v-for="credential in credentialOptions" :key="credential.id" :value="credential.id">
              {{ credential.id }} {{ credential.versionLabel }}｜{{ credential.releaseName }}｜预算 {{ credential.budgetBytes }} B｜真实 {{ credential.bytes }} B
            </option>
          </select>
        </label>
        <p v-if="chosenCredential" class="modal-hint">
          将冻结采用：{{ chosenCredential.shards.length }} 个分片、缓存 {{ cacheLabel(chosenCredential.conditions.cacheStatus) }}、
          SHA-256 {{ chosenCredential.digest.slice(0, 16) }}…
        </p>
        <div v-if="actionMessage" class="error-text">{{ actionMessage }}</div>
        <div class="page-actions">
          <button class="btn" type="button" @click="closeApprove">取消</button>
          <button class="btn primary" type="submit" data-testid="approve-confirm" :disabled="submitting">
            {{ submitting ? '批准中…' : '确认批准并冻结快照' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { listRows } from '@/data/local-store'
import {
  actionApproveChecklist,
  getLedger,
  subscribeLedger,
} from '@/data/ledger-store'
import {
  RERUN_STATUS_LABELS,
  type ChecklistItem,
  type LedgerState,
  type BudgetCredential,
  type RerunStatus,
  type CacheStatus,
} from '@/domain/budget-ledger'

const route = useRoute()
const reviewLink = computed(() => ({ path: '/review', query: route.query.run ? { run: String(route.query.run) } : {} }))

const ledger = ref<LedgerState>(getLedger())
const expandedId = ref<string | null>(null)
const showApproveModal = ref(false)
const approveTarget = ref<ChecklistItem | null>(null)
const reviewerName = ref('lisi')
const chosenCredentialId = ref('')
const submitting = ref(false)
const actionMessage = ref('')
let unsubscribe: (() => void) | null = null

const reportTitleMap = new Map<string, string>()
for (const row of listRows('report')) {
  reportTitleMap.set(String(row['登记编号'] ?? ''), String(row['报告标题'] ?? ''))
}

const credentialOptions = computed<BudgetCredential[]>(() =>
  [...ledger.value.credentials].sort((a, b) => b.seq - a.seq || a.id.localeCompare(b.id)),
)
const chosenCredential = computed<BudgetCredential | undefined>(() =>
  ledger.value.credentials.find((item) => item.id === chosenCredentialId.value),
)

function reload() {
  ledger.value = getLedger()
}

function reportTitle(code: string): string {
  return reportTitleMap.get(code) ?? ''
}

function statusLabel(status: ChecklistItem['status']): string {
  return status === 'approved' ? '已批准' : status === 'rejected' ? '已驳回' : '待批准'
}

function rerunLabel(status: RerunStatus): string {
  return RERUN_STATUS_LABELS[status] ?? status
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
      return '未知'
  }
}

function toggleSnapshot(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

function openApprove(item: ChecklistItem) {
  approveTarget.value = item
  actionMessage.value = ''
  reviewerName.value = item.reviewer ?? 'lisi'
  const chainCreds = credentialOptions.value.filter((credential) => credential.releaseKey === 'beiling-atlas')
  chosenCredentialId.value = (chainCreds[0] ?? credentialOptions.value[0])?.id ?? ''
  showApproveModal.value = true
}

function closeApprove() {
  showApproveModal.value = false
  approveTarget.value = null
}

function submitApprove() {
  if (!approveTarget.value) return
  if (!reviewerName.value.trim()) {
    actionMessage.value = '请填写复查人姓名'
    return
  }
  if (!chosenCredentialId.value) {
    actionMessage.value = '请选择实际采用的凭证'
    return
  }
  submitting.value = true
  actionMessage.value = ''
  try {
    actionApproveChecklist(approveTarget.value.id, {
      reviewer: reviewerName.value.trim(),
      credentialId: chosenCredentialId.value,
    })
    showApproveModal.value = false
    approveTarget.value = null
    reload()
  } catch (error) {
    actionMessage.value = error instanceof Error ? error.message : '批准失败'
  } finally {
    submitting.value = false
  }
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
.checklist-panel {
  background: #fff;
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 12px;
  padding: 18px;
  margin: 16px 0;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.checklist-panel h3 {
  margin: 0 0 6px;
  font-size: 16px;
  color: #163e32;
}
.panel-sub {
  margin: 0;
  font-size: 12.5px;
  color: #50665e;
  max-width: 760px;
  line-height: 1.7;
}
.empty-hint {
  color: #50665e;
  font-size: 13px;
  padding: 12px 0;
}
.check-item {
  border: 1px solid #dce6df;
  border-radius: 10px;
  padding: 14px 16px;
  margin-bottom: 12px;
  background: #fafcf9;
}
.check-item[data-status='approved'] {
  border-left: 4px solid #2f7d5b;
}
.check-item[data-status='pending'] {
  border-left: 4px solid #ab6e29;
}
.check-title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 14px;
}
.check-id {
  font-family: 'IBM Plex Mono', monospace;
  font-size: 12px;
  color: #175849;
  background: #e6ede7;
  border-radius: 4px;
  padding: 2px 6px;
}
.check-meta {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: #50665e;
  margin: 6px 0;
}
.check-requirement {
  margin: 6px 0 10px;
  font-size: 13px;
  line-height: 1.7;
  color: #2c3d35;
}
.badge {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
  font-weight: 600;
}
.badge-approved {
  background: #dce9cc;
  color: #163e32;
}
.badge-pending {
  background: #f6e7d2;
  color: #8a5418;
}
.badge-rejected {
  background: #f6d9d6;
  color: #9b2c20;
}
.snapshot-box {
  border: 1px dashed #9eafa4;
  border-radius: 8px;
  background: #fff;
  padding: 10px 12px;
  margin: 8px 0;
}
.snapshot-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  font-size: 13px;
}
.snapshot-facts {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  margin-top: 8px;
  font-size: 12.5px;
  color: #344e40;
}
.snapshot-facts code,
.snapshot-head code {
  font-family: 'IBM Plex Mono', monospace;
  font-size: 12px;
  color: #175849;
}
.snapshot-detail {
  margin-top: 10px;
  border-top: 1px solid #e2eae4;
  padding-top: 8px;
}
.cond-line,
.freeze-note {
  font-size: 12px;
  color: #50665e;
  line-height: 1.6;
  margin: 4px 0;
}
.shard-table {
  width: 100%;
  border-collapse: collapse;
  margin: 6px 0;
  background: #fff;
}
.shard-table th,
.shard-table td {
  border: 1px solid #d8e2db;
  padding: 5px 8px;
  font-size: 12.5px;
  text-align: left;
}
.shard-table th {
  background: #eef3ef;
  color: #344e40;
}
.check-actions {
  margin-top: 10px;
}
.rerun-strip {
  border-top: 1px solid #d8e2db;
  padding-top: 12px;
  margin-top: 6px;
}
.rerun-strip h4 {
  margin: 0 0 8px;
  font-size: 14px;
  color: #163e32;
}
.rerun-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 0;
  border-bottom: 1px dashed #e2eae4;
  font-size: 12.5px;
}
.run-code {
  font-family: 'IBM Plex Mono', monospace;
  color: #175849;
  font-weight: 600;
}
.run-reviewer {
  color: #50665e;
}
.run-badge-needs-reapply {
  background: #f6d9d6;
  color: #9b2c20;
}
.run-badge-continued,
.run-badge-completed {
  background: #dce9cc;
  color: #163e32;
}
.run-badge-in-flight {
  background: #dde8f7;
  color: #1d4e89;
}
.run-badge-stopped {
  background: #e5e7eb;
  color: #374151;
}
.verdict-text {
  font-weight: 700;
}
.verdict-stop-reapply {
  color: #b42318;
}
.verdict-continue-old {
  color: #1d6b46;
}
.modal-hint {
  font-size: 12.5px;
  color: #50665e;
  line-height: 1.6;
}
.select-input {
  width: 100%;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
  background: #fff;
}
</style>
