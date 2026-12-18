/**
 * A/B 等价卷生成纯函数模块。
 * 按 (题型, 知识点, 难度) 分桶，桶内用种子稳定排序，相邻两题分别给 A/B，
 * 保证两套卷题目互斥、结构均衡、同种子可复现。无副作用。
 */

export interface PaperCandidate {
  id: number
  type: string
  knowledgeId: number | null
  difficulty: number
  score: number
}

export interface PaperQuota {
  type: string
  knowledgeId?: number | null
  difficulty?: number
  count: number
}

export interface EquivalenceBucketReport {
  bucket: string
  a: number[]
  b: number[]
  scoreDelta: number
}

export interface EquivalentPaperResult {
  paperA: number[]
  paperB: number[]
  report: EquivalenceBucketReport[]
  scoreA: number
  scoreB: number
}

/** 稳定字符串哈希（FNV-1a 变体），保证同种子跨平台一致 */
function hashString(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function bucketKey(c: PaperCandidate): string {
  return `${c.type}|${c.knowledgeId ?? 'any'}|${c.difficulty}`
}

function quotaMatches(q: PaperQuota, c: PaperCandidate): boolean {
  if (q.type !== c.type) return false
  if (q.knowledgeId !== undefined && q.knowledgeId !== null && q.knowledgeId !== c.knowledgeId) return false
  if (q.difficulty !== undefined && q.difficulty !== c.difficulty) return false
  return true
}

/**
 * 生成两套等价卷。
 * 每个配额从匹配候选中取足够多的题，按 hash(seed|bucket|id) 稳定排序，
 * 偶数位给 A、奇数位给 B；配额为每套题数。
 */
export function generateEquivalentPapers(
  candidates: PaperCandidate[],
  quotas: PaperQuota[],
  seed: string
): EquivalentPaperResult {
  const byBucket = new Map<string, PaperCandidate[]>()
  for (const c of candidates) {
    const key = bucketKey(c)
    const list = byBucket.get(key) ?? []
    list.push(c)
    byBucket.set(key, list)
  }

  const paperA: number[] = []
  const paperB: number[] = []
  const report: EquivalenceBucketReport[] = []
  const used = new Set<number>()

  for (const quota of quotas) {
    const pool = candidates.filter((c) => quotaMatches(quota, c) && !used.has(c.id))
    const bucket = pool.length ? bucketKey(pool[0]) : `${quota.type}|${quota.knowledgeId ?? 'any'}|${quota.difficulty ?? 'any'}`
    pool.sort((x, y) => {
      const hx = hashString(`${seed}|${bucket}|${x.id}`)
      const hy = hashString(`${seed}|${bucket}|${y.id}`)
      return hx - hy || x.id - y.id
    })
    const need = quota.count * 2
    const chosen = pool.slice(0, need)
    const a: number[] = []
    const b: number[] = []
    let scoreA = 0
    let scoreB = 0
    chosen.forEach((c, idx) => {
      used.add(c.id)
      if (idx % 2 === 0) {
        a.push(c.id)
        scoreA += c.score
      } else {
        b.push(c.id)
        scoreB += c.score
      }
    })
    paperA.push(...a)
    paperB.push(...b)
    report.push({ bucket, a, b, scoreDelta: Math.abs(scoreA - scoreB) })
  }

  const sum = (ids: number[]) => {
    const map = new Map(candidates.map((c) => [c.id, c.score]))
    return ids.reduce((s, id) => s + (map.get(id) ?? 0), 0)
  }

  return {
    paperA,
    paperB,
    report,
    scoreA: sum(paperA),
    scoreB: sum(paperB)
  }
}
