import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import VoucherView from '@/views/VoucherView.vue'
import ReviewView from '@/views/ReviewView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/voucher', name: 'budget-voucher', component: VoucherView },
    { path: '/budget-voucher', alias: '/budget', component: VoucherView },
    { path: '/review', name: 'report-review', component: ReviewView },
    { path: '/report-checklist', alias: ['/checklist', '/review-list'], component: ReviewView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
