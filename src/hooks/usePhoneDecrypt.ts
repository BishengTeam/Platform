import { useState, useCallback } from 'react'
import Taro from '@tarojs/taro'
import { decryptPhone } from '@/services/authService'
import { ApiError } from '@/utils/request'

/**
 * 微信手机号解密 hook
 *
 * 配合 Taro Button openType='getPhoneNumber' 使用，
 * 用户在微信授权弹窗确认后自动解密手机号。
 *
 * 用法:
 *   const { decrypting, handleGetPhoneNumber } = usePhoneDecrypt()
 *   <TaroButton openType='getPhoneNumber' onGetPhoneNumber={async (e) => {
 *     const phone = await handleGetPhoneNumber(e)
 *     if (phone) setPhone(phone)
 *   }} />
 */
export function usePhoneDecrypt() {
  const [decrypting, setDecrypting] = useState(false)

  const handleGetPhoneNumber = useCallback(
    async (e: { detail: { code?: string; encryptedData?: string; iv?: string; errMsg?: string } }) => {
      const { code, encryptedData, iv, errMsg } = e.detail
      // 用户取消授权或授权失败
      if (errMsg && !errMsg.includes(':ok')) {
        return null
      }

      setDecrypting(true)
      try {
        // 新版基础库返回动态 code（不依赖 session_key）；旧版仍返回 encryptedData+iv
        const payload = code
          ? { phone_code: code }
          : encryptedData && iv
            ? { encrypted_data: encryptedData, iv }
            : null
        if (!payload) {
          Taro.showToast({ title: '未获取到手机号授权凭证，请重试', icon: 'none' })
          return null
        }
        const res = await decryptPhone(payload)
        return res.phone
      } catch (reason) {
        const expired = reason instanceof ApiError
          && (reason.code === 40100 || reason.statusCode === 401)
        const message = reason instanceof ApiError && reason.message ? reason.message : ''
        Taro.showToast({
          title: expired
            ? '登录已过期，请重新登录'
            : message || '获取手机号失败，请重试',
          icon: 'none',
        })
        return null
      } finally {
        setDecrypting(false)
      }
    },
    [],
  )

  return { decrypting, handleGetPhoneNumber }
}
