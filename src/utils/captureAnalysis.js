import store from '../store'

/**
 * 单题录入的分析步骤（E09 上传 → E25 分析）
 * 桌面 D10 与移动端 M03 共用，避免两处各自拼 AI 结果形状。
 */
export async function analyzeCapture(imageData, { fileName = 'capture.jpg', force = false } = {}) {
  const uploaded = await store.uploadImage(imageData, { fileName })
  const r = await store.analyzeImage(uploaded.imageId, { force })
  return {
    imageId: uploaded.imageId,
    imageUrl: uploaded.url,
    aiResult: {
      subject: r.subject,
      title: String(r.stem || '').split('\n')[0],
      question: r.stem,
      answer: r.answer,
      analysis: r.analysis,
      tags: r.tagsSuggested || [],
      gradeTerm: r.gradeTerm,
      confidence: r.confidence,
      cached: !!r.cached,
      provider: store.getAIConfig().provider,
    },
  }
}
