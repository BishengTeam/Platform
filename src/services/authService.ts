import { request } from '../utils/request.ts'
/**
 * 认证服务 — 登录 / 刷新 / 退出 / 实名认证 / 注销 / 解绑
 */

import { get, post, del } from '@/utils/request'

/** 全局开关：true=mock，false=真实API */
const USE_MOCK = false

// ================================================================
// 类型
// ================================================================

/** 实名认证信息（对齐后端 RealnameResponse） */
export interface IdentityInfo {
  /** 未提交/被驳回清空时，后端返回 null */
  user_type: 'student' | 'enterprise' | 'social' | null
  real_name: string | null
  id_card_number: string | null
  id_card_front_oss: string | null
  id_card_back_oss: string | null
  avatar_oss: string | null
  political_status: string | null
  ethnicity: string | null
  status: 'pending' | 'verified' | 'rejected' | null
  reject_reason: string | null
  verified_at: string | null
}

// ================================================================
// 认证模块 — 登录 / 刷新 / 退出
// ================================================================

/** POST /api/auth/login — 微信 code 登录，返回 token */
export interface AuthTokens {
  access_token: string
  refresh_token: string
  expires_in: number
}

/**
 * @param phoneCode 微信 getPhoneNumber 授权返回的 code，登录时顺带绑定手机号（可选）
 */
export async function wxLogin(code: string, phoneCode?: string): Promise<AuthTokens> {
  if (USE_MOCK) throw new Error('认证模块禁止使用 mock 登录')
  const data = phoneCode ? { code, phone_code: phoneCode } : { code }
  const res = await request<AuthTokens>({ url: '/api/auth/login', method: 'POST', data, auth: 'public' })
  return res.data
}

/** POST /api/auth/refresh — 刷新 token，需传 refresh_token */
export async function refreshToken(refresh_token: string): Promise<AuthTokens> {
  if (USE_MOCK) throw new Error('认证模块禁止使用 mock 刷新')
  const res = await request<AuthTokens>({ url: '/api/auth/refresh', method: 'POST', data: { refresh_token }, auth: 'public' })
  return res.data
}

/** POST /api/auth/logout — 退出登录，需传 refresh_token */
export async function logout(refresh_token: string): Promise<void> {
  if (USE_MOCK) throw new Error('认证模块禁止使用 mock 退出')
  await post('/api/auth/logout', { refresh_token })
}

// ================================================================
// 用户扩展 — 注销 / 手机号解密 / 实名认证 / 解绑
// ================================================================

/** DELETE /api/user/account — 注销账号 */
export async function deleteAccount(): Promise<void> {
  if (USE_MOCK) return
  await del('/api/user/account')
}

/** POST /api/user/phone/decrypt — 获取并绑定微信手机号（优先新版 phone_code，兼容 encrypted_data+iv） */
export async function decryptPhone(data: {
  phone_code?: string
  encrypted_data?: string
  iv?: string
}): Promise<{ phone: string }> {
  if (USE_MOCK) return { phone: '138****8888' }
  const res = await post<{ phone: string }>('/api/user/phone/decrypt', data as unknown as Record<string, unknown>)
  return res.data
}

/** POST /api/user/identity — 提交实名认证 */
export async function submitIdentity(data: {
  user_type: 'student' | 'enterprise' | 'social'
  real_name: string
  id_card_number: string
  id_card_front_oss: string
  id_card_back_oss: string
  avatar_oss: string
  political_status: string
  ethnicity: string
}): Promise<IdentityInfo> {
  if (USE_MOCK) {
    return {
      user_type: data.user_type,
      real_name: data.real_name,
      id_card_number: data.id_card_number.slice(0, 4) + '**********' + data.id_card_number.slice(-4),
      id_card_front_oss: data.id_card_front_oss || 'renshe/source/1/mock-front.jpg',
      id_card_back_oss: data.id_card_back_oss || 'renshe/source/1/mock-back.jpg',
      avatar_oss: data.avatar_oss || 'renshe/source/1/mock-portrait.jpg',
      political_status: data.political_status || '群众',
      ethnicity: data.ethnicity || '汉族',
      status: 'verified',
      reject_reason: null,
      verified_at: new Date().toISOString(),
    }
  }
  const res = await post<IdentityInfo>('/api/user/identity', data as unknown as Record<string, unknown>)
  return res.data
}

/** GET /api/user/identity — 查询实名认证状态 */
export async function getIdentityStatus(): Promise<IdentityInfo> {
  if (USE_MOCK) {
    return {
      user_type: 'student',
      real_name: '王小明',
      id_card_number: '330106********1234',
      id_card_front_oss: 'renshe/source/1/mock-front.jpg',
      id_card_back_oss: 'renshe/source/1/mock-back.jpg',
      avatar_oss: 'renshe/source/1/mock-portrait.jpg',
      political_status: '群众',
      ethnicity: '汉族',
      status: 'verified',
      reject_reason: null,
      verified_at: '2026-06-01T00:00:00Z',
    }
  }
  const res = await get<IdentityInfo>('/api/user/identity')
  return res.data
}

/** POST /api/user/unbind — 解绑手机号/微信 */
export async function unbindAccount(type: 'phone' | 'wechat'): Promise<void> {
  if (USE_MOCK) return
  await post('/api/user/unbind', { type })
}
