<template>
  <div class="page bank-tools">
    <header class="page-head">
      <div>
        <p class="page-eyebrow">BANK TOOLKIT</p>
        <h1 class="page-title">题库工具</h1>
        <p class="page-desc">重复题扫描 · A/B 等价卷生成</p>
      </div>
    </header>

    <div class="two-col">
      <section class="paper-card block">
        <div class="spread">
          <h2 class="section-title">重复题扫描</h2>
          <span class="muted small">扫描前 3000 题，按题干+选项相似度</span>
        </div>
        <div class="filter-row">
          <Select v-model="dupGrade" :options="gradeOptions" option-label="label" option-value="value" size="small" placeholder="全部年级" />
          <Button icon="pi pi-search" label="开始扫描" size="small" :loading="scanning" @click="scan" />
        </div>
        <div class="hint">相似度 ≥ 82% 判为疑似重复；完全相同指纹判为精确重复。</div>
        <div v-if="dupResult" class="result-summary">已扫描 {{ dupResult.scanned }} 题，发现 {{ dupResult.pairs.length }} 对疑似重复</div>
        <div class="pair-list">
          <div v-for="p in dupResult?.pairs ?? []" :key="p.a + '-' + p.b" class="pair-item">
            <div class="pair-badge" :class="p.status">{{ p.status === 'exact' ? '精确' : p.similarityPercent + '%' }}</div>
            <div class="pair-stems">
              <div>#{{ p.a }} {{ p.stemA }}</div>
              <div>#{{ p.b }} {{ p.stemB }}</div>
            </div>
          </div>
          <div v-if="dupResult && dupResult.pairs.length === 0" class="empty-state compact"><i class="pi pi-check-circle" /><div class="title">未发现重复题</div></div>
        </div>
      </section>

      <section class="paper-card block">
        <div class="spread">
          <h2 class="section-title">A/B 等价卷</h2>
          <span class="muted small">同知识点/难度配成两套互斥卷</span>
        </div>
        <div class="filter-row">
          <Select v-model="abGrade" :options="gradeOptions" option-label="label" option-value="value" size="small" placeholder="全部年级" />
          <InputText v-model="seed" size="small" placeholder="随机种子" />
        </div>
        <div class="quota-row">
          <span class="muted small">每套卷题量（按题型）：</span>
          <label>单选 <InputNumber v-model="qSingle" :min="0" :max="100" size="small" input-class="w-16" /></label>
          <label>判断 <InputNumber v-model="qJudge" :min="0" :max="100" size="small" input-class="w-16" /></label>
          <label>填空 <InputNumber v-model="qFill" :min="0" :max="100" size="small" input-class="w-16" /></label>
        </div>
        <Button icon="pi pi-clone" label="生成 A/B 卷" size="small" :loading="generating" @click="generate" />
        <div v-if="abResult" class="ab-result">
          <div class="ab-summary">A 卷 {{ abResult.paperA.length }} 题 / {{ abResult.scoreA }} 分　B 卷 {{ abResult.paperB.length }} 题 / {{ abResult.scoreB }} 分</div>
          <div class="ab-cols">
            <div><strong>A 卷题号</strong><div class="id-list">{{ abResult.paperA.join('、') }}</div></div>
            <div><strong>B 卷题号</strong><div class="id-list">{{ abResult.paperB.join('、') }}</div></div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import Select from 'primevue/select'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import InputNumber from 'primevue/inputnumber'
import { bankToolsApi } from '@/api'

const gradeOptions = [1, 2, 3, 4, 5, 6].map((v) => ({ label: `${v} 年级`, value: v }))
const dupGrade = ref<number | null>(null)
const abGrade = ref<number | null>(null)
const seed = ref('2026')
const qSingle = ref(10)
const qJudge = ref(5)
const qFill = ref(5)
const scanning = ref(false)
const generating = ref(false)
const dupResult = ref<{ scanned: number; pairs: Array<{ a: number; b: number; stemA: string; stemB: string; status: string; similarityPercent: number }> } | null>(null)
const abResult = ref<{ paperA: number[]; paperB: number[]; scoreA: number; scoreB: number } | null>(null)

async function scan(): Promise<void> {
  scanning.value = true
  try {
    dupResult.value = await bankToolsApi.findDuplicates({ grade: dupGrade.value ?? undefined })
  } finally {
    scanning.value = false
  }
}

async function generate(): Promise<void> {
  generating.value = true
  try {
    const quotas = [
      { type: 'single', count: qSingle.value },
      { type: 'judge', count: qJudge.value },
      { type: 'fill', count: qFill.value }
    ].filter((q) => q.count > 0)
    abResult.value = await bankToolsApi.generateAB({
      grade: abGrade.value ?? undefined,
      seed: seed.value || 'default',
      quotas
    })
  } finally {
    generating.value = false
  }
}
</script>

<style scoped>
.bank-tools { height: 100%; min-height: 0; display: flex; flex-direction: column; }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.block { padding: 18px 20px; }
.filter-row { display: flex; gap: 8px; margin: 12px 0; align-items: center; }
.quota-row { display: flex; gap: 12px; align-items: center; margin: 12px 0; flex-wrap: wrap; font-size: 12px; }
.quota-row label { display: flex; gap: 4px; align-items: center; }
.hint { font-size: 11px; color: var(--ink-faint); margin-bottom: 8px; }
.result-summary { font-size: 12px; margin: 10px 0; color: var(--accent); }
.pair-list { display: flex; flex-direction: column; gap: 6px; max-height: 380px; overflow-y: auto; }
.pair-item { display: flex; gap: 8px; padding: 8px; background: var(--bg-sunken); border-radius: var(--radius-sm); }
.pair-badge { flex: 0 0 auto; align-self: flex-start; font-size: 11px; padding: 2px 6px; border-radius: 8px; background: var(--line); }
.pair-badge.exact { color: #fff; background: #d9534f; }
.pair-badge.suspected { color: #fff; background: #e0a800; }
.pair-stems { font-size: 12px; line-height: 1.6; flex: 1; min-width: 0; }
.pair-stems div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ab-result { margin-top: 14px; }
.ab-summary { font-size: 12px; margin-bottom: 8px; }
.ab-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px; }
.id-list { color: var(--ink-faint); line-height: 1.6; word-break: break-all; margin-top: 4px; }
@media (max-width: 900px) { .two-col { grid-template-columns: 1fr; } }
</style>
