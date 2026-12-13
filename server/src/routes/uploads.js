// 通用图片上传（ENG-002 E09）：multipart/form-data，字段名 file，≤20MB
const express = require('express')
const multer = require('multer')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const config = require('../config')
const prisma = require('../prisma')
const { ok, errors } = require('../utils/response')

const router = express.Router()

fs.mkdirSync(config.UPLOAD_DIR, { recursive: true })

/** 落盘文件 → 浏览器可读的鉴权 URL（原 /uploads 静态目录已下线） */
function imageUrl(filePath) {
  return `/api/uploads/${path.basename(filePath)}`
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, config.UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.png'
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`)
    },
  }),
  limits: { fileSize: config.MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (!config.ALLOWED_MIME.includes(file.mimetype)) {
      cb(errors.validation('仅支持 jpg/png/webp 图片', { field: 'file', allowed: config.ALLOWED_MIME }))
      return
    }
    cb(null, true)
  },
})

// E09 POST /api/uploads
router.post('/', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw errors.validation('缺少文件字段 file', { field: 'file' })
    const buf = fs.readFileSync(req.file.path)
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex')

    const image = await prisma.entryImage.create({
      data: {
        userId: req.user.id,
        kind: 'ORIGINAL',
        imagePath: req.file.path,
        sha256,
      },
    })

    ok(res, { imageId: image.id, sha256, url: imageUrl(req.file.path) }, 201)
  } catch (e) {
    next(e)
  }
})

// E09 GET /api/uploads/{filename} —— 上传图片的属主鉴权读取。
// 原 /uploads 静态挂载已下线（TC-507 / LQR-10）：未登录或非属主拼 URL 一律 404，不再泄露他人原图。
router.get('/:filename', async (req, res, next) => {
  try {
    const name = String(req.params.filename || '')
    if (!name || name !== path.basename(name) || name.includes('..')) throw errors.notFound('图片不存在')
    const full = path.resolve(config.UPLOAD_DIR, name)
    // 属主判定：错题图（entry_images）或作业作答图（submission_images）本人
    const owned =
      (await prisma.entryImage.findFirst({ where: { userId: req.user.id, imagePath: { endsWith: name } }, select: { id: true } })) ||
      (await prisma.submissionImage.findFirst({
        where: { storageKey: { endsWith: name }, submission: { studentId: req.user.id } },
        select: { id: true },
      }))
    if (!owned || !fs.existsSync(full)) throw errors.notFound('图片不存在')
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.sendFile(full)
  } catch (e) {
    next(e)
  }
})

// multer 错误 → 交由全局 errorHandler（ApiError 实例已被正确识别）
router.use((err, req, res, next) => {
  next(err)
})

module.exports = router
