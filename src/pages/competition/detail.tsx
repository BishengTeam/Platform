import { useAuth } from '@/hooks/useAuth'
import { getToken, getAuthSessionId } from '@/utils/authState'
import { requireLogin, navigateWithLogin } from '@/utils/loginCoordinator'
import { useEffect, useState } from 'react'
import { View, Text, Image } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/Button'
import {
  CompetitionRegForm,
  emptyCompetitionRegFormValues,
  validateCompetitionRegForm,
  type CompetitionRegFormValues,
} from '@/components/CompetitionRegForm'
import {
  getCompetitionDetail,
  getMyCompetitionRegistrations,
  signupCompetition,
} from '@/services/zoneService'
import { ROUTES } from '@/constants/routes'
import { getCurrentExchangeBatch, type CertExchangeBatchInfo } from '@/services/certExchangeService'
import { openExternalForm } from '@/utils/externalForm'
import { resolveMediaUrl } from '@/utils/media'
import { formatDate, formatDateTime } from '@/utils/format'
import { goBackToActivityZone } from '@/utils/navigation'
import type { CompetitionBrief, CompetitionTrackBrief } from '@/types'
import styles from './detail.module.scss'

export default function CompetitionDetailPage() {
  const { isLoggedIn, sessionId } = useAuth()
  const { params } = useRouter()
  const competitionId = Number(params?.id)
  const [competition, setCompetition] = useState<CompetitionBrief | null>(null)
  const [loading, setLoading] = useState(true)
  const [enrollTrack, setEnrollTrack] = useState<CompetitionTrackBrief | null>(null)
  const [formValues, setFormValues] = useState<CompetitionRegFormValues>(emptyCompetitionRegFormValues())
  const [submitting, setSubmitting] = useState(false)
  const [enrolledTrackIds, setEnrolledTrackIds] = useState<number[]>([])
  // 该竞赛对应的换证批次：未配置登记表链接时，「我要换证」跳内置换证中心
  const [exchangeBatch, setExchangeBatch] = useState<CertExchangeBatchInfo | null>(null)

  // 后台配置的自定义报名字段
  const customFields = competition?.custom_fields || []

  useEffect(() => {
    if (!Number.isFinite(competitionId) || competitionId <= 0) {
      setLoading(false)
      return
    }
    // 详情接口独有海报长图与在线查阅附件；列表接口不携带
    getCompetitionDetail(competitionId)
      .then((detail) => setCompetition(detail))
      .catch(() => setCompetition(null))
      .finally(() => setLoading(false))
  }, [competitionId])

  useEffect(() => {
    if (!isLoggedIn) { setEnrolledTrackIds([]); return }
    let active = true
    const session = getAuthSessionId()
    // 进入页面即恢复“已报名”状态（此前仅内存记录，重进页面会丢失）
    getMyCompetitionRegistrations()
      .then((regs) => {
        if (!active || !getToken() || getAuthSessionId() !== session) return
        const trackIds = regs
          .filter((r) => r.competition_id === competitionId && r.track_id !== null)
          .map((r) => r.track_id as number)
        setEnrolledTrackIds(trackIds)
      })
      .catch(() => {})
    return () => { active = false }
  }, [competitionId, isLoggedIn, sessionId])

  const deadlinePassed = (() => {
    if (!competition?.registration_deadline) return false
    return new Date(competition.registration_deadline) <= new Date()
  })()
  const eventEnded = (() => {
    if (!competition?.end_time) return false
    return new Date(competition.end_time) <= new Date()
  })()
  const registrationClosed = deadlinePassed || eventEnded
  // 后台可按赛事关闭详情页“比赛时间/赛道报名”区块（未返回时按展示处理）
  const showSchedule = competition?.show_schedule !== false
  const showSignup = competition?.show_signup !== false
  // 后台绑定的练习题库（仅已发布且开启用户入口的题库由后端透出）
  const practiceLibrary = competition?.quiz_library ?? null
  // 换证登记入口：后台赛事开关为基础；配置了登记表链接则跳外链，
  // 未配置链接则跳该竞赛对应的换证批次（后台「证书置换中心」批次上的「对应竞赛」）。
  const exchangeFormUrl = competition?.cert_exchange_url?.trim() ?? ''
  const showExchangeSwitch = competition?.show_cert_exchange === true

  useEffect(() => {
    if (!showExchangeSwitch || exchangeFormUrl || !competitionId) {
      setExchangeBatch(null)
      return
    }
    let active = true
    getCurrentExchangeBatch(competitionId)
      .then((batch) => {
        if (active) setExchangeBatch(batch)
      })
      .catch(() => {
        if (active) setExchangeBatch(null)
      })
    return () => {
      active = false
    }
  }, [showExchangeSwitch, exchangeFormUrl, competitionId])

  const showExchangeEntry = showExchangeSwitch && Boolean(exchangeFormUrl || exchangeBatch?.id)

  const openExchangeEntry = () => {
    if (exchangeFormUrl) {
      void openExternalForm(exchangeFormUrl)
      return
    }
    if (exchangeBatch?.id) {
      Taro.navigateTo({ url: `/${ROUTES.CERT_EXCHANGE}?batch=${exchangeBatch.id}` })
    }
  }

  const submitEnroll = async () => {
    if (!enrollTrack || submitting) return
    if (!(await requireLogin(`/pages/competition/detail?id=${competitionId}`))) return
    const error = validateCompetitionRegForm(formValues, customFields)
    if (error) {
      Taro.showToast({ title: error, icon: 'none' })
      return
    }

    setSubmitting(true)
    try {
      await signupCompetition(
        enrollTrack.id,
        formValues.school.trim(),
        formValues.real_name.trim(),
        formValues.phone.trim(),
        Object.keys(formValues.custom).length > 0 ? formValues.custom : undefined,
      )
      setEnrolledTrackIds((prev) => [...prev, enrollTrack.id])
      setEnrollTrack(null)
      setFormValues(emptyCompetitionRegFormValues())
      Taro.showToast({ title: '报名成功', icon: 'success' })
      // Refresh competition data to update track enrollment counts
      getCompetitionDetail(competitionId)
        .then((detail) => setCompetition(detail ?? competition))
        .catch(() => {})
    } catch (err) {
      Taro.showToast({
        title: err instanceof Error ? err.message : '报名失败',
        icon: 'none', duration: 3000,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const trackFull = (t: CompetitionTrackBrief) =>
    t.max_participants > 0 && t.enrolled >= t.max_participants

  return (
    <View className={styles.container}>
      <PageHeader
        title='赛事详情'
        shouldShowBack
        onBack={() => void goBackToActivityZone('competition')}
      />

      {loading && <View className={styles.placeholder}>加载中…</View>}
      {!loading && !competition && <View className={styles.placeholder}>赛事不存在或未发布</View>}

      {!loading && competition && (
        <View className={practiceLibrary || showExchangeEntry ? styles.detailWithFooter : styles.detail}>
          {competition.poster_url ? (
            // 长图海报完整展示；不接预览/长按菜单，配合附件页落实「不可下载」
            <Image className={styles.poster} src={resolveMediaUrl(competition.poster_url)} mode='widthFix' />
          ) : (
            competition.cover_url && (
              <Image className={styles.cover} src={resolveMediaUrl(competition.cover_url)} mode='aspectFill' />
            )
          )}
          <View className={styles.title}>{competition.name}</View>

          {showSchedule && (
            <View className={styles.metaList}>
              <View className={styles.metaItem}>
                <Text className={styles.metaLabel}>比赛时间</Text>
                <Text className={styles.metaValue}>
                  {formatDate(competition.start_time)} ~ {formatDate(competition.end_time)}
                </Text>
              </View>
              <View className={styles.metaItem}>
                <Text className={styles.metaLabel}>报名截止</Text>
                <Text className={styles.metaValue}>
                  {formatDateTime(competition.registration_deadline, '不限（赛前均可报）')}
                </Text>
              </View>
            </View>
          )}

          {competition.description && (
            <View className={styles.section}>
              <View className={styles.sectionTitle}>赛事介绍</View>
              <View className={styles.sectionBody}>{competition.description}</View>
            </View>
          )}

          {(competition.attachments?.length ?? 0) > 0 && (
            <View className={styles.section}>
              <View className={styles.sectionTitle}>在线查阅附件</View>
              <View className={styles.attachmentList}>
                {competition.attachments!.map((att, index) => (
                  <View
                    key={`${index}-${att.title}`}
                    className={styles.attachmentItem}
                    onClick={async () => {
                      Taro.navigateTo({
                        url: `/pages/competition/attachment?id=${competitionId}&att=${index}`,
                      })
                    }}
                  >
                    <View className={styles.attachmentName}>{att.title}</View>
                    <Text className={styles.attachmentMeta}>
                      {att.pages.length} 页 · 仅限在线查看
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {showSignup && (
            <View className={styles.section}>
              <View className={styles.sectionTitle}>选择赛道报名</View>
              {registrationClosed && (
                <View className={styles.closedTip}>{eventEnded ? '比赛已结束' : '报名已截止'}</View>
              )}
              <View className={styles.trackList}>
                {competition.tracks.map((t) => {
                  const enrolled = enrolledTrackIds.includes(t.id)
                  const full = trackFull(t)
                  const disabled = enrolled || full || registrationClosed
                  return (
                    <View key={t.id} className={styles.trackItem}>
                      <View className={styles.trackInfo}>
                        <Text className={styles.trackName}>{t.name}</Text>
                        <Text className={styles.trackQuota}>
                          {t.max_participants > 0
                            ? `${t.enrolled}/${t.max_participants} 人`
                            : `${t.enrolled} 人 · 不限`}
                        </Text>
                      </View>
                      <Button
                        variant={disabled ? 'secondary' : 'primary'}
                        disabled={disabled}
                        onClick={async () => { if (await requireLogin(`/pages/competition/detail?id=${competitionId}`)) setEnrollTrack(t) }}
                        className={styles.trackBtn}
                      >
                        {enrolled ? '已报名' : full ? '已满' : eventEnded ? '已结束' : deadlinePassed ? '已截止' : '报名'}
                      </Button>
                    </View>
                  )
                })}
              </View>
            </View>
          )}
        </View>
      )}

      {enrollTrack && (
        <View className={styles.enrollMask} onClick={() => setEnrollTrack(null)}>
          <View className={styles.enrollSheet} onClick={(e) => e.stopPropagation()}>
            <View className={styles.enrollTitle}>赛道报名</View>
            <View className={styles.enrollSub}>{enrollTrack.name}</View>

            <CompetitionRegForm fields={customFields} values={formValues} onChange={setFormValues} />

            <Button
              variant='primary'
              onClick={submitEnroll}
              disabled={submitting}
              className={styles.enrollSubmit}
            >
              {submitting ? '提交中…' : '确认报名'}
            </Button>
          </View>
        </View>
      )}

      {(practiceLibrary || showExchangeEntry) && (
        <View className={styles.actionFooter}>
          {showExchangeEntry && (
            <Button
              variant='primary'
              size='lg'
              className={styles.footerBtn}
              onClick={openExchangeEntry}
            >
              我要换证
            </Button>
          )}
          {practiceLibrary && (
            <Button
              variant={showExchangeEntry ? 'secondary' : 'primary'}
              size='lg'
              className={styles.footerBtn}
              onClick={() => void navigateWithLogin(
                `/${ROUTES.QUIZ_PREPARE}?scopeType=library&scopeId=${practiceLibrary.id}`,
              )}
            >
              前往题库练习
            </Button>
          )}
        </View>
      )}
    </View>
  )
}
