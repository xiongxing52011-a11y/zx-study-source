/** 教材同步模块：列出人教版某年级某册某表的课次清单。 */
import { getDb } from '../connection'

export interface TextbookLesson {
  lessonNo: number
  title: string
  writingCount: number
  recognitionCount: number
}

/**
 * 列出课次。只有 textbook_hanzi 表存在时才有数据（导入教材后）。
 * 同一课次的写字/识字数量合并展示。
 */
export function listLessons(input: { grade: number; volume: '上' | '下' }): {
  available: boolean
  lessons: TextbookLesson[]
} {
  const db = getDb()
  // 题库库以 bank 别名 ATTACH，需用 bank.sqlite_master 检查
  const exists = db
    .prepare("SELECT name FROM bank.sqlite_master WHERE type='table' AND name='textbook_hanzi'")
    .get()
  if (!exists) return { available: false, lessons: [] }

  const rows = db
    .prepare(
      `SELECT lesson_no,
              MAX(lesson_title) AS title,
              SUM(CASE WHEN table_type='writing' THEN 1 ELSE 0 END) AS writing_count,
              SUM(CASE WHEN table_type='recognition' THEN 1 ELSE 0 END) AS recognition_count
       FROM bank.textbook_hanzi
       WHERE grade = ? AND volume = ?
       GROUP BY lesson_no ORDER BY lesson_no`
    )
    .all(input.grade, input.volume) as Array<{
    lesson_no: number
    title: string | null
    writing_count: number
    recognition_count: number
  }>

  const lessons = rows.map((r) => ({
    lessonNo: r.lesson_no,
    title: r.title || (r.lesson_no === 0 ? '语文园地' : `第 ${r.lesson_no} 课`),
    writingCount: r.writing_count,
    recognitionCount: r.recognition_count
  }))
  return { available: lessons.length > 0, lessons }
}
