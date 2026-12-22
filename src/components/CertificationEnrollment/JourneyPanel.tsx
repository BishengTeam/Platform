import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { Button } from '../Button'
import { ConsultationGroupCard } from '../ConsultationGroupCard'
import { PressableLink } from '../PressableLink'
import { useAuth } from '@/hooks/useAuth'
import { certificationJourneyService, type CertificationVendor, type EnrollmentJourney } from '@/services/certificationJourney'
import { enrollmentDeadline, enrollmentDetailUrl } from '@/utils/enrollment'
import { formatCertificationTime } from '@/utils/certificationBatch'
import { serverNow } from '@/utils/timeSync'
import { correctionAvailability } from '@/utils/correction'
import styles from './index.module.scss'

const REFUND_STATUS_TEXT: Record<string, string> = {
  requested: '退款审批中',
  approved: '退款已批准，等待出款',
  processing: '退款处理中',
  failed: '退款处理异常，请联系管理员',
  rejected: '退款申请已驳回',
  succeeded: '退款已完成',
}

export function JourneyPanel({ vendor, id }: { vendor: CertificationVendor; id: number }) {
  const { isLoggedIn, sessionId } = useAuth()
  const [journey, setJourney] = useState<EnrollmentJourney | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => serverNow())
  const generation = useRef(0), firstShow = useRef(true)
  const load = useCallback(async () => {
    if (!isLoggedIn || !id) return
    const seq = ++generation.current
    try { const next = await certificationJourneyService.journey(vendor, id); if (seq === generation.current) { setJourney(next); setError('') } }
    catch (reason) { if (seq === generation.current) setError(reason instanceof Error ? reason.message : '办理进度加载失败') }
  }, [vendor, id, isLoggedIn, sessionId])
  useEffect(() => { setJourney(null); setOpen(false); void load(); return () => { generation.current++ } }, [load])
  useDidShow(() => {
    setNow(serverNow())
    if (!firstShow.current) void load()
    firstShow.current = false
  })
  useEffect(() => { setNow(serverNow()) }, [journey?.correction_due_at, journey?.registration_id])
  useEffect(() => {
    // 在截止时间点精确触发一次重算，不再固定轮询。
    const due = journey?.correction_due_at ? Date.parse(journey.correction_due_at) : NaN
    if (!Number.isFinite(due)) return
    const remaining = due - serverNow()
    if (remaining <= 0) return
    const timer = setTimeout(
      () => setNow(serverNow()),
      Math.min(remaining + 1, 2147483647),
    )
    return () => clearTimeout(timer)
  }, [journey?.correction_due_at, now])
  const payment = () => { if (journey) void Taro.navigateTo({ url: `/pages/order-detail/index?order_id=${journey.order_id}` }) }
  const correction = journey?.progress.action === 'correct'
    ? correctionAvailability('returned', journey.correction_due_at, now)
    : { open: false, expired: false, missingDue: false }
  const correctionOpen = Boolean(journey && journey.progress.action === 'correct' && correction.open)
  const correctionExpired = Boolean(journey && journey.progress.action === 'correct' && (correction.expired || correction.missingDue))
  return <>
    <View className={styles.card}>
      <Text className={styles.title}>报名办理</Text>
      {error ? <><Text className={styles.error}>{error}</Text><Button variant='secondary' onClick={() => void load()}>重新加载办理进度</Button></> : !journey ? <Text className={styles.hint}>正在加载办理进度…</Text> : <>
        <Text className={styles.paragraph}>{journey.subject} · {journey.batch_name}</Text><Text className={styles.hint}>报名编号：{journey.registration_no}</Text>
        {journey.exam_org_name && <Text className={styles.hint}>考试机构：{journey.exam_org_name}</Text>}
        {journey.exam_date_note && <Text className={styles.hint}>考试时间备注：{journey.exam_date_note}</Text>}
        <View className={styles.stages}>{journey.stages.map((stage, index) => <View key={stage} className={`${styles.stage} ${journey.progress.stage !== null && index < journey.progress.stage ? styles.stageDone : ''} ${index === journey.progress.stage ? styles.stageCurrent : ''}`}><Text>{stage}</Text></View>)}</View>
        <Text className={journey.progress.exception ? styles.error : styles.title}>{journey.progress.label}</Text><Text className={styles.paragraph}>{journey.progress.description}</Text>
        {journey.registration_code_info?.revoked && <View className={styles.codeCardRevoked}>
          <Text className={styles.codeRevokedTitle}>报名码已失效（退款关闭）</Text>
          <Text className={styles.hint}>如仍需参加考试，请重新报名并完成缴费。</Text>
        </View>}
        {!journey.registration_code_info?.revoked && journey.registration_code_info?.code && <View className={styles.codeCard}>
          <Text className={styles.codeTitle}>报名码</Text>
          <View className={styles.codeBox} onClick={() => void Taro.setClipboardData({ data: journey.registration_code_info!.code! })
            .then(() => Taro.showToast({ title: '报名码已复制', icon: 'success' }))}>
            <Text className={styles.codeValue}>{journey.registration_code_info.code}</Text>
          </View>
          {journey.registration_code_info.generated_at && <Text className={styles.hint}>生成时间：{formatCertificationTime(journey.registration_code_info.generated_at)}</Text>}
          <Text className={styles.codeTitle}>激活步骤</Text>
          {journey.registration_code_info.instructions.map((step, index) => (
            <View key={step} className={styles.codeStep}>
              <Text className={styles.codeStepIndex}>{index + 1}</Text>
              <Text className={styles.codeStepText}>{step}</Text>
            </View>
          ))}
          <View className={styles.actions}>
            {journey.registration_code_info.activation_url && <Button size='sm' variant='gradient' onClick={() => {
              const url = journey.registration_code_info!.activation_url!
              void Taro.setClipboardData({ data: url }).then(() => Taro.showToast({ title: '官网地址已复制，请在浏览器打开', icon: 'none' }))
            }}>复制官网地址</Button>}
            <Button size='sm' variant='secondary' onClick={() => void Taro.setClipboardData({ data: journey.registration_code_info!.code! })
              .then(() => Taro.showToast({ title: '报名码已复制', icon: 'success' }))}>复制报名码</Button>
          </View>
          <Text className={styles.hint}>报名码仅限本人使用，请勿转发。</Text>
        </View>}
        {journey.reason && <Text className={styles.error}>处理原因：{journey.reason}</Text>}
        {journey.refund && (
          <View className={styles.refundInfo}>
            <Text className={styles.title}>{REFUND_STATUS_TEXT[journey.refund.status] || `退款状态：${journey.refund.status}`}</Text>
            {journey.refund.status === 'requested' && (
              <Text className={styles.hint}>退款申请已提交，预计 3 个工作日内处理。</Text>
            )}
            {journey.refund.due_at && (
              <Text className={styles.hint}>预计处理截止：{formatCertificationTime(journey.refund.due_at)}</Text>
            )}
            {journey.refund.rejection_reason && (
              <Text className={styles.hint}>驳回原因：{journey.refund.rejection_reason}</Text>
            )}
          </View>
        )}
        {journey.proof_due_at && <Text className={styles.deadline}>转账凭证提交截止：{enrollmentDeadline(journey.proof_due_at)}</Text>}
        {journey.correction_due_at && journey.progress.action === 'correct' && <Text className={styles.deadline}>补正截止：{enrollmentDeadline(journey.correction_due_at)}</Text>}
        {journey.progress.action === 'payment' && <Button variant='secondary' onClick={payment}>查看付款详情</Button>}
        {correctionOpen && <>{vendor === 'sangfor' ? <Button variant='secondary' onClick={() => void Taro.navigateTo({ url: `/pages/sangfor/form?registration_id=${id}` })}>修改并提交补正</Button> : <Text className={styles.hint}>请在本页下方补正区域修改资料并提交，原已支付订单继续复用。</Text>}</>}
        {correctionExpired && <Text className={styles.hint}>
          {correction.missingDue ? '补正截止时间缺失，请联系管理员。' : '补正已截止，如需修改请联系管理员。'}
        </Text>}
        <PressableLink onClick={() => void load()} ariaLabel='刷新办理进度'>刷新办理进度</PressableLink>
      </>}
    </View>
    {journey && <View className={styles.card}><Text className={styles.title}>办理记录</Text>{journey.events.map((item, index) => <View key={index} className={styles.event}><Text>{formatCertificationTime(item.at)}　{item.label}</Text>{item.reason && <Text className={styles.hint}>{item.reason}</Text>}</View>)}</View>}
    {journey && <View className={styles.consultation}><Button size='sm' variant='gradient' onClick={() => setOpen(true)}>报名咨询</Button></View>}
    {open && journey && <View className={styles.mask} onClick={() => setOpen(false)}><ScrollView scrollY className={styles.sheet} onClick={event => event.stopPropagation()}>
      <Text className={styles.title}>报名咨询</Text>
      {journey.contact.contact_name && <Text className={styles.paragraph}>管理员：{journey.contact.contact_name}</Text>}
      {journey.contact.contact_phone && <View className={styles.row}><Text>联系电话：{journey.contact.contact_phone}</Text><PressableLink ariaLabel='拨打电话' onClick={() => void Taro.makePhoneCall({ phoneNumber: journey.contact.contact_phone }).catch(() => Taro.showToast({ title: '拨打未完成，可复制号码联系', icon: 'none' }))}>拨打</PressableLink></View>}
      {journey.contact.contact_wechat && <View className={styles.row}><Text>联系微信：{journey.contact.contact_wechat}</Text><PressableLink ariaLabel='复制微信号' onClick={() => void Taro.setClipboardData({ data: journey.contact.contact_wechat }).catch(() => Taro.showToast({ title: '复制失败，请手动记录', icon: 'none' }))}>复制</PressableLink></View>}
      {journey.contact.service_hours && <Text className={styles.hint}>服务时间：{journey.contact.service_hours}</Text>}
      {!journey.contact.contact_phone && !journey.contact.contact_wechat && <Text className={styles.hint}>该批次暂未配置联系方式，请通过“我的 → 联系老师”咨询。</Text>}
      <Text className={styles.title}>负责老师微信</Text>{journey.consultation_group ? <ConsultationGroupCard group={journey.consultation_group} embedded /> : <Text className={styles.hint}>{journey.group_message}</Text>}
      <Button variant='secondary' onClick={() => setOpen(false)}>关闭</Button>
    </ScrollView></View>}
  </>
}

export function OrderEnrollmentLink({ orderId }: { orderId: number }) {
  const [target, setTarget] = useState<{ vendor: CertificationVendor; id: number } | null>(null)
  const { isLoggedIn, sessionId } = useAuth()
  useEffect(() => {
    setTarget(null)
    if (!isLoggedIn || !orderId) return
    let active = true
    certificationJourneyService.order(orderId).then(value => { if (active) setTarget(value) }).catch(() => {})
    return () => { active = false }
  }, [orderId, isLoggedIn, sessionId])
  return target ? <View className={styles.card}><Button variant='secondary' onClick={() => void Taro.navigateTo({ url: enrollmentDetailUrl(target.vendor, target.id) })}>查看报名办理进度／咨询管理员</Button></View> : null
}
