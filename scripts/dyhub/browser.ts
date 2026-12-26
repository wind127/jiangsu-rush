import { join } from 'node:path'
import { chromium, type BrowserContext } from 'playwright-core'
import { validRoom } from '../guard.js'

// A dedicated profile shared by the two modes. No access to the user's
// regular browser, account exports or cookie files. The operator signs in
// directly on Douyin and closes the window when done.
const profile = join(process.cwd(), 'data', 'browser-profile')

export class BrowserManager {
  private context?: BrowserContext
  private starting?: Promise<BrowserContext>
  private loginWindow?: BrowserContext
  private opening = false
  private stopped = false

  get loggingIn() { return this.opening || !!this.loginWindow }

  private async launch(headless: boolean) {
    const executablePath = process.env.DYHUB_CHROME
    if (!executablePath) throw new Error('请配置 Chrome 或 Edge 路径')
    return chromium.launchPersistentContext(profile, {
      executablePath, headless, chromiumSandbox: true, locale: 'zh-CN',
      viewport: headless ? { width: 1440, height: 900 } : null,
      args: headless ? ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] : [],
      acceptDownloads: false,
    })
  }

  async init(): Promise<BrowserContext> {
    if (this.stopped || this.loggingIn) throw new Error('请先关闭专用登录窗口')
    if (this.context) return this.context
    this.starting ??= this.launch(true).then(async ctx => {
      if (this.stopped) {
        await ctx.close()
        throw new Error('服务已关闭')
      }
      this.context = ctx
      ctx.once('close', () => { if (this.context === ctx) this.context = undefined })
      return ctx
    }).finally(() => { this.starting = undefined })
    return this.starting
  }

  async login() {
    if (this.stopped || this.loggingIn || this.starting) throw new Error('请稍后再试')
    this.opening = true
    try {
      await this.context?.close()
      if (this.stopped) return
      const ctx = await this.launch(false)
      if (this.stopped) return await ctx.close()
      this.loginWindow = ctx
      ctx.once('close', () => { if (this.loginWindow === ctx) this.loginWindow = undefined })
      const page = ctx.pages()[0] ?? await ctx.newPage()
      await page.goto('https://www.douyin.com/', { waitUntil: 'domcontentloaded', timeout: 45000 })
    } catch (error) {
      await this.loginWindow?.close().catch(() => {})
      throw error
    } finally {
      this.opening = false
    }
  }

  async openRoom(url: string) {
    const prefix = 'https://live.douyin.com/'
    if (!url.startsWith(prefix) || !validRoom(url.slice(prefix.length))) throw new Error('直播间地址不正确')
    const context = await this.init()
    const page = await context.newPage()
    try {
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      const navigate = async () => {
        const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 })
        if (!response?.ok()) throw new Error('直播间页面无法打开')
      }
      return { page, cdp, navigate }
    } catch (error) {
      await page.close().catch(() => {})
      throw error
    }
  }

  async close() {
    this.stopped = true
    await this.starting?.catch(() => {})
    await Promise.allSettled([this.context?.close(), this.loginWindow?.close()])
  }
}
