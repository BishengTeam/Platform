import { get, post } from '@/utils/request'

export interface CertExchangeBatchInfo {
  id: number
  title: string
  /** 对应竞赛：后台在批次上配置，小程序换证页据此展示并可回跳竞赛详情 */
  competition_id?: number | null
  competition_title?: string | null
  direction_code: string
  pass_score: number
  fee_cents: number
  fee_yuan: string
  notice: string
  wechat_id: string
  contact_qq: string
  contact_phone: string
  contact_email: string
  qr_image_url: string
  cover_url: string
  status: string
  open_at: string | null
  close_at: string | null
  is_open: boolean
}

export interface CertExchangeOrderSummary {
  id: number
  status: string
  price_cents: number
  price_yuan: string
  payment_channel: string
  offline_status: string | null
  created_at: string
}

export interface CertExchangeQueryResult {
  matched: boolean
  score: number | null
  passed: boolean
  batch: CertExchangeBatchInfo
  order: CertExchangeOrderSummary | null
}

export async function getCurrentExchangeBatch(competitionId?: number): Promise<CertExchangeBatchInfo | null> {
  const query = competitionId ? `?competition_id=${competitionId}` : ''
  const res = await get<CertExchangeBatchInfo | null>(`/api/cert-exchange/batches/current${query}`, undefined, false, false)
  return res.data ?? null
}

export async function getExchangeBatch(batchId: number): Promise<CertExchangeBatchInfo> {
  const res = await get<CertExchangeBatchInfo>(`/api/cert-exchange/batches/${batchId}`)
  return res.data
}

export async function queryExchangeScore(batchId: number, name: string, phone: string): Promise<CertExchangeQueryResult> {
  const res = await post<CertExchangeQueryResult>('/api/cert-exchange/query', {
    batch_id: batchId,
    name,
    phone,
  })
  return res.data
}

export async function createExchangeOrder(batchId: number, name: string, phone: string): Promise<CertExchangeOrderSummary> {
  const res = await post<CertExchangeOrderSummary>('/api/cert-exchange/orders', {
    batch_id: batchId,
    name,
    phone,
  })
  return res.data
}

/**
 * 查询结果在跳转结果页时暂存，避免结果页重复请求（重复请求会占用查分限流额度）。
 * 页面刷新导致内存丢失时，结果页会退回输入页让用户重新输入。
 */
let lastResult: { result: CertExchangeQueryResult; name: string; phone: string } | null = null

export function rememberExchangeResult(result: CertExchangeQueryResult, name: string, phone: string) {
  lastResult = { result, name, phone }
}

export function recallExchangeResult() {
  return lastResult
}

export function clearExchangeResult() {
  lastResult = null
}
