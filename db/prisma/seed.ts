/**
 * 种子脚本（ENG-001 §3.7 第 4 条）：只经本脚本写入初始数据，禁止手工改库。
 * 播种内容：受保护超管、九科系统标签树、app_configs 默认键、三套默认 Prompt，
 *          以及（可选）演示账号、示例错题数据、协同域（班级/作业/提交/家长绑定）演示数据。
 *
 * 全部按自然键 upsert/find-then-create，可在已有现网数据上增量执行（跑两次结果一致）。
 *
 * 运行：npm run db:seed
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || "admin@localhost").toLowerCase();
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "";
if (!ADMIN_PASSWORD) throw new Error("Set SEED_ADMIN_PASSWORD before seeding");
const WITH_DEMO = (process.env.SEED_DEMO || "false") !== "false";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "";
if (WITH_DEMO && !DEMO_PASSWORD) throw new Error("Set SEED_DEMO_PASSWORD for demo users");

/** 九科系统标签树：学科 → 知识点子节点 */
const SUBJECT_TREE: Record<string, { name: string; children: string[] }> = {
  MATH: { name: "数学", children: ["二次函数", "图象与性质", "区间最值", "函数单调性", "奇偶性"] },
  ENGLISH: { name: "英语", children: ["定语从句", "阅读理解", "完形填空", "时态语态"] },
  CHINESE: { name: "语文", children: ["文言实词", "现代文阅读", "作文素材"] },
  PHYSICS: { name: "物理", children: ["受力分析", "牛顿定律", "运动学", "电学基础"] },
  CHEMISTRY: { name: "化学", children: ["化学方程式", "物质结构", "溶液与浓度"] },
  BIOLOGY: { name: "生物", children: ["细胞结构", "遗传规律", "新陈代谢"] },
  HISTORY: { name: "历史", children: ["近代史", "世界史", "史料分析"] },
  GEOGRAPHY: { name: "地理", children: ["自然地理", "人文地理", "地图判读"] },
  POLITICS: { name: "政治", children: ["经济生活", "政治生活", "哲学原理"] },
};

/** app_configs 默认键 */
const APP_CONFIGS: { key: string; value: string; description: string }[] = [
  { key: "registration_open", value: "true", description: "是否开放自助注册（false 时注册接口返回 AUTH_REGISTRATION_CLOSED）" },
  { key: "backup_version", value: "aibook-export/v2.1", description: "当前导出/导入数据版本" },
  { key: "max_tags_per_entry", value: "5", description: "单题标签数量上限" },
  { key: "upload_max_mb", value: "20", description: "单文件上传大小上限（MB）" },
  { key: "ai_default_timeout", value: "180", description: "AI 默认超时秒数（整卷 300 秒）" },
  { key: "practice_intervals", value: "1,2,4,7,15,30", description: "艾宾浩斯复习间隔（天）" },
  { key: "cache_retention_days", value: "30", description: "AI 结果缓存保留天数（E120 未显式传 olderThanDays 时按此截止）" },
];

/** 三套默认 Prompt 模板 */
const PROMPTS: { feature: string; name: string; content: string }[] = [
  {
    feature: "GENERAL",
    name: "分析模板",
    content:
      "你是 K12 错题整理助手。请阅读题目图片，输出 JSON：\n" +
      "{stem, answer, analysis, subject, gradeTerm, tagsSuggested, confidence}\n" +
      "subject 取值：MATH|ENGLISH|CHINESE|PHYSICS|CHEMISTRY|BIOLOGY|HISTORY|GEOGRAPHY|POLITICS|GENERAL。\n" +
      "只输出 JSON，不要多余文字。",
  },
  {
    feature: "SHEET",
    name: "整卷讲题模板",
    content:
      "你是整卷拆题助手。请逐题识别题干、答案与解析，输出 JSON 数组，每题包含：\n" +
      "{stem, answer, analysis, subject, questionFrame, handwritingFrame}\n" +
      "questionFrame/handwritingFrame 为归一化坐标 [x, y, w, h]（0~1）。只输出 JSON。",
  },
  {
    feature: "PRACTICE",
    name: "练习生成模板",
    content:
      "你是变式题生成助手。基于给定知识点与难度，生成同知识点的变式题（举一反三），输出 JSON：\n" +
      "{stem, answer, analysis, tagsSuggested, difficulty}\n" +
      "difficulty 取值：EASY|MEDIUM|HARD|CHALLENGE。只输出 JSON。",
  },
];

const ZHIPU_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";
const AI_CONFIGS: { feature: string; model: string; timeout: number }[] = [
  { feature: "GENERAL", model: "glm-4v-plus-0111", timeout: 180 },
  { feature: "SHEET", model: "glm-4v-plus-0111", timeout: 300 },
  { feature: "OCR", model: "glm-4v-plus-0111", timeout: 180 },
  { feature: "PRACTICE", model: "glm-5.3-flash", timeout: 180 },
];

async function seedAdmin() {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: {},
    create: {
      email: ADMIN_EMAIL,
      passwordHash,
      name: "系统管理员",
      role: "ADMIN",
      language: "ZH",
      isActive: true,
      // 受保护超管首次登录需改密（对应 AUTH_MUST_CHANGE_PASSWORD / 428）
      mustChangePassword: true,
    },
  });
  console.log(`  ✓ 超管：${admin.email}（角色 ${admin.role}，首登需改密）`);
  return admin;
}

async function seedSystemTags() {
  let created = 0;
  for (const [subject, node] of Object.entries(SUBJECT_TREE)) {
    let parent = await prisma.tag.findFirst({
      where: { userId: null, parentId: null, name: node.name, scope: "SYSTEM" },
    });
    if (!parent) {
      parent = await prisma.tag.create({
        data: { userId: null, parentId: null, name: node.name, scope: "SYSTEM", subject, sortOrder: 0 },
      });
      created += 1;
    }
    let order = 0;
    for (const childName of node.children) {
      const exists = await prisma.tag.findFirst({ where: { userId: null, parentId: parent.id, name: childName } });
      if (!exists) {
        await prisma.tag.create({
          data: { userId: null, parentId: parent.id, name: childName, scope: "SYSTEM", subject, sortOrder: order },
        });
        created += 1;
      }
      order += 1;
    }
  }
  console.log(`  ✓ 系统标签树：9 个学科根节点（新增 ${created} 个节点）`);
}

async function seedAppConfigs() {
  for (const cfg of APP_CONFIGS) {
    await prisma.appConfig.upsert({
      where: { key: cfg.key },
      update: { description: cfg.description },
      create: cfg,
    });
  }
  console.log(`  ✓ 系统配置：${APP_CONFIGS.length} 个默认键`);
}

async function seedPrompts() {
  for (const p of PROMPTS) {
    await prisma.promptTemplate.upsert({
      where: { feature_name: { feature: p.feature, name: p.name } },
      update: {},
      create: p,
    });
  }
  console.log(`  ✓ 提示词模板：${PROMPTS.length} 套默认模板`);
}

async function seedAiConfigs() {
  for (const cfg of AI_CONFIGS) {
    await prisma.aiConfig.upsert({
      where: { feature: cfg.feature },
      update: {}, // 不覆盖管理员后续在后台的改动；仅首次播种写入开发默认配置
      create: {
        feature: cfg.feature,
        provider: "openai",
        endpoint: ZHIPU_ENDPOINT,
        model: cfg.model,
        encryptedApiKey: null,
        timeout: cfg.timeout,
        isActive: false,
      },
    });
  }
  console.log(`  ✓ AI 配置：${AI_CONFIGS.length} 个用途（默认关闭，请自行配置）`);
}

function daysFromNow(d: number) {
  const t = new Date();
  t.setDate(t.getDate() + d);
  return t;
}

async function seedDemo() {
  const existing = await prisma.notebook.findFirst({ where: { user: { email: "student@example.com" } } });
  if (existing) {
    console.log("  · 演示数据已存在，跳过");
    return;
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const student = await prisma.user.upsert({
    where: { email: "student@example.com" },
    update: {},
    create: {
      email: "student@example.com", passwordHash, name: "林同学", role: "USER",
      stage: "SENIOR", enrollYear: 2026, language: "ZH",
    },
  });
  await prisma.user.upsert({
    where: { email: "teacher@example.com" },
    update: {},
    create: { email: "teacher@example.com", passwordHash, name: "陈老师", role: "TEACHER", language: "ZH" },
  });

  const notebook = await prisma.notebook.create({
    data: { userId: student.id, name: "数学 · 高一函数", description: "函数、方程、图象" },
  });

  // 挂到系统数学标签上
  const mathRoot = await prisma.tag.findFirst({ where: { userId: null, name: "数学", scope: "SYSTEM" } });
  const mathChildren = mathRoot
    ? await prisma.tag.findMany({ where: { parentId: mathRoot.id } })
    : [];
  const tagByName = (n: string) => mathChildren.find((t) => t.name === n);

  const entriesSeed = [
    { stem: "已知函数 f(x) = x² − 4x + 3，求图象与 x 轴的交点，并求在区间 [0, 3] 上的最小值。",
      answer: "交点：(1, 0)、(3, 0)；区间最小值：−1。",
      analysis: "配方得 f(x) = (x−2)²−1。令 f(x)=0 解得 x=1 或 3；顶点 x=2 落在 [0,3] 内，故最小值在 x=2 处取得。",
      note: "先判断顶点是否在给定区间内，再比较端点值。",
      mastery: "REVIEWING", errorStatus: "WRONG", next: 0, tags: ["二次函数", "区间最值"] },
    { stem: "二次函数的对称轴与最值：如何使用配方法求解？",
      answer: "化为 f(x)=a(x−h)²+k，对称轴 x=h，最值为 k（按开口方向取最大或最小）。",
      analysis: "配方法核心是凑完全平方，注意二次项系数的处理。",
      mastery: "NEW", errorStatus: "UNANSWERED", next: 0, tags: ["二次函数"] },
    { stem: "求函数 f(x) = x² − 6x + 5 在区间 [0, 4] 上的最小值。",
      answer: "−4。",
      analysis: "配方得 (x−3)²−4，顶点 x=3 在 [0,4] 内，故最小值 −4。",
      mastery: "MASTERED", errorStatus: "WRONG", next: 7, tags: ["区间最值"] },
    { stem: "判断函数 f(x) = x³ 的奇偶性并说明理由。",
      answer: "奇函数。", analysis: "f(−x) = −x³ = −f(x)，故为奇函数。",
      mastery: "REVIEWING", errorStatus: "WRONG", next: 1, tags: ["奇偶性"] },
    { stem: "写出函数 y = |x − 1| 的单调区间。",
      answer: "在 (−∞, 1] 上单调递减，在 [1, +∞) 上单调递增。",
      analysis: "分 x ≥ 1 与 x < 1 两段去绝对值讨论。",
      mastery: "NEW", errorStatus: "UNANSWERED", next: 0, tags: ["函数单调性"] },
    { stem: "已知 f(x) = x² + bx + c 的图象经过 (1, 0) 与 (3, 0)，求 b、c。",
      answer: "b = −4，c = 3。", analysis: "由两根 1、3 得 (x−1)(x−3) = x² − 4x + 3。",
      mastery: "REVIEWING", errorStatus: "WRONG", next: 2, tags: ["二次函数"] },
  ];

  for (const item of entriesSeed) {
    const entry = await prisma.wrongEntry.create({
      data: {
        userId: student.id,
        notebookId: notebook.id,
        subject: "MATH",
        gradeTerm: "高一上",
        paperLevel: "A 卷",
        errorStatus: item.errorStatus,
        mastery: item.mastery,
        reviewStage: item.mastery === "MASTERED" ? 6 : item.mastery === "REVIEWING" ? 2 : 0,
        nextReviewAt: daysFromNow(item.next),
        masteredAt: item.mastery === "MASTERED" ? new Date() : null,
        stem: item.stem,
        answer: item.answer,
        analysis: item.analysis,
        note: item.note ?? null,
        source: "SCREENSHOT",
      },
    });
    for (const tName of item.tags) {
      const tag = tagByName(tName);
      if (!tag) continue;
      await prisma.entryTag.create({ data: { userId: student.id, entryId: entry.id, tagId: tag.id } });
      await prisma.tag.update({ where: { id: tag.id }, data: { entryCount: { increment: 1 } } });
    }
  }
  await prisma.notebook.update({ where: { id: notebook.id }, data: { entryCount: entriesSeed.length } });

  // 练习记录（四档难度、含正确/错误）
  const practiceSeed = [
    { difficulty: "EASY", result: "CORRECT", stem: "求 f(x)=x²−2x+1 的对称轴。" },
    { difficulty: "MEDIUM", result: "CORRECT", stem: "求 f(x)=x²−4x+3 在 [0,3] 上的最小值。" },
    { difficulty: "MEDIUM", result: "WRONG", stem: "求 f(x)=x²−6x+5 在 [0,4] 上的最小值。" },
    { difficulty: "HARD", result: "WRONG", stem: "已知两根求二次函数解析式并求最值。" },
    { difficulty: "CHALLENGE", result: "CORRECT", stem: "含绝对值的分段函数单调区间讨论。" },
  ];
  for (const p of practiceSeed) {
    await prisma.practiceRecord.create({
      data: {
        userId: student.id,
        subject: "MATH",
        difficulty: p.difficulty,
        stem: p.stem,
        referenceAnswer: "（参考答案见解析）",
        result: p.result,
        isCorrect: p.result === "CORRECT",
        answeredAt: daysFromNow(-1),
        judgedAt: daysFromNow(-1),
      },
    });
  }

  // 复习流水
  const reviewing = await prisma.wrongEntry.findMany({
    where: { userId: student.id, mastery: "REVIEWING" },
  });
  for (const e of reviewing) {
    await prisma.reviewLog.create({
      data: {
        userId: student.id, entryId: e.id, reviewStage: e.reviewStage,
        result: "CORRECT", nextReviewAt: e.nextReviewAt, reviewedAt: daysFromNow(-1),
      },
    });
  }

  console.log(`  ✓ 演示数据：学生/教师账号、1 本错题本、${entriesSeed.length} 道错题、5 条练习、${reviewing.length} 条复习流水`);
}

/** ===== 协同域演示数据（V2.2 §6 解冻后支撑 E81–E114） ===== */
const CLASS_CODE = "482157";
const CLASSROOM_STUDENTS = [
  { email: "zhou@example.com", name: "周同学" },
  { email: "wu@example.com", name: "吴同学" },
];

async function seedCollab() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const student = await prisma.user.findUnique({ where: { email: "student@example.com" } });
  if (!student) {
    console.log("  · 协同演示数据跳过（演示学生不存在，请先播种演示数据）");
    return;
  }

  const teacher = await prisma.user.upsert({
    where: { email: "teacher@example.com" },
    // 协同域入口判定依赖全局 role（ENG-002 §4.1：全局 role 定入口，关系表定数据范围）
    update: { role: "TEACHER" },
    create: { email: "teacher@example.com", passwordHash, name: "陈老师", role: "TEACHER", language: "ZH" },
  });
  const roster = [student, ...(await Promise.all(
    CLASSROOM_STUDENTS.map((s) =>
      prisma.user.upsert({
        where: { email: s.email },
        update: {},
        create: { email: s.email, passwordHash, name: s.name, role: "USER", stage: "SENIOR", language: "ZH" },
      })
    )
  ))];

  const cls = await prisma.class.upsert({
    where: { code: CLASS_CODE },
    update: { teacherId: teacher.id },
    create: {
      teacherId: teacher.id, name: "高一(3)班 · 数学", code: CLASS_CODE,
      subject: "MATH", grade: "高一", stage: "SENIOR", status: "ACTIVE",
    },
  });
  let members = 0;
  const addMember = async (userId: string, role: string) => {
    const exists = await prisma.classMember.findUnique({ where: { classId_userId: { classId: cls.id, userId } } });
    if (exists) return;
    await prisma.classMember.create({ data: { classId: cls.id, userId, role } });
    members += 1;
  };
  await addMember(teacher.id, "TEACHER");
  for (const s of roster) await addMember(s.id, "STUDENT");

  const entries = await prisma.wrongEntry.findMany({
    where: { userId: student.id, subject: "MATH" },
    orderBy: { createdAt: "asc" },
  });

  type AssignmentData = {
    createdBy: string; title: string; subject: string; description: string; requirement: string;
    deadline: Date; deadlineTime: string; allowResubmit: boolean; status: string;
  };
  const upsertAssignment = async (data: AssignmentData) => {
    const found = await prisma.assignment.findFirst({ where: { createdBy: teacher.id, title: data.title } });
    // 幂等重跑时只对齐 status（演示路径需要逾期作业保持可提交），不覆盖用户改过的截止时间与标题
    if (found) {
      if (found.status !== data.status) return prisma.assignment.update({ where: { id: found.id }, data: { status: data.status } });
      return found;
    }
    return prisma.assignment.create({ data });
  };
  const linkClass = async (assignmentId: string) => {
    const exists = await prisma.assignmentClass.findUnique({
      where: { assignmentId_classId: { assignmentId, classId: cls.id } },
    });
    if (!exists) await prisma.assignmentClass.create({ data: { assignmentId, classId: cls.id } });
  };
  const addQuestions = async (assignmentId: string, items: typeof entries) => {
    let order = 0;
    for (const e of items) {
      order += 1;
      const exists = await prisma.assignmentQuestion.findFirst({ where: { assignmentId, orderNo: order } });
      if (exists) continue;
      await prisma.assignmentQuestion.create({
        data: { assignmentId, sourceEntryId: e.id, orderNo: order, text: e.stem },
      });
    }
  };

  const ongoing = await upsertAssignment({
    createdBy: teacher.id, title: "二次函数区间最值 · 课后练习", subject: "MATH",
    description: "完成 3 道区间最值题，写出配方过程。", requirement: "需呈现配方、对称轴判定与端点比较三步。",
    deadline: daysFromNow(2), deadlineTime: "23:59", allowResubmit: true, status: "PUBLISHED",
  });
  await linkClass(ongoing.id);
  await addQuestions(ongoing.id, entries.slice(0, 3));

  // 逾期作业保持 PUBLISHED：清单 78 的迟交提交路径需要能真实走通（附录 A 第 6 步）
  const overdue = await upsertAssignment({
    createdBy: teacher.id, title: "奇偶性与单调性 · 单元过关", subject: "MATH",
    description: "2 道性质判断题。", requirement: "说明判定依据。",
    deadline: daysFromNow(-3), deadlineTime: "23:59", allowResubmit: false, status: "PUBLISHED",
  });
  await linkClass(overdue.id);
  await addQuestions(overdue.id, entries.slice(3, 5));

  const submissions = [
    { assignmentId: ongoing.id, studentId: roster[0].id, status: "SUBMITTED", text: "f(x)=(x−2)²−1，最小值 −1。", isLate: false, submittedAt: daysFromNow(-1), score: null, teacherComment: null, gradedAt: null },
    { assignmentId: ongoing.id, studentId: roster[1].id, status: "GRADED", text: "配方后顶点 x=2 在区间内，最小值 −1。", isLate: false, submittedAt: daysFromNow(-2), score: 92, teacherComment: "步骤完整，注意端点值的书写规范。", gradedAt: daysFromNow(-1) },
    { assignmentId: overdue.id, studentId: roster[0].id, status: "GRADED", text: "f(−x)=−x³=−f(x)，奇函数。", isLate: true, submittedAt: daysFromNow(-2), score: 85, teacherComment: "结论正确，提交晚了 1 天。", gradedAt: daysFromNow(-1) },
    { assignmentId: overdue.id, studentId: roster[1].id, status: "GRADED", text: "递减 (−∞,1]，递增 [1,+∞)。", isLate: false, submittedAt: daysFromNow(-4), score: 100, teacherComment: "满分。", gradedAt: daysFromNow(-3) },
    { assignmentId: overdue.id, studentId: roster[2].id, status: "GRADED", text: "只写了结论。", isLate: false, submittedAt: daysFromNow(-3), score: 78, teacherComment: "缺少分段讨论过程。", gradedAt: daysFromNow(-2) },
  ];
  for (const s of submissions) {
    await prisma.assignmentSubmission.upsert({
      where: { assignmentId_studentId: { assignmentId: s.assignmentId, studentId: s.studentId } },
      update: {},
      create: s,
    });
  }

  const parent = await prisma.user.upsert({
    where: { email: "parent@example.com" },
    update: { role: "PARENT" },
    create: { email: "parent@example.com", passwordHash, name: "林妈妈", role: "PARENT", language: "ZH" },
  });
  const pendingParent = await prisma.user.upsert({
    where: { email: "aunt@example.com" },
    update: { role: "PARENT" },
    create: { email: "aunt@example.com", passwordHash, name: "林小姨", role: "PARENT", language: "ZH" },
  });
  const addBinding = async (parentId: string, parentName: string, status: string) => {
    const exists = await prisma.parentBinding.findFirst({
      where: { parentId, studentId: student.id, status: { notIn: ["REVOKED", "REJECTED"] } },
    });
    if (exists) return;
    await prisma.parentBinding.create({
      data: {
        parentId, studentId: student.id, parentName, status,
        requestedAt: daysFromNow(status === "CONFIRMED" ? -5 : -1),
        confirmedAt: status === "CONFIRMED" ? daysFromNow(-4) : null,
      },
    });
  };
  await addBinding(parent.id, parent.name, "CONFIRMED");
  await addBinding(pendingParent.id, pendingParent.name, "PENDING");

  console.log(
    `  ✓ 协同演示：班级 ${cls.name}（码 ${cls.code}，成员 +${members}）、` +
    `作业 2 份（进行中/已截止）、提交 ${submissions.length} 条、家长绑定 2 条（1 确认 / 1 待确认）`
  );
}

async function main() {
  console.log("开始播种数据库…");
  await seedAdmin();
  await seedSystemTags();
  await seedAppConfigs();
  await seedPrompts();
  await seedAiConfigs();
  if (WITH_DEMO) {
    await seedDemo();
    await seedCollab();
  } else console.log("  · SEED_DEMO=false，跳过演示数据");
  console.log("播种完成。");
}

main()
  .catch((e) => {
    console.error("播种失败：", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
