import { useState } from 'react'
import { Image, Text, View } from '@tarojs/components'
import Taro, { useLoad } from '@tarojs/taro'
import { Popup } from '@nutui/nutui-react-taro'
import { AuthGuard } from '@/components/AuthGuard'
import { Button } from '@/components/Button'
import { PageHeader } from '@/components/PageHeader'
import {
  createExchangeOrder,
  recallExchangeResult,
  type CertExchangeOrderSummary,
} from '@/services/certExchangeService'
import { ApiError } from '@/utils/request'
import { resolveMediaUrl } from '@/utils/media'
import { safeNavigateBack } from '@/utils/navigation'
import styles from './cert-exchange.module.scss'

export default function CertExchangeResultPage() {
  const [snapshot] = useState(() => recallExchangeResult())
  const [paying, setPaying] = useState(false)
  const [consultOpen, setConsultOpen] = useState(false)

  useLoad(() => {
    if (!snapshot) {
      void Taro.redirectTo({ url: '/pages/cert-exchange/index' })
    }
  })

  if (!snapshot) return null

  const { result, name, phone } = snapshot
  const { batch } = result

  const goBack = () => {
    void safeNavigateBack({ fallbackUrl: `/pages/cert-exchange/index?batch=${batch.id}` })
  }

  const goPay = async (order?: CertExchangeOrderSummary | null) => {
    if (order && (order.status === 'paid' || order.status === 'completed')) {
      void Taro.navigateTo({ url: `/pages/order-detail/index?order_id=${order.id}` })
      return
    }
    const target = order?.status === 'pending' ? order : null
    if (target) {
      void Taro.navigateTo({ url: `/pages/registration/confirm?order_id=${target.id}` })
      return
    }
    setPaying(true)
    try {
      const created = await createExchangeOrder(batch.id, name, phone)
      await Taro.navigateTo({ url: `/pages/registration/confirm?order_id=${created.id}` })
    } catch (reason) {
      Taro.showToast({
        title: reason instanceof ApiError ? reason.message : '创建换证订单失败',
        icon: 'none',
      })
    } finally {
      setPaying(false)
    }
  }

  // 低于分数线时的咨询方式：后台可配微信号/QQ/电话/邮箱，空值不展示
  const contacts = [
    { label: '微信号', value: batch.wechat_id },
    { label: 'QQ 号', value: batch.contact_qq },
    { label: '联系电话', value: batch.contact_phone },
    { label: '邮箱', value: batch.contact_email },
  ].filter((item) => Boolean(item.value))

  const copyContact = (value: string) => {
    void Taro.setClipboardData({ data: value })
  }

  return (
    <AuthGuard>
      <View className={styles.page}>
        <PageHeader title='成绩查询结果' shouldShowBack onBack={goBack} />
        <View className={styles.body}>
          {!result.matched ? (
            <View className={styles.card}>
              <Text className={styles.cardTitle}>未查询到匹配记录</Text>
              <Text className={styles.noticeText}>
                请核对姓名与手机号是否与报名时一致；如确认无误，请联系活动主办方。
              </Text>
              <View className={styles.submit}>
                <Button size='lg' variant='secondary' onClick={goBack}>
                  返回重新填写
                </Button>
              </View>
            </View>
          ) : (
            <>
              <View className={`${styles.hero} ${result.passed ? styles.heroPassed : styles.heroFailed}`}>
                <Text className={styles.scoreValue}>{result.score}</Text>
                <Text className={styles.scoreLabel}>竞赛分数</Text>
                {result.passed && (
                  <Text className={styles.badge}>达到换证线（{batch.pass_score} 分）</Text>
                )}
              </View>

              {result.passed ? (
                <View className={styles.card}>
                  <Text className={styles.cardTitle}>可申请换发 {batch.direction_code} 证书</Text>
                  <View className={styles.feeRow}>
                    <Text className={styles.feeLabel}>换证费</Text>
                    <Text className={styles.feeValue}>
                      {Number(batch.fee_yuan) > 0 ? `¥${Number(batch.fee_yuan).toFixed(2)}` : '免费'}
                    </Text>
                  </View>
                  <Text className={styles.cardHint}>
                    提交后按页面提示对公转账并上传凭证，工作人员核对后进入换证流程。
                  </Text>
                  <View className={styles.submit}>
                    <Button size='lg' loading={paying} onClick={() => goPay(result.order)}>
                      {result.order && (result.order.status === 'paid' || result.order.status === 'completed')
                        ? '查看换证订单'
                        : result.order?.status === 'pending'
                          ? '继续完成支付'
                          : '去支付换证费'}
                    </Button>
                  </View>
                </View>
              ) : (
                <View className={styles.card}>
                  <Text className={styles.cardTitle}>报考 {batch.direction_code} 认证</Text>
                  <Text className={styles.noticeText}>
                    可报考 {batch.direction_code} 认证，报名通道开放后会在小程序内通知；
                    现在可通过下方「联系方式」咨询报考安排。
                  </Text>
                  <View className={styles.submit}>
                    <Button size='lg' onClick={() => setConsultOpen(true)}>
                      联系方式
                    </Button>
                  </View>
                </View>
              )}

              <View className={styles.card}>
                <Text className={styles.cardTitle}>置换说明</Text>
                <Text className={styles.noticeText}>{batch.notice || '以活动主办方通知为准。'}</Text>
              </View>
            </>
          )}
        </View>

        <Popup
          visible={consultOpen}
          position='bottom'
          round
          closeOnOverlayClick
          onClose={() => setConsultOpen(false)}
        >
          <View className={styles.consultSheet}>
            <Text className={styles.consultTitle}>报考咨询</Text>
            {contacts.map((item) => (
              <View key={item.label} className={styles.wechatRow}>
                <Text className={styles.wechatLabel}>{item.label}</Text>
                <Text className={styles.wechatValue}>{item.value}</Text>
                <Text className={styles.wechatCopy} onClick={() => copyContact(item.value)}>
                  复制
                </Text>
              </View>
            ))}
            {contacts.length === 0 && !batch.qr_image_url && (
              <Text className={styles.hint}>老师尚未配置联系方式，请联系活动主办方。</Text>
            )}
            {batch.qr_image_url && (
              <Image
                className={styles.qrImage}
                src={resolveMediaUrl(batch.qr_image_url)}
                mode='aspectFit'
                showMenuByLongpress
              />
            )}
            {batch.qr_image_url && (
              <Text className={styles.qrHint}>长按二维码识别，或截图后用微信扫一扫</Text>
            )}
          </View>
        </Popup>
      </View>
    </AuthGuard>
  )
}
