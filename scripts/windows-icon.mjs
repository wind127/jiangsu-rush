// Package the existing game mark as a multi-size Windows icon.
// Run from a checkout with Playwright Chromium installed.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'

const svg = readFileSync(new URL('../docs/assets/mark.svg', import.meta.url)).toString('base64')
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  const frames = await page.evaluate(async ({ sizes, svg }) => {
    const logo = new Image()
    logo.src = 'data:image/svg+xml;base64,' + svg
    await logo.decode()
    return sizes.map(size => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d').drawImage(logo, 0, 0, size, size)
      return canvas.toDataURL('image/png').split(',')[1]
    })
  }, { sizes, svg })
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  const images = frames.map((frame, i) => {
    const png = Buffer.from(frame, 'base64')
    const pos = 6 + i * 16
    header[pos] = header[pos + 1] = sizes[i] % 256
    header.writeUInt16LE(1, pos + 4)
    header.writeUInt16LE(32, pos + 6)
    header.writeUInt32LE(png.length, pos + 8)
    header.writeUInt32LE(offset, pos + 12)
    offset += png.length
    return png
  })
  writeFileSync(new URL('../JiangsuRush.ico', import.meta.url), Buffer.concat([header, ...images]))
} finally { await browser.close() }
