/**
 * 题目查重纯函数模块。
 * 移植自 BCTK 的 nfkc_char_bigram_dice_v1 算法（Unicode 字符 bigram 多重集 Dice）。
 * 无副作用：输入题目与候选，输出判定结果；SQL 与候选读取在仓库层。
 */

const MAX_FIELDS = 8192
const THRESHOLD = 82
const METHOD = 'nfkc_char_bigram_dice_v1' as const

export type DuplicateStatus = 'exact' | 'suspected' | 'none'

export interface DuplicateCandidate {
  id: number
  stem: string
  options: string[]
  answer: string
}

export interface DuplicateVerdict {
  status: DuplicateStatus
  candidateId?: number
  similarityPercent: number
  method: typeof METHOD
  threshold: number
}

function isDupSpace(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? -1
  return (
    (cp >= 0x0009 && cp <= 0x000d) ||
    cp === 0x20 ||
    cp === 0x85 ||
    cp === 0xa0 ||
    cp === 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    cp === 0x202f ||
    cp === 0x205f ||
    cp === 0x3000
  )
}

function normalize(parts: string[]): string[] {
  const joined = parts.join('\u001f').slice(0, MAX_FIELDS).normalize('NFKC').toLocaleLowerCase('zh-CN')
  return Array.from(joined).filter((ch) => !isDupSpace(ch)).slice(0, MAX_FIELDS)
}

/** 把一道题规范化成用于相似度计算的字符序列 */
export function similarityField(q: { stem: string; options: string[]; answer: string }): string[] {
  return [
    ...normalize([q.stem]),
    '\u001f',
    ...normalize(q.options),
    '\u001f',
    ...normalize([q.answer])
  ]
}

function bigramCounts(chars: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  if (chars.length === 1) {
    counts.set(`${chars[0].codePointAt(0)},0`, 1)
    return counts
  }
  for (let i = 0; i + 1 < chars.length; i++) {
    const key = `${chars[i].codePointAt(0)},${chars[i + 1].codePointAt(0)}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/** Sørensen-Dice 相似度，返回 0-100 的整数百分比 */
export function bigramDicePercent(left: string[], right: string[]): number {
  if (!left.length || !right.length) return 0
  const a = bigramCounts(left)
  const b = bigramCounts(right)
  let totalA = 0
  let totalB = 0
  for (const n of a.values()) totalA += n
  for (const n of b.values()) totalB += n
  if (totalA + totalB === 0) return 0
  let shared = 0
  for (const [gram, count] of a) shared += Math.min(count, b.get(gram) ?? 0)
  return Math.min(100, Math.round((shared * 200) / (totalA + totalB)))
}

export function judgeByScore(score: number): DuplicateStatus {
  return score >= THRESHOLD ? 'suspected' : 'none'
}

/**
 * 在一组候选里找与 draft 最相似的重复题。
 * 精确指纹相同优先判 exact；否则取相似度最高者，达到阈值判 suspected。
 */
export function findDuplicate(
  draft: { stem: string; options: string[]; answer: string; fingerprint?: string },
  candidates: Array<DuplicateCandidate & { fingerprint?: string }>
): DuplicateVerdict | null {
  const field = similarityField(draft)
  let best: { id: number; score: number } | null = null
  for (const c of candidates) {
    if (draft.fingerprint && c.fingerprint && draft.fingerprint === c.fingerprint) {
      return { status: 'exact', candidateId: c.id, similarityPercent: 100, method: METHOD, threshold: THRESHOLD }
    }
    const score = bigramDicePercent(field, similarityField(c))
    if (!best || score > best.score) best = { id: c.id, score }
  }
  if (!best) return null
  const status = judgeByScore(best.score)
  if (status === 'none') return null
  return {
    status,
    candidateId: best.id,
    similarityPercent: status === 'suspected' ? Math.min(99, best.score) : best.score,
    method: METHOD,
    threshold: THRESHOLD
  }
}

/** 批量扫描：按相似度阈值分组，返回疑似重复对 */
export function scanDuplicates(
  questions: Array<DuplicateCandidate & { fingerprint?: string }>
): Array<{ a: number; b: number; status: DuplicateStatus; similarityPercent: number }> {
  // 预计算：每题的字符序列 + bigram 计数 + 总次数，避免在 O(n²) 循环里重复构建
  const profiles = questions.map((q) => {
    const field = similarityField(q)
    const counts = bigramCounts(field)
    let total = 0
    for (const n of counts.values()) total += n
    return { field, counts, total }
  })
  const pairs: Array<{ a: number; b: number; status: DuplicateStatus; similarityPercent: number }> = []
  for (let i = 0; i < questions.length; i++) {
    for (let j = i + 1; j < questions.length; j++) {
      const a = questions[i]
      const b = questions[j]
      if (a.fingerprint && b.fingerprint && a.fingerprint === b.fingerprint) {
        pairs.push({ a: a.id, b: b.id, status: 'exact', similarityPercent: 100 })
        continue
      }
      const pa = profiles[i]
      const pb = profiles[j]
      const denom = pa.total + pb.total
      if (denom === 0) continue
      let shared = 0
      // 遍历较小的 map，减少比较次数
      const [small, large] = pa.counts.size <= pb.counts.size ? [pa.counts, pb.counts] : [pb.counts, pa.counts]
      for (const [gram, count] of small) shared += Math.min(count, large.get(gram) ?? 0)
      const score = Math.min(100, Math.round((shared * 200) / denom))
      if (score >= THRESHOLD) {
        pairs.push({ a: a.id, b: b.id, status: 'suspected', similarityPercent: Math.min(99, score) })
      }
    }
  }
  return pairs
}
