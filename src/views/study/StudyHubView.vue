<template>
  <div class="page study-hub">
    <header class="page-head">
      <div>
        <p class="page-eyebrow">SMART REVIEW</p>
        <h1 class="page-title">学习中心</h1>
        <p class="page-desc">今日任务 · 艾宾浩斯复习 · 学习质量报告</p>
      </div>
      <div class="head-actions">
        <Button icon="pi pi-refresh" size="small" text label="刷新" :loading="loading" @click="load" />
      </div>
    </header>

    <div v-if="loading && !snap" class="empty-state"><i class="pi pi-spin pi-spinner" /></div>

    <template v-else-if="snap">
      <section class="stat-grid">
        <div class="stat-tile">
          <div class="label">今日已答</div>
          <div class="value">{{ snap.today.answered }}</div>
          <div class="foot">今天 {{ snap.today.correct }} 题正确</div>
        </div>
        <div class="stat-tile">
          <div class="label">待复习</div>
          <div class="value">{{ snap.review.due }}</div>
          <div class="foot">共 {{ snap.review.total }} 题在复习计划</div>
        </div>
        <div class="stat-tile">
          <div class="label">30天正确率</div>
          <div class="value">{{ snap.quality.overallAccuracy }}<span class="percent">%</span></div>
          <div class="foot">基于逐题作答记录</div>
        </div>
        <div class="stat-tile">
          <div class="label">今日任务</div>
          <div class="value">{{ doneCount }}/{{ snap.today.tasks.length }}</div>
          <div class="foot">完成进度</div>
        </div>
      </section>

      <section class="block paper-card">
        <div class="spread">
          <h2 class="section-title">今日任务</h2>
          <span class="muted small">{{ snap.today.date }} 自动生成，当天有效</span>
        </div>
        <div v-if="snap.today.tasks.length === 0" class="empty-state compact">
          <i class="pi pi-check-circle" />
          <div class="title">今天暂无待办，先去做一次练习吧</div>
          <Button label="去练习" size="small" @click="router.push('/practice/setup')" />
        </div>
        <div v-else class="task-list">
          <div v-for="task in snap.today.tasks" :key="task.kind + task.targetId" class="task-item" :class="{ done: task.completed }">
            <Button
              :icon="task.completed ? 'pi pi-check-square' : 'pi pi-square'"
              text
              size="small"
              @click="toggleTask(task)"
            />
            <span class="task-kind" :class="task.kind">{{ kindLabel(task.kind) }}</span>
            <span class="task-title">{{ task.title }}</span>
            <Button
              v-if="task.kind !== 'new'"
              icon="pi pi-play"
              text
              size="small"
              label="复习"
              @click="quickReview(Number(task.targetId))"
            />
          </div>
        </div>
      </section>

      <div class="two-col">
        <section class="block paper-card">
          <div class="spread">
            <h2 class="section-title">复习计划</h2>
            <span class="muted small">1 / 3 / 7 / 14 / 30 天</span>
          </div>
          <div v-if="snap.review.nextDates.length === 0" class="empty-state compact">
            <i class="pi pi-calendar" />
            <div class="title">还没有复习计划</div>
            <span class="muted small">在错题本里点“复习”即可加入</span>
          </div>
          <div v-else class="review-list">
            <div v-for="r in snap.review.nextDates" :key="r.questionId" class="review-item">
              <span class="review-q">第 {{ r.questionId }} 题</span>
              <span class="review-round">第 {{ r.round + 1 }} 轮</span>
              <span class="review-date">{{ r.date }}</span>
              <Button icon="pi pi-check" text size="small" label="完成" @click="doReview(r.questionId, 1)" />
            </div>
          </div>
        </section>

        <section class="block paper-card">
          <div class="spread">
            <h2 class="section-title">学习质量报告</h2>
            <span class="muted small">近 30 天 · 少于 5 题不判断</span>
          </div>
          <div v-if="snap.quality.skills.length === 0" class="empty-state compact">
            <i class="pi pi-chart-bar" />
            <div class="title">答题数据还不够，继续练习后会生成报告</div>
          </div>
          <div v-else class="quality-list">
            <div v-for="s in snap.quality.skills.slice(0, 12)" :key="s.knowledgeId ?? 'none'" class="quality-item">
              <div class="quality-head">
                <span class="quality-name">{{ s.knowledgeName }}</span>
                <span class="quality-pct" :class="s.status">{{ Math.round(s.accuracy * 100) }}%</span>
              </div>
              <div class="quality-bar"><div class="quality-fill" :class="s.status" :style="{ width: Math.round(s.accuracy * 100) + '%' }" /></div>
              <div class="quality-meta">{{ s.correct }}/{{ s.total }} 题 · {{ s.label }}</div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Button from 'primevue/button'
import { studyApi, type StudySnapshot, type StudyTodayTask } from '@/api'
import { useAuthStore } from '@/stores/auth.store'

const router = useRouter()
const auth = useAuthStore()
const userId = computed(() => auth.currentUser?.id ?? 0)
const snap = ref<StudySnapshot | null>(null)
const loading = ref(false)

const doneCount = computed(() => snap.value?.today.tasks.filter((t) => t.completed).length ?? 0)

function kindLabel(kind: string): string {
  return kind === 'review' ? '待复习' : kind === 'mistake' ? '错题' : '新学'
}

async function load(): Promise<void> {
  if (!userId.value) return
  loading.value = true
  try {
    snap.value = await studyApi.snapshot(userId.value)
  } finally {
    loading.value = false
  }
}

async function toggleTask(task: StudyTodayTask): Promise<void> {
  if (!snap.value) return
  await studyApi.taskComplete(userId.value, {
    date: snap.value.today.date,
    kind: task.kind,
    targetId: task.targetId,
    completed: !task.completed
  })
  task.completed = !task.completed
}

async function doReview(questionId: number, score: number): Promise<void> {
  await studyApi.submitReview(userId.value, questionId, score)
  await load()
}

function quickReview(questionId: number): void {
  // 复用错题库页面进行专项练习；复习调度在完成后由 doReview 推进
  void doReview(questionId, 1)
  router.push('/wrongbook')
}

onMounted(load)
</script>

<style scoped>
.study-hub { height: 100%; min-height: 0; display: flex; flex-direction: column; }
.head-actions { display: flex; gap: 8px; }
.stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 16px; }
.stat-tile { background: var(--bg-card, var(--bg-sunken)); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 14px 16px; }
.stat-tile .label { font-size: 12px; color: var(--ink-faint); }
.stat-tile .value { font-size: 30px; font-weight: 700; margin: 6px 0 2px; }
.stat-tile .percent { font-size: 15px; margin-left: 2px; }
.stat-tile .foot { font-size: 11px; color: var(--ink-faint); }
.block { padding: 18px 20px; margin-bottom: 16px; }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.task-list, .review-list, .quality-list { display: flex; flex-direction: column; gap: 6px; }
.task-item { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: var(--radius-sm); background: var(--bg-sunken); }
.task-item.done { opacity: 0.55; }
.task-kind { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: var(--accent-soft, var(--bg-sunken)); }
.task-kind.mistake { color: #d9534f; }
.task-kind.review { color: #2e7dd1; }
.task-title { flex: 1; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.review-item { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: var(--radius-sm); background: var(--bg-sunken); font-size: 12px; }
.review-q { flex: 1; }
.review-round { color: var(--accent); }
.review-date { color: var(--ink-faint); }
.quality-item { padding: 6px 0; }
.quality-head { display: flex; justify-content: space-between; font-size: 12px; }
.quality-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quality-pct.mastered { color: #2e9e5b; }
.quality-pct.needs_practice { color: #d9534f; }
.quality-pct.unknown { color: var(--ink-faint); }
.quality-bar { height: 5px; border-radius: 3px; background: var(--line); margin: 4px 0 2px; overflow: hidden; }
.quality-fill { height: 100%; border-radius: 3px; }
.quality-fill.mastered { background: #2e9e5b; }
.quality-fill.needs_practice { background: #d9534f; }
.quality-fill.unknown { background: #b0b0b0; }
.quality-meta { font-size: 10.5px; color: var(--ink-faint); }
@media (max-width: 900px) { .stat-grid { grid-template-columns: repeat(2, 1fr); } .two-col { grid-template-columns: 1fr; } }
</style>
