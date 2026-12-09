const ATLAS_TRANSFER_KEY = 'perf-profile-desk:atlas-transfer:v1'

function shardsFromDom() {
  const rows = document.querySelectorAll('#profile li')
  const shards = []
  rows.forEach((row, index) => {
    const text = (row.textContent || '').trim()
    const match = text.match(/^(.+?)[:：]\s*(\d+)\s*至\s*(\d+)\s*米\s*$/)
    if (match) {
      shards.push({
        shardNo: `SHARD-${String(index + 1).padStart(4, '0')}`,
        name: match[1].trim(),
        startMeters: Number(match[2]),
        finishMeters: Number(match[3]),
        rawRange: `${match[2]} 至 ${match[3]} 米`,
      })
    }
  })
  return shards
}

function recordProfileTransfer() {
  try {
    const targetPath = '/profile.js'
    const entries = performance
      .getEntriesByType('resource')
      .filter((entry) => /profile(\.[\w-]+)?\.js$/.test(entry.name))
      .sort((a, b) => b.startTime - a.startTime)
    const entry = entries[0]
    const url = entry ? entry.name : new URL('./profile.js', document.baseURI).href
    const status = entry && entry.responseStatus
    const cacheStatus =
      status === 304
        ? 'revalidated'
        : entry && entry.transferSize === 0 && entry.decodedBodySize > 0
          ? 'hit'
          : entry && entry.transferSize > 0
            ? 'miss'
            : 'unknown'
    const obs = {
      url,
      name: 'profile.js',
      observedAt: new Date().toISOString(),
      durationMs: entry ? Math.round(entry.duration) : 0,
      transferSize: entry ? entry.transferSize : 0,
      encodedBodySize: entry ? entry.encodedBodySize : 0,
      decodedBodySize: entry ? entry.decodedBodySize : 0,
      cacheStatus,
      renderedShards: shardsFromDom().map((shard) => `${shard.name}：${shard.rawRange}`),
    }
    const raw = window.localStorage.getItem(ATLAS_TRANSFER_KEY)
    const list = raw ? JSON.parse(raw) : []
    if (Array.isArray(list)) {
      list.push(obs)
      window.localStorage.setItem(ATLAS_TRANSFER_KEY, JSON.stringify(list.slice(-20)))
    } else {
      window.localStorage.setItem(ATLAS_TRANSFER_KEY, JSON.stringify([obs]))
    }
    // 通知同源工作台（若工作台页面正打开）刷新凭证台账。
    window.dispatchEvent(new CustomEvent('perf-atlas-transfer', { detail: obs }))
  } catch (error) {
    // 埋点失败不能影响图册剖面的正常渲染。
    console.warn('记录沿线剖面脚本传输失败', error)
  }
}

const button = document.querySelector('#open')
button.addEventListener('click', async () => {
  const { renderProfile } = await import('./profile.js')
  renderProfile(document.querySelector('#profile'))
  recordProfileTransfer()
})
