import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useRole, ROLE_HOME } from '../../context/RoleContext'
// 设计稿样式通过 ?raw 注入：挂载时插入 <style>、卸载时移除，
// 避免设计稿内的全局规则（button/a/body 等）泄漏到其它页面。
import loginCss from './login-bluewhite.css?raw'
import heroPhoto from '../../../desk.webp'

/**
 * D02 登录页 · 蓝白光影版
 * 完整还原设计稿的布局、光影、动效与辅助弹窗，并接入真实登录接口。
 * - 邮箱/密码校验，登录失败由后端速率限制（429）
 * - 登录成功按角色跳转，支持 redirect 回跳
 * - 首次登录强制改密（428）→ /change-password
 * - 「创建新账号」跳转真实注册路由 /register
 * - 背景图透明度、动效开关、记住邮箱均本地持久化
 */

const REMEMBER_KEY = 'ai-notebook-remember-email'
const OPACITY_KEY = 'ai-notebook-bg-opacity'
const MOTION_KEY = 'ai-notebook-bg-motion'

// 演示账号（点击身份自动填入）
const DEMO_ACCOUNTS = {
  student: { email: 'student@example.com', password: '', label: '学生' },
  teacher: { email: 'teacher@example.com', password: '', label: '教师' },
  admin: { email: 'admin@localhost', password: '', label: '管理员' },
}

// 学习助手预设问答
const ASSISTANT_ANSWERS = {
  intro:
    'AI 错题本帮助你整理错题、记录错误原因，并围绕薄弱知识点进行练习和复习。先把每一次错误看清楚，再一步步掌握它。',
  record:
    '进入学习空间后，选择错题本并录入题目。AI 整理后记得人工核对题干、答案和解析，再补充知识点与错误原因。',
  review:
    '整理后的错题可按知识点回顾，结合复习计划反复练习。复习时记录掌握情况，把注意力留给还不熟悉的内容。',
}

// 设计稿图标精灵内的全部 symbol（原样保留）
function IconSprite() {
  return (
    <svg className="icon-sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <symbol id="i-book" viewBox="0 0 24 24">
          <path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Z" />
          <path d="M12 5v15M6 8h3M6 11h3M15 8h3M15 11h3" />
        </symbol>
        <symbol id="i-spark" viewBox="0 0 24 24">
          <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 3v4M18 5h4" />
        </symbol>
        <symbol id="i-mail" viewBox="0 0 24 24">
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m3 7 9 6 9-6" />
        </symbol>
        <symbol id="i-lock" viewBox="0 0 24 24">
          <rect x="5" y="10" width="14" height="11" rx="3" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2" />
        </symbol>
        <symbol id="i-eye" viewBox="0 0 24 24">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </symbol>
        <symbol id="i-eye-off" viewBox="0 0 24 24">
          <path d="m3 3 18 18M9 5.4A11 11 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3 3.6M6 6.3A21 21 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5-1.1M10 10a3 3 0 0 0 4 4" />
        </symbol>
        <symbol id="i-arrow" viewBox="0 0 24 24">
          <path d="M5 12h14m-6-6 6 6-6 6" />
        </symbol>
        <symbol id="i-up-right" viewBox="0 0 24 24">
          <path d="M6 18 18 6M6 6h12v12" />
        </symbol>
        <symbol id="i-shield" viewBox="0 0 24 24">
          <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" />
          <path d="m8 12 3 3 5-6" />
        </symbol>
        <symbol id="i-check" viewBox="0 0 24 24">
          <path d="m5 12 4 4L19 6" />
        </symbol>
        <symbol id="i-note" viewBox="0 0 24 24">
          <rect x="5" y="3" width="15" height="18" rx="3" />
          <path d="M3 7h4M3 12h4M3 17h4M11 8h5M11 12h5M11 16h3" />
        </symbol>
        <symbol id="i-chart" viewBox="0 0 24 24">
          <path d="M4 4v16h16M8 15l4-5 4 2 4-7" />
        </symbol>
        <symbol id="i-cap" viewBox="0 0 24 24">
          <path d="m2 9 10-5 10 5-10 5L2 9ZM6 11v6c4 3 8 3 12 0v-6M22 9v7" />
        </symbol>
        <symbol id="i-teacher" viewBox="0 0 24 24">
          <path d="M10 4h11v12H10M13 8h4M13 11h3M15 16v4M12 20h6M3 21v-5a3 3 0 0 1 6 0v5" />
          <circle cx="6" cy="8" r="3" />
        </symbol>
        <symbol id="i-pause" viewBox="0 0 24 24">
          <path d="M8 5v14M16 5v14" strokeWidth="3" />
        </symbol>
        <symbol id="i-play" viewBox="0 0 24 24">
          <path d="m8 5 11 7-11 7V5Z" />
        </symbol>
        <symbol id="i-settings" viewBox="0 0 24 24">
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </symbol>
        <symbol id="i-x" viewBox="0 0 24 24">
          <path d="m6 6 12 12M6 18 18 6" />
        </symbol>
        <symbol id="i-user" viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
        </symbol>
      </defs>
    </svg>
  )
}

// 统一的图标使用组件：<use href="#i-xxx">
function Icon({ id, style }) {
  return (
    <svg className="icon" style={style} aria-hidden="true">
      <use href={`#${id}`} />
    </svg>
  )
}

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isAuthenticated, role, user } = useRole()

  // —— 表单状态 ——
  const [email, setEmail] = useState(() => {
    try { return localStorage.getItem(REMEMBER_KEY) || '' } catch { return '' }
  })
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [capsOn, setCapsOn] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [activeRole, setActiveRole] = useState(null)
  const [demoHint, setDemoHint] = useState('点击身份自动填写演示账号')

  // —— 场景工具状态 ——
  const [motionOn, setMotionOn] = useState(true)
  const [opacity, setOpacity] = useState(() => {
    const v = Number(localStorage.getItem(OPACITY_KEY))
    return v >= 25 && v <= 100 ? v : 93
  })
  const [settingsOpen, setSettingsOpen] = useState(false)

  // —— 辅助面板 ——
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantMessage, setAssistantMessage] = useState(
    '把错题整理好，是学会它的第一步。你想先了解哪一部分？',
  )
  const [toastMsg, setToastMsg] = useState(null)
  const [recoverEmail, setRecoverEmail] = useState('')

  const heroRef = useRef(null)
  const aboutRef = useRef(null)
  const forgotRef = useRef(null)
  const toastTimer = useRef(0)

  // 已登录则跳转（首登强制改密 → /change-password）
  useEffect(() => {
    if (isAuthenticated) {
      if (user?.mustChangePassword) {
        navigate('/change-password', { replace: true })
        return
      }
      const from = location.state?.from || ROLE_HOME[role]
      navigate(from, { replace: true })
    }
  }, [isAuthenticated, role, user, location, navigate])

  // 注入设计稿样式
  useEffect(() => {
    const styleEl = document.createElement('style')
    styleEl.setAttribute('data-login-bluewhite', '')
    styleEl.textContent = loginCss
    document.head.appendChild(styleEl)
    return () => styleEl.remove()
  }, [])

  // 初始化动效开关（遵循系统「减少动态效果」）
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const saved = localStorage.getItem(MOTION_KEY)
    setMotionOn(!reduced && saved !== 'off')
  }, [])

  // 动效开关 → html[data-motion]
  useEffect(() => {
    const root = document.documentElement
    root.dataset.motion = motionOn ? 'on' : 'off'
    return () => { delete root.dataset.motion }
  }, [motionOn])

  // 背景透明度 → --bg-opacity（持久化）
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--bg-opacity', String(opacity / 100))
    try { localStorage.setItem(OPACITY_KEY, String(opacity)) } catch { /* ignore */ }
    return () => root.style.removeProperty('--bg-opacity')
  }, [opacity])

  // 鼠标视差（仅桌面鼠标、宽度 >650）
  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return
    let frame = 0
    const root = document.documentElement
    const onMove = (e) => {
      if (!motionOn || e.pointerType !== 'mouse' || window.innerWidth <= 650) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const rect = hero.getBoundingClientRect()
        root.style.setProperty('--mx', `${((e.clientX - rect.left) / rect.width - 0.5) * -10}px`)
        root.style.setProperty('--my', `${((e.clientY - rect.top) / rect.height - 0.5) * -8}px`)
      })
    }
    const onLeave = () => {
      cancelAnimationFrame(frame)
      root.style.setProperty('--mx', '0px')
      root.style.setProperty('--my', '0px')
    }
    hero.addEventListener('pointermove', onMove)
    hero.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      hero.removeEventListener('pointermove', onMove)
      hero.removeEventListener('pointerleave', onLeave)
      root.style.removeProperty('--mx')
      root.style.removeProperty('--my')
    }
  }, [motionOn])

  // 页面隐藏时暂停背景动效
  useEffect(() => {
    const onVis = () => {
      document
        .querySelectorAll('.hero .particle, .hero .hero-image, .hero .floating-note, .hero .glow')
        .forEach((el) => { el.style.animationPlayState = document.hidden ? 'paused' : '' })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // 点击场景工具/透明度面板之外时收起面板
  useEffect(() => {
    if (!settingsOpen) return
    const onPointerDown = (e) => {
      if (!e.target.closest('.scene-tools') && !e.target.closest('.settings-popover')) {
        setSettingsOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [settingsOpen])

  // Esc 关闭面板与助手
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return
      setSettingsOpen(false)
      setAssistantOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // 卸载时清理弹层状态
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const showToast = (message) => {
    clearTimeout(toastTimer.current)
    setToastMsg(message)
    toastTimer.current = setTimeout(() => setToastMsg(null), 3800)
  }

  const openDialog = (ref, prepare) => {
    setSettingsOpen(false)
    if (prepare) prepare()
    ref.current?.showModal()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return
    setError('')
    if (!email.trim()) { setError('请输入邮箱'); return }
    // BUG-20261018-01：放宽域名校验，允许 admin@localhost 这类本地域名（无点）通过，
    // 否则种子超管无法从登录页登录，登录页「管理端体验」按钮也会连带受影响。
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) { setError('邮箱格式不正确'); return }
    if (!password) { setError('请输入密码'); return }
    if (password.length < 6) { setError('密码长度不能少于 6 位'); return }

    try {
      if (remember) localStorage.setItem(REMEMBER_KEY, email.trim())
      else localStorage.removeItem(REMEMBER_KEY)
    } catch { /* ignore */ }

    setLoading(true)
    const res = await login(email, password)
    setLoading(false)
    if (!res.ok) setError(res.message)
    // 登录成功后由上面的 useEffect 处理跳转
  }

  const handleForgotSubmit = (e) => {
    e.preventDefault()
    if (!e.target.reportValidity()) return
    forgotRef.current?.close()
    showToast('请通过注册邮箱联系管理员重置密码。')
  }

  const pickRole = (key) => {
    const acc = DEMO_ACCOUNTS[key]
    setEmail(acc.email)
    setPassword(acc.password)
    setActiveRole(key)
    setDemoHint(`${acc.email} · 请输入本机配置的密码`)
    setError('')
    setShowPassword(false)
  }

  const onCredentialChange = () => {
    if (activeRole) setActiveRole(null)
    if (error) setError('')
    if (demoHint !== '点击身份自动填写演示账号') setDemoHint('点击身份自动填写演示账号')
  }

  return (
    <>
      <IconSprite />

      <main className="app">
        {/* ===== 左侧光影展示区 ===== */}
        <section className="hero" aria-label="AI 错题本介绍" ref={heroRef}>
          <div className="hero-image-wrap" aria-hidden="true">
            <img className="hero-image" src={heroPhoto} alt="" />
          </div>
          <div className="hero-shade" aria-hidden="true" />
          <div className="glow glow-one" aria-hidden="true" />
          <div className="glow glow-two" aria-hidden="true" />
          <div className="particles" aria-hidden="true">
            {Array.from({ length: 15 }).map((_, i) => (
              <span
                key={i}
                className="particle"
                style={{
                  '--x': `${(i * 37 + 12) % 94}%`,
                  '--y': `${(i * 23 + 8) % 92}%`,
                  '--duration': `${9 + (i % 6)}s`,
                  '--delay': `-${i * 0.9}s`,
                }}
              />
            ))}
          </div>

          <div className="brand">
            <div className="brand-mark"><Icon id="i-book" /></div>
            <div>
              <div className="brand-name">AI 错题本</div>
              <div className="brand-caption">LEARN. REFLECT. GROW.</div>
            </div>
          </div>

          <div className="hero-copy">
            <div className="eyebrow">在这里，慢慢变好</div>
            <h2>
              <span className="title-line" style={{ color: 'inherit' }}>把每一次错题，</span>
              <br className="desktop-break" />
              <span className="title-line">变成下一次进步。</span>
            </h2>
            <p className="hero-description">给思考一点时间，给进步一个安静的空间。</p>
            <div className="hero-tags">
              <span><Icon id="i-spark" />AI 智能整理</span>
              <span><Icon id="i-note" />针对性练习</span>
              <span><Icon id="i-chart" />科学复习</span>
            </div>
          </div>

          <div className="floating-note" aria-label="错题卡示例：高一数学，函数与方程">
            <div className="note-check"><Icon id="i-check" /></div>
            <div className="note-header">
              <span><Icon id="i-note" />高一数学 · 函数与方程</span>
              <span className="note-state">整理完成</span>
            </div>
            <div className="note-formula">f(x) = x<sup>2</sup> − 4x + 3</div>
            <div className="note-bottom">
              <span className="note-pill">二次函数</span>
              <span><Icon id="i-spark" />从「做错」到「掌握」</span>
            </div>
          </div>

          <div className="hero-bottom">
            <div className="hero-bottom-copy">
              <strong>每一个小进步，都值得被看见。</strong>
              <span className="small-line">你的专属学习伙伴，陪你慢慢变好。</span>
            </div>
            <div className="scene-tools">
              <button
                className="scene-button"
                type="button"
                title={motionOn ? '暂停背景动效' : '播放背景动效'}
                aria-label={motionOn ? '暂停背景动效' : '播放背景动效'}
                aria-pressed={!motionOn}
                onClick={() => setMotionOn((v) => !v)}
              >
                <Icon id={motionOn ? 'i-pause' : 'i-play'} />
              </button>
              <button
                className="scene-button"
                type="button"
                title="调整背景透明度"
                aria-label="调整背景透明度"
                aria-expanded={settingsOpen}
                aria-controls="sceneSettings"
                onClick={() => setSettingsOpen((v) => !v)}
              >
                <Icon id="i-settings" />
              </button>
            </div>
            <div className="settings-popover" id="sceneSettings" hidden={!settingsOpen}>
              <label className="settings-label" htmlFor="opacityRange">
                背景图片透明度 <output id="opacityValue" htmlFor="opacityRange">{opacity}%</output>
              </label>
              <input
                id="opacityRange"
                type="range"
                min="25"
                max="100"
                step="1"
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
              />
              <p className="settings-hint">数值越低，背景图越淡。设置会保存在当前浏览器。</p>
            </div>
          </div>
        </section>

        {/* ===== 右侧登录面板 ===== */}
        <section className="auth-panel" aria-labelledby="loginTitle">
          <div className="auth-top">
            <span className="private"><Icon id="i-shield" />专注学习 · 安心记录</span>
            <button className="text-button about-link" type="button" onClick={() => openDialog(aboutRef)}>
              了解 AI 错题本<Icon id="i-up-right" />
            </button>
          </div>

          <div className="auth-main">
            <div className="welcome-icon"><Icon id="i-book" /></div>
            <h1 id="loginTitle">欢迎回来</h1>
            <p className="auth-description">登录你的学习空间，继续积累每一点进步。</p>

            <form id="loginForm" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="email">邮箱</label>
                <div className="input-wrap">
                  <Icon id="i-mail" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    inputMode="email"
                    placeholder="输入你的邮箱"
                    required
                    maxLength={254}
                    spellCheck="false"
                    autoCapitalize="none"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); onCredentialChange() }}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="password">密码</label>
                <div className="input-wrap">
                  <Icon id="i-lock" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="输入密码（至少 6 位）"
                    minLength={6}
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); onCredentialChange() }}
                    onKeyUp={(e) => { if (e.getModifierState) setCapsOn(!!e.getModifierState('CapsLock')) }}
                    onBlur={() => setCapsOn(false)}
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <Icon id={showPassword ? 'i-eye-off' : 'i-eye'} />
                  </button>
                </div>
                <div className="caps-warning" id="capsWarning" hidden={!capsOn}>大写锁定已开启</div>
              </div>

              <div className="form-meta">
                <label className="remember">
                  <input
                    type="checkbox"
                    id="remember"
                    checked={remember}
                    onChange={(e) => {
                      setRemember(e.target.checked)
                      if (!e.target.checked) {
                        try { localStorage.removeItem(REMEMBER_KEY) } catch { /* ignore */ }
                      }
                    }}
                  />
                  记住邮箱
                </label>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => openDialog(forgotRef, () => setRecoverEmail(email))}
                >
                  忘记密码？
                </button>
              </div>

              <button type="submit" className="primary" id="loginButton" disabled={loading} aria-busy={loading || undefined}>
                {loading ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>登录中…</span>
                  </>
                ) : (
                  <>
                    <span>登 录</span>
                    <Icon id="i-arrow" />
                  </>
                )}
              </button>
              <p className="form-status" id="formStatus" role="status" aria-live="polite">{error}</p>
            </form>

            <div className="demo-divider">选择一个身份，体验学习空间</div>
            <div className="demo-roles" role="group" aria-label="填入演示账号">
              <button className={`role-button${activeRole === 'student' ? ' active' : ''}`} type="button" aria-pressed={activeRole === 'student'} onClick={() => pickRole('student')}>
                <Icon id="i-cap" />学生体验
              </button>
              <button className={`role-button${activeRole === 'teacher' ? ' active' : ''}`} type="button" aria-pressed={activeRole === 'teacher'} onClick={() => pickRole('teacher')}>
                <Icon id="i-teacher" />教师体验
              </button>
              <button className={`role-button${activeRole === 'admin' ? ' active' : ''}`} type="button" aria-pressed={activeRole === 'admin'} onClick={() => pickRole('admin')}>
                <Icon id="i-shield" />管理端体验
              </button>
            </div>
            <p className="demo-hint" id="demoHint" aria-live="polite">{demoHint}</p>

            <p className="signup">
              还没有账号？
              <button type="button" className="text-button" onClick={() => navigate('/register')}>
                创建新账号
                <Icon id="i-arrow" style={{ width: 12, height: 12, marginLeft: 3 }} />
              </button>
            </p>
          </div>

          <footer className="auth-footer">
            <Icon id="i-lock" />安心登录 · 你的学习数据仅用于个人错题管理
          </footer>
        </section>
      </main>

      {/* ===== 学习助手 ===== */}
      <button
        type="button"
        className="assistant-button"
        aria-label={assistantOpen ? '关闭学习助手' : '打开学习助手'}
        aria-expanded={assistantOpen}
        aria-controls="assistantPanel"
        title="学习助手"
        onClick={() => setAssistantOpen((v) => !v)}
      >
        <svg className="robot" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path d="M20 8V5" stroke="#99a7bc" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20" cy="4" r="2" fill="#b4bfd1" />
          <rect x="7" y="10" width="26" height="24" rx="9" fill="#8c9cb5" />
          <rect x="10" y="13" width="20" height="13" rx="6" fill="#f2f5f9" />
          <rect x="14" y="17" width="3" height="5" rx="1.5" fill="#8190a7" />
          <rect x="23" y="17" width="3" height="5" rx="1.5" fill="#8190a7" />
          <path d="M17 29h6" stroke="#e3e9f3" strokeWidth="2" strokeLinecap="round" />
          <path d="M4 17v7M36 17v7" stroke="#b3becf" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>

      <aside className="assistant-panel" id="assistantPanel" aria-label="学习助手产品导览" hidden={!assistantOpen}>
        <div className="assistant-header">
          <div>
            <strong>你好，我是你的学习助手</strong>
            <span>先认识一下 AI 错题本吧</span>
          </div>
          <button className="close-small" type="button" aria-label="关闭学习助手" onClick={() => setAssistantOpen(false)}>
            <Icon id="i-x" />
          </button>
        </div>
        <div className="assistant-body">
          <p className="assistant-message" aria-live="polite">{assistantMessage}</p>
          <button type="button" className="faq" onClick={() => setAssistantMessage(ASSISTANT_ANSWERS.intro)}>
            这个平台可以帮我做什么？
          </button>
          <button type="button" className="faq" onClick={() => setAssistantMessage(ASSISTANT_ANSWERS.record)}>
            怎样把错题整理进错题本？
          </button>
          <button type="button" className="faq" onClick={() => setAssistantMessage(ASSISTANT_ANSWERS.review)}>
            整理之后，怎样进行复习？
          </button>
        </div>
        <p className="assistant-disclaimer">产品导览 · 预设问答演示</p>
      </aside>

      {/* ===== 关于弹窗 ===== */}
      <dialog
        className="modal"
        id="aboutDialog"
        aria-labelledby="aboutTitle"
        ref={aboutRef}
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      >
        <div className="modal-top">
          <h2 id="aboutTitle">让错题真正变成收获</h2>
          <button type="button" className="close-small" aria-label="关闭" onClick={(e) => e.target.closest('dialog').close()}>
            <Icon id="i-x" />
          </button>
        </div>
        <p>AI 错题本把整理、校对、练习和复习连接起来，让你更清楚地知道哪里还没学会、下一步该练什么。</p>
        <div className="about-steps">
          <div className="about-step"><b>01 · 智能整理</b>录入题目，整理到对应错题本。</div>
          <div className="about-step"><b>02 · 人工校对</b>检查识别内容，补充错误原因。</div>
          <div className="about-step"><b>03 · 针对练习</b>围绕薄弱知识点巩固练习。</div>
          <div className="about-step"><b>04 · 科学复习</b>按计划回顾，记录掌握情况。</div>
        </div>
        <button className="primary" type="button" onClick={(e) => e.target.closest('dialog').close()}>
          开始我的学习
        </button>
      </dialog>

      {/* ===== 找回密码弹窗 ===== */}
      <dialog
        className="modal"
        id="forgotDialog"
        aria-labelledby="forgotTitle"
        ref={forgotRef}
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      >
        <div className="modal-top">
          <h2 id="forgotTitle">找回密码</h2>
          <button type="button" className="close-small" aria-label="关闭" onClick={(e) => e.target.closest('dialog').close()}>
            <Icon id="i-x" />
          </button>
        </div>
        <p>填写你的注册邮箱，我们会指引你完成密码重置。</p>
        <form id="forgotForm" onSubmit={handleForgotSubmit}>
          <div className="field">
            <label htmlFor="recoverEmail">注册邮箱</label>
            <div className="input-wrap">
              <Icon id="i-mail" />
              <input
                id="recoverEmail"
                name="recoverEmail"
                type="email"
                autoComplete="email"
                required
                placeholder="name@example.com"
                maxLength={254}
                value={recoverEmail}
                onChange={(e) => setRecoverEmail(e.target.value)}
              />
            </div>
          </div>
          <button type="submit" className="primary">找回密码</button>
        </form>
        <p style={{ marginBottom: 0, fontSize: 10 }}>如需帮助，请联系系统管理员重置密码。</p>
      </dialog>

      <div className="toast" id="toast" role="status" aria-live="polite" hidden={!toastMsg}>{toastMsg}</div>
    </>
  )
}
