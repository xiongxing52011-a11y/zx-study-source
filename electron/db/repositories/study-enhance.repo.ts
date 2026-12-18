/**
 * 学习闭环增强模块（深模块）：今日任务、艾宾浩斯复习、学习质量报告。
 * 单一实现，向外暴露 4 个粗粒度函数；所有 SQL、日期计算、去重、聚合藏在内部。
 * 数据来源复用现有 answer_record / wrong_book / bank.question，新增 review_schedule / today_plan。
 */
import { getDb } from '../connection'

const INTERVALS = [1, 3, 7, 14, 30] as const
const MIN_SAMPLE = 5

function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function addDays(d: Date, days: number): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0)
  x.setDate(x.getDate() + days)
  return dateKey(x)
}

export interface TodayTask {
  kind: 'review' | 'mistake' | 'new'
  targetId: string
  title: string
  completed: boolean
}

export interface QualitySkill {
  knowledgeId: number | null
  knowledgeName: string
  total: number
  correct: number
  accuracy: number
  status: 'mastered' | 'needs_practice' | 'unknown'
  label: string
}

export interface StudySnapshot {
  today: { date: string; tasks: TodayTask[]; answered: number; correct: number }
  review: { due: number; total: number; nextDates: Array<{ questionId: number; date: string; round: number }> }
  quality: { skills: QualitySkill[]; unknown: number; overallAccuracy: number }
}

/** 一次性返回今日任务、复习概况、学习质量报告 */
export function snapshot(userId: number): StudySnapshot {
  const db = getDb()
  const now = new Date()
  const today = dateKey(now)

  // 今日作答
  const todayStat = db
    .prepare('SELECT answered, correct FROM study_day WHERE user_id = ? AND date = ?')
    .get(userId, today) as { answered: number; correct: number } | undefined

  // 今日任务：若当天快照不存在则从错题+复习候选生成一次
  const existing = db
    .prepare('SELECT kind, target_id, title, baseline, completed FROM today_plan WHERE user_id = ? AND plan_date = ? ORDER BY rowid')
    .all(userId, today) as Array<{ kind: string; target_id: string; title: string; baseline: number; completed: number }>

  let tasks: TodayTask[]
  if (existing.length > 0) {
    tasks = existing.map((r) => ({ kind: r.kind as TodayTask['kind'], targetId: r.target_id, title: r.title, completed: Boolean(r.completed) }))
  } else {
    const mistakes = db
      .prepare(
        `SELECT w.question_id AS id, substr(q.stem, 1, 24) AS title
         FROM wrong_book w JOIN bank.question q ON q.id = w.question_id
         WHERE w.user_id = ? AND w.mastered = 0 ORDER BY w.last_wrong_at DESC LIMIT 3`
      )
      .all(userId) as Array<{ id: number; title: string }>
    const due = db
      .prepare(
        `SELECT r.question_id AS id, substr(q.stem, 1, 24) AS title
         FROM review_schedule r JOIN bank.question q ON q.id = r.question_id
         WHERE r.user_id = ? AND r.is_completed = 0 AND r.next_review_at <= ?
         ORDER BY r.next_review_at LIMIT 2`
      )
      .all(userId, today) as Array<{ id: number; title: string }>

    const seed: TodayTask[] = [
      ...due.map((r) => ({ kind: 'review' as const, targetId: String(r.id), title: r.title, completed: false })),
      ...mistakes.map((r) => ({ kind: 'mistake' as const, targetId: String(r.id), title: r.title, completed: false }))
    ]
    const insert = db.prepare(
      'INSERT OR IGNORE INTO today_plan(user_id, plan_date, kind, target_id, title, baseline) VALUES(?,?,?,?,?,0)'
    )
    const tx = db.transaction(() => {
      for (const t of seed) insert.run(userId, today, t.kind, t.targetId, t.title)
    })
    tx()
    tasks = seed
  }

  // 复习概况
  const dueCount = (db
    .prepare('SELECT COUNT(*) AS n FROM review_schedule WHERE user_id = ? AND is_completed = 0 AND next_review_at <= ?')
    .get(userId, today) as { n: number }).n
  const totalReview = (db.prepare('SELECT COUNT(*) AS n FROM review_schedule WHERE user_id = ?').get(userId) as { n: number }).n
  const nextDates = (
    db
      .prepare('SELECT question_id, next_review_at, current_round FROM review_schedule WHERE user_id = ? AND is_completed = 0 ORDER BY next_review_at LIMIT 20')
      .all(userId) as Array<{ question_id: number; next_review_at: string; current_round: number }>
  ).map((r) => ({ questionId: r.question_id, date: r.next_review_at, round: r.current_round }))

  // 学习质量报告：按知识点聚合最近 30 天逐题作答
  const since = addDays(now, -30)
  const rows = db
    .prepare(
      `SELECT q.knowledge_id AS kid, k.name AS kname,
              COUNT(*) AS total, COALESCE(SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct
       FROM answer_record ar
       JOIN bank.question q ON q.id = ar.question_id
       LEFT JOIN bank.knowledge_point k ON k.id = q.knowledge_id
       WHERE ar.user_id = ? AND ar.answered_at >= ? AND ar.is_correct IS NOT NULL
       GROUP BY q.knowledge_id`
    )
    .all(userId, since) as Array<{ kid: number | null; kname: string | null; total: number; correct: number }>

  const unknownRow = db
    .prepare('SELECT COUNT(*) AS n FROM answer_record WHERE user_id = ? AND answered_at >= ? AND is_correct IS NULL')
    .get(userId, since) as { n: number }

  let gradedTotal = 0
  let gradedCorrect = 0
  const skills: QualitySkill[] = rows.map((r) => {
    gradedTotal += r.total
    gradedCorrect += r.correct
    const accuracy = r.total === 0 ? 0 : r.correct / r.total
    if (r.total < MIN_SAMPLE) {
      return {
        knowledgeId: r.kid,
        knowledgeName: r.kname ?? '未分类',
        total: r.total,
        correct: r.correct,
        accuracy,
        status: 'unknown' as const,
        label: '样本不足，暂不判断掌握或变化'
      }
    }
    const mastered = accuracy >= 0.8
    return {
      knowledgeId: r.kid,
      knowledgeName: r.kname ?? '未分类',
      total: r.total,
      correct: r.correct,
      accuracy,
      status: mastered ? ('mastered' as const) : ('needs_practice' as const),
      label: mastered ? '掌握稳定' : '正确率低于 80%，建议专项练习'
    }
  })
  skills.sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)

  return {
    today: {
      date: today,
      tasks,
      answered: todayStat?.answered ?? 0,
      correct: todayStat?.correct ?? 0
    },
    review: { due: dueCount, total: totalReview, nextDates },
    quality: {
      skills,
      unknown: unknownRow.n,
      overallAccuracy: gradedTotal === 0 ? 0 : Math.round((gradedCorrect / gradedTotal) * 100)
    }
  }
}

/** 创建或推进一道题的艾宾浩斯计划。score 为 0-1，>=0.8 视为通过；传 null 视为完成事件。 */
export function submitReview(userId: number, questionId: number, score: number | null): void {
  const db = getDb()
  const now = new Date()
  const row = db
    .prepare('SELECT current_round, next_review_at, is_completed, cycle_id FROM review_schedule WHERE user_id = ? AND question_id = ?')
    .get(userId, questionId) as
    | { current_round: number; next_review_at: string; is_completed: number; cycle_id: string }
    | undefined

  if (!row) {
    const cycleId = `c_${Date.now()}`
    db.prepare(
      'INSERT INTO review_schedule(user_id, question_id, current_round, next_review_at, is_completed, cycle_id) VALUES(?,?,?,?,?,?)'
    ).run(userId, questionId, 0, addDays(now, INTERVALS[0]), 0, cycleId)
    return
  }

  if (row.is_completed) {
    // 五轮完成后重开新周期
    db.prepare(
      'UPDATE review_schedule SET current_round=0, is_completed=0, next_review_at=?, cycle_id=? WHERE user_id=? AND question_id=?'
    ).run(dateKey(now), `c_${Date.now()}`, userId, questionId)
    return
  }

  const passed = score === null || score >= 0.8
  const round = row.current_round + (passed ? 1 : 0)
  const completed = round >= INTERVALS.length
  const next = completed
    ? row.next_review_at
    : addDays(now, passed ? INTERVALS[round] : 1)
  db.prepare(
    'UPDATE review_schedule SET current_round=?, is_completed=?, next_review_at=?, last_reviewed_at=? WHERE user_id=? AND question_id=?'
  ).run(round, completed ? 1 : 0, next, passed ? dateKey(now) : null, userId, questionId)
}

/** 勾选/取消今日任务完成状态 */
export function setTaskCompleted(userId: number, date: string, kind: string, targetId: string, completed: boolean): void {
  getDb()
    .prepare('UPDATE today_plan SET completed = ? WHERE user_id = ? AND plan_date = ? AND kind = ? AND target_id = ?')
    .run(completed ? 1 : 0, userId, date, kind, targetId)
}
