import { useState, useMemo, useEffect, useCallback } from 'react'
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { PageHeader } from '@/components/PageHeader'
import { TagFilter } from '@/components/TagFilter'
import { ZoneCard } from '@/components/ZoneCard'
import { EmptyState } from '@/components/EmptyState'
import { CustomTabBar } from '@/components/TabBar'
import { RefreshableScrollView } from '@/components/RefreshableScrollView'
import { STRINGS } from '@/constants/strings'
import { ROUTES } from '@/constants/routes'
import { FEATURES } from '@/constants/features'
import { getActivityList, getCompetitionList } from '@/services/dataService'
import { getCurrentExchangeBatch, type CertExchangeBatchInfo } from '@/services/certExchangeService'
import type { ActivityBrief, CompetitionBrief } from '@/types'
import type { TagFilterItem } from '@/types/registration'
import { resolveMediaUrl } from '@/utils/media'
import styles from './index.module.scss'

type MainTab = 'activity' | 'competition' | 'yingcai'

// v1 裁剪：「活动」「英才计划」tab 按开关隐藏，storage 回落校验也只认可见 tab，防止老用户被带回隐藏页
const VISIBLE_MAIN_TABS: MainTab[] = (
  ['activity', 'competition', 'yingcai'] as MainTab[]
).filter(tab => (tab !== 'activity' || FEATURES.activityTab) && (tab !== 'yingcai' || FEATURES.yingcaiZone))

export default function ActivityZonePage() {
  const [mainTab, setMainTab] = useState<MainTab>('competition')

  // 从首页金刚区跳转时通过 storage 指定初始 tab；useDidShow 保证每次切回都能响应
  useDidShow(() => {
    const stored = Taro.getStorageSync('activityZoneTab') as MainTab | undefined
    if (stored) {
      if (VISIBLE_MAIN_TABS.includes(stored)) setMainTab(stored)
      Taro.removeStorageSync('activityZoneTab')
    }
  })
  const [activityTag, setActivityTag] = useState<string>(STRINGS.ACTIVITY_TAG_ALL)
  const [competitionTag, setCompetitionTag] = useState<string>(STRINGS.COMPETITION_TAG_ALL)
  const [yingcaiTag, setYingcaiTag] = useState<string>(STRINGS.ACTIVITY_TAG_ALL)

  const [allActivities, setAllActivities] = useState<ActivityBrief[]>([])
  const [allCompetitions, setAllCompetitions] = useState<CompetitionBrief[]>([])
  const [allYingcai, setAllYingcai] = useState<ActivityBrief[]>([])
  const [activitiesLoaded, setActivitiesLoaded] = useState(false)
  const [competitionsLoaded, setCompetitionsLoaded] = useState(false)
  const [yingcaiLoaded, setYingcaiLoaded] = useState(false)
  // 换证中心入口：仅当后台存在「开放中」的批次时出现，未配置时保持专区原样
  const [exchangeBatch, setExchangeBatch] = useState<CertExchangeBatchInfo | null>(null)

  const load = useCallback(() => {
    return Promise.all([
      getActivityList().then((data) => {
        setAllActivities(data)
      }).catch(() => {}).finally(() => setActivitiesLoaded(true)),
      getCompetitionList().then((data) => {
        setAllCompetitions(data)
      }).catch(() => {}).finally(() => setCompetitionsLoaded(true)),
      // 英才计划活动（category=yingcai），与普通活动互不可见
      getActivityList({ category: 'yingcai' }).then((data) => {
        setAllYingcai(data)
      }).catch(() => {}).finally(() => setYingcaiLoaded(true)),
      getCurrentExchangeBatch().then(setExchangeBatch).catch(() => setExchangeBatch(null)),
    ])
  }, [])

  useEffect(() => { void load() }, [load])

  // Activity time-based grouping（普通活动与英才活动同构，共用分组逻辑）
  const groupActivitiesByTime = (items: ActivityBrief[]) => {
    const now = new Date()
    const ongoing = items.filter(a => {
      if (!a.start_time || !a.end_time) return false
      return new Date(a.start_time) <= now && new Date(a.end_time) >= now
    })
    const upcoming = items.filter(a => a.start_time && new Date(a.start_time) > now)
    const ended = items.filter(a => a.end_time && new Date(a.end_time) < now)
    return { ongoing, upcoming, ended }
  }

  // 分组返回 { ongoing, upcoming, ended }：解构时别名为页面沿用名，缺别名会在运行时拿到 undefined
  const { ongoing: ongoingActivities, upcoming: upcomingActivities, ended: endedActivities } = useMemo(
    () => groupActivitiesByTime(allActivities),
    [allActivities],
  )
  const { ongoing: ongoingYingcai, upcoming: upcomingYingcai, ended: endedYingcai } = useMemo(
    () => groupActivitiesByTime(allYingcai),
    [allYingcai],
  )

  const activityData = useMemo(() => {
    if (activityTag === STRINGS.ACTIVITY_TAG_ALL) return allActivities
    if (activityTag === STRINGS.ACTIVITY_ONGOING) return ongoingActivities
    if (activityTag === STRINGS.ACTIVITY_UPCOMING) return upcomingActivities
    return endedActivities
  }, [activityTag, allActivities, ongoingActivities, upcomingActivities, endedActivities])

  // 英才活动筛选维度与活动 tab 相同（全部/进行中/未开始/已结束）
  const yingcaiData = useMemo(() => {
    if (yingcaiTag === STRINGS.ACTIVITY_TAG_ALL) return allYingcai
    if (yingcaiTag === STRINGS.ACTIVITY_ONGOING) return ongoingYingcai
    if (yingcaiTag === STRINGS.ACTIVITY_UPCOMING) return upcomingYingcai
    return endedYingcai
  }, [yingcaiTag, allYingcai, ongoingYingcai, upcomingYingcai, endedYingcai])

  // 竞赛赛事列表
  const competitionData = useMemo(() => allCompetitions, [allCompetitions])

  const getActivityStatusInfo = (
    item: ActivityBrief,
    groups: { ongoing: ActivityBrief[]; upcoming: ActivityBrief[] } = {
      ongoing: ongoingActivities,
      upcoming: upcomingActivities,
    },
  ) => {
    if (groups.ongoing.some(a => a.id === item.id)) {
      return { label: STRINGS.ACTIVITY_ONGOING, color: '#1677FF' }
    }
    if (groups.upcoming.some(a => a.id === item.id)) {
      return { label: STRINGS.ACTIVITY_UPCOMING, color: '#FA8C16' }
    }
    return { label: STRINGS.ACTIVITY_ENDED, color: '#999999' }
  }

  // 竞赛状态：比赛结束 > 报名截止 > 报名中（已截止/已结束的赛事仍展示，仅标记状态）
  const getCompetitionStatusInfo = (comp: CompetitionBrief) => {
    const now = new Date()
    if (comp.end_time && new Date(comp.end_time) <= now) {
      return { label: STRINGS.COMPETITION_ENDED, color: '#999999' }
    }
    const deadlinePassed = comp.registration_deadline
      ? new Date(comp.registration_deadline) <= now
      : false
    if (deadlinePassed) {
      return { label: STRINGS.COMPETITION_REGISTRATION_CLOSED, color: '#FA541C' }
    }
    return { label: STRINGS.COMPETITION_STATUS_REGISTERING, color: '#52C41A' }
  }

  const currentActiveTag = mainTab === 'activity'
    ? activityTag
    : mainTab === 'yingcai'
      ? yingcaiTag
      : competitionTag

  const onTagChange = mainTab === 'activity'
    ? setActivityTag
    : mainTab === 'yingcai'
      ? setYingcaiTag
      : setCompetitionTag

  // Hardcoded time-based tag filters for activity tab（英才 tab 复用同一组筛选）
  const activityTagFilters: TagFilterItem[] = [
    { label: STRINGS.ACTIVITY_TAG_ALL, activeColor: '#722ED1', activeBg: '#722ED1', activeText: '#ffffff', inactiveBg: '#F0F5FF' },
    { label: STRINGS.ACTIVITY_ONGOING, activeColor: '#1677FF', activeBg: '#1677FF', activeText: '#ffffff', inactiveBg: '#F0F5FF' },
    { label: STRINGS.ACTIVITY_UPCOMING, activeColor: '#FA8C16', activeBg: '#FA8C16', activeText: '#ffffff', inactiveBg: '#FFF7E6' },
    { label: STRINGS.ACTIVITY_ENDED, activeColor: '#999999', activeBg: '#999999', activeText: '#ffffff', inactiveBg: '#F0F5FF' },
  ]

  // Simple tag for competition (no real tags with CompetitionBrief)
  const competitionTagFilters: TagFilterItem[] = [
    { label: STRINGS.COMPETITION_TAG_ALL, activeColor: '#FA8C16', activeBg: '#FA8C16', activeText: '#ffffff', inactiveBg: '#F0F5FF' },
  ]

  const currentTagFilters = mainTab === 'activity' || mainTab === 'yingcai'
    ? activityTagFilters
    : competitionTagFilters

  const mainTabs = VISIBLE_MAIN_TABS.map(tab => ({
    key: tab,
    label: tab === 'activity' ? '活动' : tab === 'competition' ? '竞赛' : STRINGS.INDEX_YINGCAI_TAB,
  }))

  const showActivityEmpty = activitiesLoaded && allActivities.length === 0
  const showCompetitionEmpty = competitionsLoaded && allCompetitions.length === 0
  const showYingcaiEmpty = yingcaiLoaded && allYingcai.length === 0
  // 空态时隐藏筛选标签，避免出现一排筛选 + 空白列表
  const showTagFilter =
    (mainTab === 'competition' && !showCompetitionEmpty) ||
    (mainTab === 'activity' && !showActivityEmpty) ||
    (mainTab === 'yingcai' && !showYingcaiEmpty)

  return (
    <>
      <View className={styles.page}>
        <PageHeader title={STRINGS.ACTIVITY_TITLE} />

        <View className={styles.mainTabs}>
          {mainTabs.map(tab => (
            <View
              key={tab.key}
              className={`${styles.mainTab} ${mainTab === tab.key ? styles.mainTabActive : ''}`}
              onClick={() => setMainTab(tab.key)}
            >
              <Text>{tab.label}</Text>
            </View>
          ))}
        </View>

        <RefreshableScrollView className={styles.body} onRefresh={load}>
          <View className={styles.content}>
            {mainTab === 'competition' && exchangeBatch && (
              <View
                className={styles.exchangeEntry}
                onClick={() => {
                  Taro.navigateTo({ url: `/${ROUTES.CERT_EXCHANGE}?batch=${exchangeBatch.id}` })
                }}
              >
                <View className={styles.exchangeMain}>
                  <Text className={styles.exchangeTitle}>AI 安全竞赛换证中心</Text>
                  <Text className={styles.exchangeDesc}>
                    {exchangeBatch.title} · 分数线 {exchangeBatch.pass_score} 分
                  </Text>
                </View>
                <Text className={styles.exchangeAction}>查成绩 ›</Text>
              </View>
            )}

            {showTagFilter && (
              <TagFilter tags={currentTagFilters} activeTag={currentActiveTag} onChange={onTagChange} />
            )}

            {mainTab === 'activity' && (
              showActivityEmpty ? (
                <EmptyState
                  icon='gift'
                  title={STRINGS.ACTIVITY_EMPTY_TITLE}
                  description={STRINGS.ACTIVITY_EMPTY_DESC}
                />
              ) : (
              <View className={styles.cardList}>
                {activityData.map((item) => {
                  const status = getActivityStatusInfo(item)
                  return (
                    <ZoneCard
                      key={item.id}
                      coverUrl={resolveMediaUrl(item.cover_url)}
                      title={item.title}
                      statusLabel={status.label}
                      statusColor={status.color}
                      isFaded={status.label === STRINGS.ACTIVITY_ENDED}
                      onCardClick={() => {
                        Taro.navigateTo({ url: `/pages/activity-zone/detail?id=${item.id}` })
                      }}
                    />
                  )
                })}
              </View>
              )
            )}

            {mainTab === 'competition' && (
              showCompetitionEmpty ? (
                <EmptyState
                  icon='trophy'
                  title={STRINGS.COMPETITION_EMPTY_TITLE}
                  description={STRINGS.COMPETITION_EMPTY_DESC}
                />
              ) : (
                <View className={styles.cardList}>
                  {competitionData.map((comp) => {
                    const status = getCompetitionStatusInfo(comp)
                    return (
                      <ZoneCard
                        key={`comp-${comp.id}`}
                        title={comp.name}
                        statusLabel={status.label}
                        statusColor={status.color}
                        coverUrl={resolveMediaUrl(comp.cover_url)}
                        onCardClick={() => {
                          Taro.navigateTo({ url: `/pages/competition/detail?id=${comp.id}` })
                        }}
                      />
                    )
                  })}
                </View>
              )
            )}

            {mainTab === 'yingcai' && (
              showYingcaiEmpty ? (
                <EmptyState
                  icon='award'
                  title={STRINGS.YINGCAI_EMPTY_TITLE}
                  description={STRINGS.YINGCAI_EMPTY_DESC}
                />
              ) : (
              <View className={styles.cardList}>
                {yingcaiData.map((item) => {
                  const status = getActivityStatusInfo(item, {
                    ongoing: ongoingYingcai,
                    upcoming: upcomingYingcai,
                  })
                  return (
                    <ZoneCard
                      key={`yingcai-${item.id}`}
                      coverUrl={resolveMediaUrl(item.cover_url)}
                      title={item.title}
                      statusLabel={status.label}
                      statusColor={status.color}
                      isFaded={status.label === STRINGS.ACTIVITY_ENDED}
                      onCardClick={() => {
                        Taro.navigateTo({ url: `/pages/activity-zone/detail?id=${item.id}` })
                      }}
                    />
                  )
                })}
              </View>
              )
            )}
          </View>
          </RefreshableScrollView>

        <CustomTabBar activeTabKey='pages/activity-zone/index' onSwitch={(url) => Taro.switchTab({ url })} />
      </View>
    </>
  )
}
