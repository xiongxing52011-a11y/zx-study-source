/**
 * 题库工具模块：查重扫描 + A/B 等价卷。
 * 薄封装：从题库库读取题目，调用 shared 层纯函数，返回结果；不直接改题库。
 */
import { getDb } from '../connection'
import {
  scanDuplicates,
  type DuplicateCandidate
} from '../../../shared/dedupe'
import {
  generateEquivalentPapers,
  type PaperCandidate,
  type PaperQuota
} from '../../../shared/paperEquivalence'

export interface DuplicatePair {
  a: number
  b: number
  stemA: string
  stemB: string
  status: 'exact' | 'suspected'
  similarityPercent: number
}

/** 扫描某学科/年级范围内的重复题，返回疑似重复对（最多 3000 题，按指纹/相似度） */
export function findDuplicates(input: {
  subjectId?: number
  grade?: number
}): { scanned: number; pairs: DuplicatePair[] } {
  const db = getDb()
  const where: string[] = []
  const args: number[] = []
  if (input.subjectId) {
    where.push('subject_id = ?')
    args.push(input.subjectId)
  }
  if (input.grade) {
    where.push('grade = ?')
    args.push(input.grade)
  }
  const sql = `SELECT id, stem, options, answer, fingerprint FROM bank.question
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY id LIMIT 3000`
  const rows = db.prepare(sql).all(...args) as Array<{
    id: number
    stem: string
    options: string
    answer: string
    fingerprint: string | null
  }>

  const candidates: Array<DuplicateCandidate & { fingerprint?: string }> = rows.map((r) => {
    let options: string[] = []
    try {
      const parsed = JSON.parse(r.options || '[]')
      if (Array.isArray(parsed)) options = parsed.map((x) => String(x))
    } catch {
      options = []
    }
    return { id: r.id, stem: r.stem, options, answer: r.answer, fingerprint: r.fingerprint ?? undefined }
  })

  const rawPairs = scanDuplicates(candidates)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const pairs: DuplicatePair[] = rawPairs.slice(0, 200).map((p) => ({
    a: p.a,
    b: p.b,
    stemA: byId.get(p.a)?.stem ?? '',
    stemB: byId.get(p.b)?.stem ?? '',
    status: p.status === 'exact' ? 'exact' : 'suspected',
    similarityPercent: p.similarityPercent
  }))
  return { scanned: rows.length, pairs }
}

/** 按配额生成 A/B 等价卷，返回两套题号与分值报告 */
export function generateAB(input: {
  subjectId?: number
  grade?: number
  seed: string
  quotas: Array<{ type: string; knowledgeId?: number | null; difficulty?: number; count: number }>
}) {
  const db = getDb()
  const where: string[] = []
  const args: number[] = []
  if (input.subjectId) {
    where.push('subject_id = ?')
    args.push(input.subjectId)
  }
  if (input.grade) {
    where.push('grade = ?')
    args.push(input.grade)
  }
  const rows = db
    .prepare(
      `SELECT id, type, knowledge_id, difficulty, score FROM bank.question
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`
    )
    .all(...args) as Array<{
    id: number
    type: string
    knowledge_id: number | null
    difficulty: number
    score: number
  }>
  const candidates: PaperCandidate[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    knowledgeId: r.knowledge_id,
    difficulty: r.difficulty,
    score: r.score || 2
  }))
  return generateEquivalentPapers(candidates, input.quotas as PaperQuota[], input.seed || 'default')
}
