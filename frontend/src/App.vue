<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">性能剖析分析台</h1>
      <nav class="nav-list">
        <template v-for="item in navItems" :key="item.path">
          <a
            v-if="item.external"
            class="nav-item nav-external"
            :href="item.path"
            target="_blank"
            rel="noopener"
          >
            {{ item.label }} ↗
          </a>
          <RouterLink v-else :to="item.path" class="nav-item">
            {{ item.label }}
          </RouterLink>
        </template>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记性能剖析剖面，核对操作前后的资源传输时间序列及脚本加载差异。</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
const navItems: { label: string; path: string; external?: boolean }[] = [ { label: "运营概览", path: "/" }, { label: "剖析剖面", path: "/profile" }, { label: "资源捆包", path: "/bundle" }, { label: "拆包分片", path: "/chunk" }, { label: "加载时序", path: "/waterfall" }, { label: "脚本开销", path: "/scriptcost" }, { label: "布局偏移", path: "/layout" }, { label: "绘制事件", path: "/paint" }, { label: "缓存策略", path: "/cache" }, { label: "预加载项", path: "/prefetch" }, { label: "字体加载", path: "/font" }, { label: "图片加载", path: "/image" }, { label: "三方脚本", path: "/thirdparty" }, { label: "DOM节点", path: "/dom" }, { label: "懒加载项", path: "/lazy" }, { label: "摇树结果", path: "/tree" }, { label: "性能报告", path: "/report" }, { label: "报告复核清单", path: "/review" }, { label: "性能基线", path: "/baseline" }, { label: "脚本预算凭证", path: "/voucher" }, { label: "对比分析", path: "/compare" }, { label: "路线图册", path: "/desk.html", external: true }]
</script>
