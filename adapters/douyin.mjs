// One authorized OPEN_LIVE_DATA JSON envelope per UTF-8 input line.
import { createInterface } from 'node:readline'
import { fromDouyin, localRelay } from './events.mjs'

async function main() {
  const forward = localRelay({ port: Number(process.argv[2] || 3210) })
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
  for await (const line of lines) {
    if (!line.trim()) continue
    try {
      const events = fromDouyin(JSON.parse(line))
      const outcomes = await forward(events)
      console.log(JSON.stringify({ processed: events.length, outcomes }))
    } catch (err) {
      console.error(err instanceof SyntaxError ? '无效的 JSON 行' : '本机转发失败，请检查服务和端口')
      process.exitCode = 1
    }
  }
}
main().catch(() => {
  console.error('请先运行 node server.mjs --bridge，再检查端口参数。')
  process.exitCode = 1
})
