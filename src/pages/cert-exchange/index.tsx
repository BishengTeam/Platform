import { useState } from 'react'
import { Text, View } from '@tarojs/components'
import Taro, { useLoad } from '@tarojs/taro'
import { AuthGuard } from '@/components/AuthGuard'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { FormInput } from '@/components/FormInput'
import { PageHeader } from '@/components/PageHeader'
import {
  getCurrentExchangeBatch,
  getExchangeBatch,
  queryExchangeScore,
  rememberExchangeResult,
  type CertExchangeBatchInfo,
} from '@/services/certExchangeService'
import { ApiError } from '@/utils/request'
import { exchangeOpenTimeText } from '@/utils/certExchange'
import { goBackToActivityZone } from '@/utils/navigation'
import styles from './cert-exchange.module.scss'

const PHONE_RE = /^1[3-9]\d{9}$/

function parseBatchId(options?: Record<string, string | undefined>): number | null {
  const raw = options?.batch ?? options?.scene
  if (!raw) return null
  // 小程序码 scene 是 URL 编码的 "batch=3"；分享路径直接带 ?batch=3。
  const decoded = decodeURIComponent(raw)
  const matched = /(?:^|&)batch=(\d+)/.exec(decoded) ?? /^(\d+)$/.exec(decoded)
  if (!matched) return null
  const id = Number(matched[1])
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

export default function CertExchangePage() {
  const [batch, setBatch] = useState<CertExchangeBatchInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useLoad((options) => {
    const id = parseBatchId(options as Record<string, string | undefined>)
    const load = id ? getExchangeBatch(id) : getCurrentExchangeBatch()
    load
      .then((data) => setBatch(data ?? null))
      .catch(() => setBatch(null))
      .finally(() => setLoading(false))
  })

  const submit = async () => {
    if (!batch) return
    if (!name.trim()) {
      setError('请输入姓名')
      return
    }
    if (!PHONE_RE.test(phone)) {
      setError('请输入正确的手机号')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const result = await queryExchangeScore(batch.id, name.trim(), phone)
      rememberExchangeResult(result, name.trim(), phone)
      await Taro.navigateTo({ url: '/pages/cert-exchange/result' })
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : '查询失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthGuard>
      <View className={styles.page}>
        <PageHeader title='换证中心' shouldShowBack onBack={() => void goBackToActivityZone('activity')} />
        <View className={styles.body}>
          {loading && <Text className={styles.hint}>加载中…</Text>}

          {!loading && !batch && (
            <EmptyState
              icon='award'
              title='换证通道未开放'
              description='当前没有进行中的换证批次，请留意活动专区通知'
            />
          )}

          {!loading && batch && (
            <>
              <View className={styles.hero}>
                <Text className={styles.heroTitle}>{batch.title}</Text>
                <Text className={styles.heroMeta}>
                  报考方向 {batch.direction_code} · 分数线 {batch.pass_score} 分
                </Text>
                <Text className={styles.heroMeta}>{exchangeOpenTimeText(batch)}</Text>
                {batch.competition_id && batch.competition_title && (
                  <Text
                    className={styles.heroLink}
                    onClick={() => {
                      Taro.navigateTo({ url: `/pages/competition/detail?id=${batch.competition_id}` })
                    }}
                  >
                    对应竞赛：{batch.competition_title} →
                  </Text>
                )}
                {batch.status === 'closed' && (
                  <Text className={styles.heroClosed}>本批次已结束换证，仅可查询成绩</Text>
                )}
              </View>

              <View className={styles.card}>
                <Text className={styles.cardTitle}>查询竞赛成绩</Text>
                <Text className={styles.cardHint}>请填写报名时使用的姓名与手机号，两者需与成绩表一致</Text>
                <FormInput
                  label='姓名'
                  required
                  placeholder='请输入姓名'
                  value={name}
                  maxlength={32}
                  onChange={setName}
                />
                <FormInput
                  label='手机号码'
                  required
                  placeholder='请输入手机号'
                  value={phone}
                  type='number'
                  maxlength={11}
                  onChange={setPhone}
                />
                {error && <Text className={styles.error}>{error}</Text>}
                <View className={styles.submit}>
                  <Button size='lg' loading={submitting} onClick={submit}>
                    查询成绩
                  </Button>
                </View>
              </View>

              <View className={styles.card}>
                <Text className={styles.cardTitle}>置换说明</Text>
                <Text className={styles.noticeText}>{batch.notice || '以活动主办方通知为准。'}</Text>
              </View>
            </>
          )}
        </View>
      </View>
    </AuthGuard>
  )
}
