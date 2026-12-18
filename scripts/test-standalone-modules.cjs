/* 独立验证 shared/dedupe.ts 与 shared/paperEquivalence.ts 的逻辑。
 * 用 esbuild 转译后直接运行，避免引入测试框架。 */
const esbuild = require('esbuild')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

function loadTsModule(relPath) {
  const abs = path.join(__dirname, '..', relPath)
  const result = esbuild.buildSync({
    entryPoints: [abs],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false
  })
  const code = result.outputFiles[0].text
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, require, Math, Map, Set, Array, String, Number, JSON })
  return module.exports
}

let passed = 0
let failed = 0
function check(name, cond) {
  if (cond) {
    passed++
    console.log('  PASS', name)
  } else {
    failed++
    console.log('  FAIL', name)
  }
}

console.log('== dedupe ==')
const dedupe = loadTsModule('shared/dedupe.ts')
const base = { stem: '小明今年七岁，他的身高是多少？', options: ['120厘米', '130厘米', '140厘米', '150厘米'], answer: '1' }
const sameFuzzy = { stem: '小明今年七岁，他的身高是多少?', options: ['120 厘米', '130厘米', '140厘米', '150厘米'], answer: '1' }
const diff = { stem: '太阳从哪边升起？', options: ['东', '西', '南', '北'], answer: '0' }
check('相同题+指纹 → exact', dedupe.findDuplicate({ ...base, fingerprint: 'x' }, [{ ...sameFuzzy, id: 2, fingerprint: 'x' }]).status === 'exact')
check('相同题模糊 → suspected', (() => {
  const v = dedupe.findDuplicate(base, [{ ...sameFuzzy, id: 2 }])
  return v && v.status === 'suspected'
})())
check('不同题 → null', dedupe.findDuplicate(base, [{ ...diff, id: 3 }]) === null)
check('自己算自己 → 高分', dedupe.bigramDicePercent(dedupe.similarityField(base), dedupe.similarityField(base)) === 100)
const scan = dedupe.scanDuplicates([{ ...base, id: 1 }, { ...sameFuzzy, id: 2 }, { ...diff, id: 3 }])
check('批量扫描找到1对重复', scan.length === 1 && scan[0].a === 1 && scan[0].b === 2)

console.log('== paperEquivalence ==')
const pe = loadTsModule('shared/paperEquivalence.ts')
const candidates = []
for (let i = 1; i <= 10; i++) {
  candidates.push({ id: i, type: 'single', knowledgeId: 1, difficulty: 2, score: 2 })
}
const r1 = pe.generateEquivalentPapers(candidates, [{ type: 'single', knowledgeId: 1, difficulty: 2, count: 4 }], 'seed-A')
const r2 = pe.generateEquivalentPapers(candidates, [{ type: 'single', knowledgeId: 1, difficulty: 2, count: 4 }], 'seed-A')
check('A/B 各4题', r1.paperA.length === 4 && r1.paperB.length === 4)
check('A/B 不相交', r1.paperA.every((id) => !r1.paperB.includes(id)))
check('同种子可复现', JSON.stringify(r1.paperA) === JSON.stringify(r2.paperA) && JSON.stringify(r1.paperB) === JSON.stringify(r2.paperB))
check('A/B 分值相等', r1.scoreA === r1.scoreB)
const r3 = pe.generateEquivalentPapers(candidates, [{ type: 'single', knowledgeId: 1, difficulty: 2, count: 4 }], 'seed-B')
check('不同种子结果不同', JSON.stringify(r1.paperA) !== JSON.stringify(r3.paperA))

console.log(`\nRESULT passed=${passed} failed=${failed}`)
process.exit(failed > 0 ? 1 : 0)
