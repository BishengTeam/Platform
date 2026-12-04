import { useEffect, useState } from 'react'
import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { usePhoneDecrypt } from '@/hooks/usePhoneDecrypt'
import { subscribePhoneGate } from '@/utils/phoneGate'
import styles from './index.module.scss'

export function PhoneGateHost() {
  const [message, setMessage] = useState<string | null>(null)
  const { decrypting, handleGetPhoneNumber } = usePhoneDecrypt()

  useEffect(() => subscribePhoneGate(setMessage), [])

  if (!message) return null

  return (
    <View className={styles.mask}>
      <View className={styles.card}>
        <Text className={styles.title}>需要授权手机号</Text>
        <Text className={styles.body}>{message}</Text>
        <Text className={styles.hint}>授权完成后请重新执行刚才的提交操作。</Text>
        <Button
          className={styles.primary}
          openType='getPhoneNumber'
          disabled={decrypting}
          onGetPhoneNumber={async event => {
            const phone = await handleGetPhoneNumber(event)
            if (!phone) {
              void Taro.showToast({ title: '未授权将无法提交报名或预约', icon: 'none' })
              return
            }
            setMessage(null)
            void Taro.showToast({ title: '手机号已授权，请重试刚才操作', icon: 'none' })
          }}
        >
          {decrypting ? '授权中…' : '微信授权手机号'}
        </Button>
        <Button className={styles.secondary} onClick={() => setMessage(null)}>稍后处理</Button>
      </View>
    </View>
  )
}
