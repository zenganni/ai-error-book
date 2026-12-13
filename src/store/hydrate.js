/**
 * 快照灌入（ENG-002 §7.2）
 * 一次并发拉取当前角色可见的全部读端点，映射成页面既有的快照形状。
 * 任一域失败只影响该域：保留缓存里已有的值，并把域名记进 misses 供 §20 决策是否改为分片 hydrate。
 */

import http from '../api/http.js'
import * as M from './mappers.js'

/** 后端分页上限 100，门面按 cap 取，避免多轮翻页 */
const PAGE = { pageSize: 100 }

/** 超过 cap 的域翻页拉全，最多 MAX_PAGES 页防御失控 */
const MAX_PAGES = 10

/** 详情端点才有的字段（E94 的 stats.students / mySubmission、E88 的逐生聚合），前 N 条补齐 */
const DETAIL_CAP = 50

/** 并发执行：元素可以是 Promise 或返回 Promise 的函数（后者便于限制失败面） */
async function allSettled(tasks) {
  return Promise.all(tasks.map((t) => (typeof t === 'function' ? t() : t)))
}

/** 翻完一个列表端点：返回合并后的行、服务端 total、以及首页原始响应（取 stats 等附加字段） */
async function fetchAll(path, query = {}) {
  const first = await http.get(path, { ...PAGE, ...query, page: 1 })
  const rows = M.asList(first)
  const total = first?.total ?? rows.length
  const maxPage = Math.min(Math.ceil(total / PAGE.pageSize), MAX_PAGES)
  for (let p = 2; p <= maxPage; p++) {
    const r = await http.get(path, { ...PAGE, ...query, page: p })
    rows.push(...M.asList(r))
    if (rows.length >= (r?.total ?? total)) break
  }
  return { rows, total, raw: first }
}

/**
 * @param {object} ctx { localId(collection, rid), remoteId(collection, id) }
 * @param {object} scope { role: 'USER'|'TEACHER'|'ADMIN'|'PARENT', selfRid }
 * @returns {Promise<{ patch: object, misses: string[] }>}
 */
export async function hydrateSnapshot(ctx, scope = {}) {
  const patch = {}
  const misses = []
  const role = scope.role || 'USER'
  const isAdmin = role === 'ADMIN'
  const isTeacher = role === 'TEACHER' || isAdmin

  const grab = async (key, fn) => {
    try {
      const value = await fn()
      if (value === undefined || value === null) {
        misses.push(`${key}:empty`)
        return undefined
      }
      patch[key] = value
      return value
    } catch (e) {
      // 会话失效交给上层（M8 的 onUnauthorized 钩子已触发），其余降级为缓存可用
      if (e?.http === 401 || e?.http === 428) throw e
      misses.push(`${key}:${e?.code || e?.message || 'error'}`)
      return undefined
    }
  }

  // ---------- 全员 ----------
  await Promise.all([
    grab('me', async () => M.mapMe(await http.get('/users/me'), ctx)),
    grab('notebooks', async () => {
      const { rows } = await fetchAll('/notebooks')
      return rows.map((n, i) => M.mapNotebook(n, ctx, i))
    }),
    grab('tags', async () => {
      const r = await http.get('/tags')
      return M.asList(r).map((t) => M.mapTag(t, ctx))
    }),
    grab('dashboard', async () => M.mapDashboard(await http.get('/dashboard'), ctx)),
    grab('statsOverview', async () => M.mapStatsOverview(await http.get('/stats/overview'))),
    grab('statsTrend', async () => M.mapTrend(await http.get('/stats/entries/trend', { days: 30 }))),
    grab('statsSubject', async () => M.mapBySubject(await http.get('/stats/entries/by-subject'))),
    grab('statsDifficulty', async () => M.mapByDifficulty(await http.get('/stats/practice/by-difficulty'))),
    grab('statsActivity', async () => M.mapTrend(await http.get('/stats/activity'))),
    grab('reviewsToday', async () => M.mapTodayReview(await http.get('/reviews/today'), ctx)),
    grab('reviewPlan', async () => M.mapReviewPlan(await http.get('/reviews/plan'))),
    grab('practiceRecords', async () => {
      const { rows, total, raw } = await fetchAll('/practice/records')
      return { items: rows.map((x) => M.mapPracticeRecord(x, ctx)), total, accuracy: raw.accuracy ?? 0 }
    }),
    grab('sheetSessions', async () => {
      const { rows: list } = await fetchAll('/sheet-sessions')
      const rows = list.map((s) => M.mapSheetSession(s, ctx))
      const details = await allSettled(rows.slice(0, DETAIL_CAP).map((row) => () => http.get(`/sheet-sessions/${row.rid}`).catch(() => null)))
      return rows.map((row, i) => (details[i] ? M.mapSheetSession(details[i], ctx, details[i]) : row))
    }),
    grab('exportTasks', async () => {
      const { rows } = await fetchAll('/exports')
      return rows.map((t) => M.mapDataTask(t, ctx))
    }),
    grab('assignmentViews', async () => {
      const { rows, total, raw } = await fetchAll('/me/assignments')
      return { items: rows.map((v) => M.mapAssignmentView(v, ctx)), total, counters: raw.counters || {} }
    }),
    // ADMIN 在 E82 两个 scope 都返回全部班级，joined 对管理员是重复请求，只给非管理员拉
    !isAdmin && grab('joinedClasses', async () => {
      const r = await http.get('/classes', { ...PAGE, scope: 'joined' })
      return M.asList(r).map((c) => M.mapClass(c, ctx))
    }),
    isTeacher && grab('teachingClasses', async () => {
      const r = await http.get('/classes', { ...PAGE, scope: 'teaching' })
      return M.asList(r).map((c) => M.mapClass(c, ctx))
    }),
    grab('parentCodes', async () => {
      const r = await http.get('/me/parent-codes')
      return { code: r.code || '', bindings: M.asList(r.bindings).map((b) => M.mapBinding(b, ctx)) }
    }),
    grab('parentRequests', async () => {
      const r = await http.get('/me/parent-requests', PAGE)
      return { items: M.asList(r).map((b) => M.mapBinding(b, ctx)), total: r.total ?? 0 }
    }),
  ])

  // ---------- 错题：逐本拉列表（E17 起自带 tags/images，无需逐条补详情） ----------
  await grab('questions', async () => {
    const notebooks = patch.notebooks || []
    const pages = await allSettled(notebooks.map((nb) => () => fetchAll(`/notebooks/${nb.rid}/entries`).catch(() => null)))
    const hit = pages.filter(Boolean)
    const rows = hit.flatMap((p) => p.rows)
    const mapped = rows.map((e) => M.mapEntry(e, ctx))
    return { items: mapped, total: rows.length, statusBreakdown: hit.reduce((acc, p) => {
      const b = p.raw.statusBreakdown || {}
      return { new: acc.new + (b.new || 0), reviewing: acc.reviewing + (b.reviewing || 0), mastered: acc.mastered + (b.mastered || 0) }
    }, { new: 0, reviewing: 0, mastered: 0 }) }
  })

  // ---------- 班级成员：任何角色都要，教师看教学班、学生看加入的班 ----------
  const visible = M.dedupeByRid([...(patch.teachingClasses || []), ...(patch.joinedClasses || [])])
  await grab('classMembers', async () => {
    const per = await allSettled(visible.map((c) => () => fetchAll(`/classes/${c.rid}/members`).catch(() => null)))
    return visible.reduce((acc, c, i) => {
      if (per[i]) acc[c.rid] = per[i].rows.map((m) => M.mapClassMember(m, ctx))
      return acc
    }, {})
  })

  // ---------- 教师 / 管理员 ----------
  if (isTeacher) {
    await grab('classOverviews', async () => {
      const classes = patch.teachingClasses || []
      const per = await allSettled(classes.map((c) => () => http.get(`/classes/${c.rid}/overview`).catch(() => null)))
      return classes.reduce((acc, c, i) => {
        if (per[i]) acc[c.rid] = M.mapClassOverview(per[i], ctx)
        return acc
      }, {})
    })
    await grab('assignments', async () => {
      const { rows: list } = await fetchAll('/assignments')
      const rows = list.map((a) => M.mapAssignment(a, ctx))
      // E93 列表不含题目明细，逐条走 E94 详情补 questions / mySubmission
      const details = await allSettled(rows.slice(0, DETAIL_CAP).map((a) => () => http.get(`/assignments/${a.rid}`).catch(() => null)))
      details.forEach((detail, i) => {
        if (detail) Object.assign(rows[i], M.mapAssignment(detail, ctx))
      })
      return rows
    })
    const assignments = patch.assignments || []
    await grab('submissions', async () => {
      const per = await allSettled(assignments.map((a) => () => fetchAll(`/assignments/${a.rid}/submissions`).catch(() => null)))
      return per.filter(Boolean).flatMap((p) => p.rows.map((s) => M.mapSubmission(s, ctx)))
    })
    // E88 逐生聚合：清单 79 的排名列（练习正确率 / 本周复习）只有 E89 概览给不出
    await grab('studentSnapshots', async () => {
      const students = Object.entries(patch.classMembers || {}).flatMap(([classRid, rows]) => {
        const klass = (patch.teachingClasses || []).find((c) => c.rid === classRid)
        return rows.filter((r) => r.role === 'student').map((r) => ({ classRid, klass, r }))
      })
      const per = await allSettled(
        students.slice(0, DETAIL_CAP).map((s) => () => http.get(`/classes/${s.classRid}/students/${s.r.rid}`).catch(() => null))
      )
      return students.reduce((acc, s, i) => {
        if (!per[i]) return acc
        acc[s.r.rid] = M.mapStudentSnapshot(per[i], ctx, { studentId: s.r.id, rid: s.r.rid, name: s.r.name, className: s.klass?.name || '' })
        return acc
      }, {})
    })
  } else {
    // 学生：E93 只回教师自己的作业，学生可见作业要从 E110 视图逐条取 E94 详情补 classId / questions
    await grab('assignments', async () => {
      const views = (patch.assignmentViews || {}).items || []
      const details = await allSettled(
        views.slice(0, DETAIL_CAP).map((v) => () => http.get(`/assignments/${v.rid}`).catch(() => null))
      )
      return views
        .map((v, i) => (details[i] ? { ...M.mapAssignment(details[i], ctx), ...v } : null))
        .filter(Boolean)
    })
    await grab('submissions', async () => (patch.assignments || []).map((a) => a.mySubmission).filter(Boolean))
  }

  // ---------- 管理员 ----------
  if (isAdmin) {
    await Promise.all([
      grab('users', async () => {
        const { rows } = await fetchAll('/admin/users')
        return rows.map((u) => M.mapUser(u, ctx))
      }),
      grab('systemLogs', async () => {
        const { rows, total } = await fetchAll('/admin/logs')
        return { items: rows.map((l) => M.mapSystemLog(l, ctx)), total }
      }),
      grab('aiConfigRows', async () => M.asList(await http.get('/admin/ai-config'))),
      grab('backups', async () => {
        const { rows, total } = await fetchAll('/admin/backups')
        return { items: rows.map((b) => M.mapBackup(b, ctx)), total }
      }),
      grab('aiCache', async () => {
        const { rows, total, raw } = await fetchAll('/admin/ai-cache')
        return { items: rows.map((e) => M.mapAiCache(e, ctx)), total, stats: raw.stats || null }
      }),
      grab('adminOverview', async () => M.mapAdminOverview(await http.get('/admin/overview'))),
      grab('credentials', async () => M.asList(await http.get('/admin/credentials', PAGE))),
      grab('appFlags', async () => {
        const keys = ['registration_open', 'practice_intervals', 'max_tags_per_entry', 'upload_max_mb', 'ai_default_timeout', 'backup_version', 'cache_retention_days']
        const vals = await allSettled(keys.map((k) => () => http.get(`/admin/config/${k}`).catch(() => null)))
        return keys.reduce((acc, k, i) => (vals[i] ? { ...acc, [k]: vals[i].value } : acc), {})
      }),
    ])
  }

  // ---------- 家长 ----------
  if (role === 'PARENT' || isAdmin) {
    await Promise.all([
      grab('parentOverview', async () => {
        const r = await http.get('/parent/overview')
        return {
          children: M.asList(r.children).map((c) => ({ ...M.mapChildRow(c, ctx) })),
          counters: r.counters || {},
        }
      }),
      grab('parentChildren', async () => {
        const r = await http.get('/parent/children', PAGE)
        return M.asList(r).map((c) => M.mapChildRow(c, ctx))
      }),
    ])
    const children = (patch.parentChildren || patch.parentOverview?.children || [])
    await Promise.all([
      grab('childSnapshots', async () => {
        const per = await allSettled(children.map((c) => () => http.get(`/parent/children/${c.rid}/overview`).catch(() => null)))
        return children.reduce((acc, c, i) => {
          if (per[i]) acc[c.rid] = M.mapStudentSnapshot(per[i], ctx, { studentId: c.childId, rid: c.rid, name: c.name, className: c.className })
          return acc
        }, {})
      }),
      grab('childReviewProgress', async () => {
        const per = await allSettled(children.map((c) => () => http.get(`/parent/children/${c.rid}/review-progress`).catch(() => null)))
        return children.reduce((acc, c, i) => {
          if (per[i]) acc[c.rid] = M.mapReviewProgress(per[i], { ...ctx, childId: c.childId })
          return acc
        }, {})
      }),
      grab('childHomework', async () => {
        const per = await allSettled(children.map((c) => () => http.get(`/parent/children/${c.rid}/homework`, PAGE).catch(() => null)))
        return children.reduce((acc, c, i) => {
          if (per[i]) acc[c.rid] = M.mapChildHomework(per[i], ctx)
          return acc
        }, {})
      }),
    ])
  }

  return { patch, misses }
}
