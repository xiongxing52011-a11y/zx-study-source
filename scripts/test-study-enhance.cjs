/* 集成测试：验证学习增强 repo 的 SQL 逻辑。
 * 用真实库结构在临时副本上跑，不碰用户真实数据。
 * 运行：node scripts/run-electron-node.cjs .tmp/test-study-enhance.cjs
 */
const esbuild = require('esbuild')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const Database = require('better-sqlite3')
const Module = require('node:module')

const root = path.join(__dirname, '..')

// 建临时数据目录：复制用户库结构 + 随包题库
const tmp = fs.mkdtempSync(path.join(root, '.tmp', 'zxstudy-test-'))
const userDb = path.join(tmp, 'study-platform.db')
const bankDb = path.join(tmp, 'bank.db')
fs.copyFileSync(path.join(root, 'build', 'bank.db'), bankDb)
// 用户库用 schema 初始化
const ts = fs.readFileSync(path.join(root, 'electron', 'db', 'schema.ts'), 'utf8')
const schemaJs = esbuild.transformSync(ts, { loader: 'ts', format: 'cjs' }).code
const schemaMod = { exports: {} }
new Function('module', 'exports', schemaJs)(schemaMod, schemaMod.exports)
const db = new Database(userDb)
db.exec(schemaMod.exports.USER_SCHEMA)
// 造一个测试用户和几条作答
db.prepare("INSERT INTO user(id,name,stage,grade,role) VALUES(1,'测试','primary',3,'student')").run()
db.prepare("INSERT INTO answer_record(user_id,record_id,record_type,question_id,user_answer,is_correct,answered_at) VALUES(1,1,'practice',1,'0',1,datetime('now','localtime'))").run()
db.prepare("INSERT INTO answer_record(user_id,record_id,record_type,question_id,user_answer,is_correct,answered_at) VALUES(1,1,'practice',2,'x',0,datetime('now','localtime'))").run()
db.prepare("INSERT INTO study_day(user_id,date,answered,correct) VALUES(1,date('now','localtime'),2,1)").run()
db.prepare("INSERT INTO wrong_book(user_id,question_id,wrong_count,mastered) VALUES(1,2,1,0)").run()
db.close()

// mock electron app
const electronMock = {
  app: {
    getPath: (name) => (name === 'userData' ? tmp : tmp),
    getAppPath: () => root,
    isPackaged: false
  }
}
const origLoad = Module._load
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronMock
  return origLoad.apply(this, arguments)
}

// 编译 connection + repo 为一个 bundle
const entry = path.join(tmp, 'entry.ts')
fs.writeFileSync(entry, `
export * from '${path.join(root, 'electron', 'db', 'connection.ts').replace(/\\/g, '/')}'
export * from '${path.join(root, 'electron', 'db', 'repositories', 'study-enhance.repo.ts').replace(/\\/g, '/')}'
`)
const bundle = esbuild.buildSync({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: ['better-sqlite3', 'electron']
}).outputFiles[0].text
const bundleFile = path.join(tmp, 'bundle.cjs')
fs.writeFileSync(bundleFile, bundle)
const mod = require(bundleFile)

let pass = 0, fail = 0
function check(name, cond) {
  if (cond) { pass++; console.log('  PASS', name) } else { fail++; console.log('  FAIL', name) }
}

mod.initDb()
const snap1 = mod.snapshot(1)
check('snapshot 返回三块', Boolean(snap1.today && snap1.review && snap1.quality))
check('今日作答>0', snap1.today.answered > 0)
check('质量报告有数据', snap1.quality.skills.length > 0)

mod.submitReview(1, 100, null)
const snap2 = mod.snapshot(1)
check('创建复习计划', snap2.review.total === 1)
mod.submitReview(1, 100, 1)
const snap3 = mod.snapshot(1)
check('复习轮次推进', snap3.review.nextDates[0].round === 1)
mod.submitReview(1, 100, 1)
mod.submitReview(1, 100, 1)
mod.submitReview(1, 100, 1)
mod.submitReview(1, 100, 1)
const snap4 = mod.snapshot(1)
check('五轮完成移出待复习', snap4.review.due === 0)

mod.setTaskCompleted(1, snap1.today.date, 'mistake', '2', true)
const snap5 = mod.snapshot(1)
check('任务勾选生效', snap5.today.tasks.some((t) => t.completed))

mod.closeDb()
Module._load = origLoad
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\nRESULT pass=${pass} fail=${fail}`)
process.exit(fail > 0 ? 1 : 0)
