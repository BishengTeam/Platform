/**
 * 换证中心入口卡片的展示口径。
 *
 * 卡片标题取后台批次名称（`cert_exchange_batch.title`），副标题取批次开放时间
 * （`open_at` ~ `close_at`，后台留空表示不限），两者都由后台配置驱动。
 */
import { formatDate } from './format.ts'

export interface ExchangeOpenWindow {
  open_at: string | null
  close_at: string | null
}

/**
 * 副标题文案：只到日期，避免把后台设置的时分误读成精确截止时刻。
 * 例：`开放时间：2026-12-09 ~ 2026-12-31`
 */
export function exchangeOpenTimeText(batch: ExchangeOpenWindow): string {
  const start = formatDate(batch.open_at, '')
  const end = formatDate(batch.close_at, '')
  if (start && end) return `开放时间：${start} ~ ${end}`
  if (start) return `开放时间：${start} 起`
  if (end) return `开放时间：截止 ${end}`
  return '开放时间：不限'
}
