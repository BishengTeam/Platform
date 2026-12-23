import { useCallback, useEffect, useRef, useState } from 'react'
import { Checkbox, Text, View } from '@tarojs/components'
import Taro, { useLoad } from '@tarojs/taro'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/Button'
import { SelectSheet } from '@/components/SelectSheet'
import { NoticeDetail } from '@/components/CertificationEnrollment/NoticeDetail'
import { certificationJourneyService, type CertificationVendor, type EnrollmentCatalog, type EnrollmentNotice } from '@/services/certificationJourney'
import { VENDOR_KEYS, currentNotice, enrollmentCountdown, enrollmentFormUrl, rememberNotice } from '@/utils/enrollment'
import { certificationBatchState } from '@/utils/certificationBatch'
import { navigateWithLogin, requireLogin } from '@/utils/loginCoordinator'
import { safeNavigateBack } from '@/utils/navigation'
import { useCertificationBatchClock } from '@/hooks/useCertificationBatchClock'
import styles from '@/components/CertificationEnrollment/index.module.scss'

interface AdmissionCondition {
  id: string
  path_id?: string | null
  short_label: string
  condition: string
  application_type?: string | null
  batch_project_id?: number | null
}

function resetDownstream(
  setType: (value: string) => void,
  setNotice: (value: EnrollmentNotice | null) => void,
  setAgreedHash: (value: string) => void,
) {
  setType('')
  setNotice(null)
  setAgreedHash('')
}

export default function EnrollmentNoticePage() {
  const [vendor, setVendor] = useState<CertificationVendor | null>(null), [editing, setEditing] = useState(false)
  const [catalog, setCatalog] = useState<EnrollmentCatalog | null>(null), [subjectId, setSubject] = useState(''), [batchId, setBatch] = useState(0), [level, setLevel] = useState(''), [conditionId, setConditionId] = useState(''), [type, setType] = useState('')
  const [notice, setNotice] = useState<EnrollmentNotice | null>(null), [agreedHash, setAgreedHash] = useState('')
  const [error, setError] = useState(''), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false)
  // 原生 <picker> 的弹层由客户端绘制：PC 微信会把它画在窗口正中、不跟随触发元素，
  // 双栏视图下还会压到另一栏，因此这里改用自绘弹层。
  const [sheet, setSheet] = useState<'' | 'subject' | 'batch' | 'level' | 'type'>('')
  const generation = useRef(0), noticeGeneration = useRef(0), operation = useRef(false)
  const initialBatch = useRef(0), initialProject = useRef(0)
  useLoad(options => {
    const selectedVendor = VENDOR_KEYS[options?.type || ''] || null
    if (!selectedVendor) setError('认证类型无效，请返回认证专区重新选择')
    setVendor(selectedVendor); setEditing(options?.editing === '1')
    initialBatch.current = Number(options?.batch_id || 0)
    initialProject.current = Number(options?.batch_project_id || 0)
    if (selectedVendor) {
      const selected = currentNotice(selectedVendor, initialBatch.current, undefined, initialProject.current || undefined)
      if (selected) {
        setSubject(selected.subject.id); setBatch(selected.batch.id); setType(options?.registration_type || selected.price.value)
        setLevel(selected.batch.skill_level || '')
        const conditions = selected.batch.conditions || []
        const matched = conditions.find(item => (item.batch_project_id ?? 0) === initialProject.current) || conditions[0]
        setConditionId(matched?.id || '')
      }
    }
  })
  const load = useCallback(async () => {
    if (!vendor) return
    const seq = ++generation.current; setLoading(true); setError('')
    try {
      const value = await certificationJourneyService.catalog(vendor)
      if (seq !== generation.current) return
      setCatalog(value)
      // 函数式 updater 延迟到渲染期执行，必须先把 ref 读进局部变量，
      // 否则紧随其后的 ref 清零会让深链批次永远选不中科目。
      const targetBatchId = initialBatch.current
      const targetProjectId = initialProject.current
      const matched = value.batches.find(item => item.id === targetBatchId && (!targetProjectId || item.batch_project_id === targetProjectId))
      const nextSubject = matched?.subject_id
        || (value.subjects.length === 1 ? value.subjects[0].id : '')
      setSubject(old => value.subjects.some(item => item.id === old) ? old : nextSubject)
      if (targetBatchId) {
        setBatch(targetBatchId)
        if (targetProjectId) {
          const project = value.batches.find(item => item.id === targetBatchId && item.batch_project_id === targetProjectId)
          if (project?.skill_level) setLevel(project.skill_level)
          const matchedCondition = (project?.conditions || []).find(item => (item.batch_project_id ?? 0) === targetProjectId)
          if (matchedCondition) { setConditionId(matchedCondition.id); initialProject.current = 0 }
        }
        initialBatch.current = 0
      }
    } catch (reason) { if (seq === generation.current) { setCatalog(null); setError(reason instanceof Error ? reason.message : '科目与批次加载失败') } }
    finally { if (seq === generation.current) setLoading(false) }
  }, [vendor])
  useEffect(() => { void load(); return () => { generation.current++ } }, [load])
  const now = useCertificationBatchClock(catalog?.batches || [], load)
  const [countdownNow, setCountdownNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setCountdownNow(Date.now()), 60000); return () => clearInterval(timer) }, [])
  const isRenshe = vendor === 'renshe'
  const batches = (catalog?.batches || []).filter(batch => batch.subject_id === subjectId && certificationBatchState(batch, now).canApply)
  const batchPlans = Array.from(new Map(batches.map(item => [item.id, item])).values())
  // 用户已选中的批次（按 plan/批次 id）。人社同一批次会展开成多条报考项目，
  // 具体项目要等申报条件选中后才能确定，但批次本身的显示与等级选择不应等到那时。
  const selectedPlan = batchPlans.find(item => item.id === batchId)
  const batchOptions = batches.filter(item => item.id === batchId)
  const levelValues = Array.from(new Set(batchOptions.map(item => item.skill_level || '')))
  const levelKey = levelValues.join('|')
  const levelEntries = batchOptions.filter(item => (item.skill_level || '') === level)
  const declaredConditions: AdmissionCondition[] = levelEntries[0]?.conditions || []
  const fallbackConditions: AdmissionCondition[] = Array.from(new Map(levelEntries.map(item => [item.batch_project_id ?? 0, item])).values()).map(item => ({
    id: `project:${item.batch_project_id ?? 0}`,
    path_id: null,
    short_label: item.application_type || `${item.skill_level || ''}报考条件`,
    condition: `符合本批次${item.skill_level || ''}${item.application_type || ''}报考条件。`,
    application_type: item.application_type,
    batch_project_id: item.batch_project_id,
  }))
  const levelConditions = declaredConditions.length ? declaredConditions : fallbackConditions
  const conditionKey = levelConditions.map(item => item.id).join('|')
  const selectedCondition = levelConditions.find(item => item.id === conditionId)
  const batch = isRenshe
    ? (selectedCondition ? batchOptions.find(item => (item.batch_project_id ?? 0) === (selectedCondition.batch_project_id ?? 0)) : undefined)
    : (batchOptions.find(item => (item.batch_project_id ?? 0) === 0) || (batchOptions.length === 1 ? batchOptions[0] : undefined))
  const batchKey = batchPlans.map(item => item.id).join(',')
  useEffect(() => {
    setBatch(old => batchPlans.some(item => item.id === old) ? old : batchPlans.length === 1 ? batchPlans[0].id : 0)
  }, [subjectId, batchKey])
  useEffect(() => {
    setLevel(old => levelValues.includes(old) ? old : levelValues.length === 1 ? levelValues[0] : '')
  }, [levelKey, subjectId, batchId])
  useEffect(() => {
    if (!level) { if (conditionId) setConditionId(''); return }
    if (conditionId && levelConditions.some(item => item.id === conditionId)) return
    if (levelConditions.length === 1) setConditionId(levelConditions[0].id)
    else if (conditionId) setConditionId('')
  }, [conditionKey, level, conditionId])
  useEffect(() => { setType(old => batch?.prices.some(item => item.value === old) ? old : batch?.prices.length === 1 ? batch.prices[0].value : '') }, [batchId, conditionId, batch?.batch_project_id, JSON.stringify(batch?.prices)])
  const fetchNotice = useCallback(async () => {
    const seq = ++noticeGeneration.current
    setNotice(null); setAgreedHash('')
    if (!vendor || !batch || !type) return
    setError(''); setLoading(true)
    try { const value = await certificationJourneyService.notice(vendor, batch.id, type, batch.batch_project_id); if (seq === noticeGeneration.current) setNotice(value) }
    catch (reason) { if (seq === noticeGeneration.current) setError(reason instanceof Error ? reason.message : '须知加载失败') }
    finally { if (seq === noticeGeneration.current) setLoading(false) }
  }, [vendor, batchId, type, batch?.batch_project_id, JSON.stringify(batch)])
  useEffect(() => { void fetchNotice(); return () => { noticeGeneration.current++ } }, [fetchNotice])
  const selectLevel = (value: string) => {
    setLevel(value); setConditionId(''); resetDownstream(setType, setNotice, setAgreedHash)
  }
  const selectCondition = (id: string) => {
    if (busy || id === conditionId) return
    setConditionId(id); resetDownstream(setType, setNotice, setAgreedHash)
  }
  const proceed = async () => {
    if (!vendor || !notice || !batch || !type || agreedHash !== notice.notice_hash || operation.current) return
    operation.current = true; setBusy(true); setError('')
    try {
      const latest = await certificationJourneyService.notice(vendor, batch.id, type, batch.batch_project_id)
      if (latest.notice_hash !== notice.notice_hash) { setNotice(latest); setAgreedHash(''); setError('须知、费用或批次要求已更新，请重新阅读并确认'); return }
      rememberNotice(latest)
      const admissionPath = isRenshe ? selectedCondition?.path_id || undefined : undefined
      const target = admissionPath ? enrollmentFormUrl(vendor, batch, type, admissionPath) : enrollmentFormUrl(vendor, batch, type)
      const pages = Taro.getCurrentPages(), previous = pages[pages.length - 2] as { route?: string; options?: Record<string, string> } | undefined
      const same = previous?.route === `pages/${vendor}/form` && Number(previous.options?.[vendor === 'renshe' ? 'plan_id' : 'batch_id']) === batch.id
        && (vendor !== 'renshe' || Number(previous.options?.batch_project_id || 0) === (batch.batch_project_id || 0))
        && (vendor !== 'h3c' || (previous.options?.registration_type || 'full') === type)
      if (editing && same) await safeNavigateBack({ fallbackUrl: target })
      else if (editing && previous?.route === `pages/${vendor}/form`) {
        if (await requireLogin(target) && await safeNavigateBack({ fallbackUrl: target }) === 'back') await Taro.redirectTo({ url: target })
      }
      else await navigateWithLogin(target)
    } catch (reason) { setError(reason instanceof Error ? reason.message : '批次状态核对失败，请重试') }
    finally { operation.current = false; setBusy(false) }
  }
  const subjectDisabled = busy || !catalog?.subjects.length
  const batchDisabled = busy || !batchPlans.length
  return <View className={styles.page}><PageHeader title='报名须知' shouldShowBack />
    <View className={styles.body}>
      <View className={styles.card}>
        <View className={styles.field}><Text className={styles.label}>报考科目</Text>
          <View className={styles.picker} aria-role='button' aria-label='选择报考科目' onClick={() => { if (!subjectDisabled) setSheet('subject') }}>{catalog?.subjects.find(item => item.id === subjectId)?.name || '请选择科目'} ▾</View></View>
        <View className={styles.field}><Text className={styles.label}>报名批次</Text>
          <View className={styles.picker} aria-role='button' aria-label='选择报名批次' onClick={() => { if (!batchDisabled) setSheet('batch') }}>{selectedPlan ? selectedPlan.name : subjectId ? batchPlans.length ? '请选择批次' : '该科目暂无可报名批次' : '请先选择科目'} ▾</View></View>
        {isRenshe && selectedPlan && levelValues.length > 0 && <View className={styles.field}><Text className={styles.label}>报考等级</Text>
          <View className={styles.picker} aria-role='button' aria-label='选择报考等级' onClick={() => { if (!busy) setSheet('level') }}>{level || '请选择报考等级'} ▾</View></View>}
        {isRenshe && level && <View className={styles.field}>
          <Text className={styles.label}>申报条件</Text>
          <View className={styles.admissionConditionList}>
            {levelConditions.map(item => {
              const active = item.id === conditionId
              return <View key={item.id} className={`${styles.admissionCondition} ${active ? styles.admissionConditionActive : ''}`}
                aria-role='radio' aria-label={`选择申报条件 ${item.short_label}`} onClick={() => selectCondition(item.id)}>
                <View className={styles.admissionConditionMain}>
                  <Text className={`${styles.admissionConditionTitle} ${active ? styles.admissionConditionTitleActive : ''}`}>{item.short_label}</Text>
                  <Text className={styles.admissionConditionDetail} onClick={event => {
                    event.stopPropagation()
                    void Taro.showModal({ title: '申报条件原文', content: item.condition || '暂无原文说明', showCancel: false, confirmText: '知道了' })
                  }}>查看详情</Text>
                </View>
                {active && <Text className={styles.admissionConditionMeta}>已选 · 系统自动判定：{item.application_type || '待核实'}</Text>}
              </View>
            })}
          </View>
          {selectedCondition && <Text className={styles.hint}>申报类型由所选申报条件自动判定：{selectedCondition.application_type || '待核实'}。切换条件后需重新核对报名须知。</Text>}
        </View>}
        {vendor === 'h3c' && batch && <View className={styles.field}><Text className={styles.label}>报名方式</Text>
          <View className={styles.picker} aria-role='button' aria-label='选择报名方式' onClick={() => { if (!busy) setSheet('type') }}>{batch.prices.find(item => item.value === type)?.label || '请选择考券／学生／全额报名方式'} ▾</View></View>}
        {batch?.skill_level && <Text className={styles.hint}>{batch.skill_level} · {selectedCondition?.application_type || batch.application_type}</Text>}
      </View>
      {loading && <Text className={styles.hint}>正在加载…</Text>}
      {error && <View className={styles.card}><Text className={styles.error}>{error}</Text><Button variant='secondary' onClick={() => { void load(); void fetchNotice() }}>重新加载</Button></View>}
      {notice && vendor && <><NoticeDetail vendor={vendor} notice={notice} countdown={enrollmentCountdown(notice.batch.apply_end, Math.max(now, countdownNow))} /><View className={styles.card}>
        <View className={styles.agreement} onClick={() => { if (!busy) setAgreedHash(old => old === notice.notice_hash ? '' : notice.notice_hash) }}><Checkbox value='notice' checked={agreedHash === notice.notice_hash} disabled={busy} /><Text>我已阅读并了解本次报名须知</Text></View>
        <Text className={styles.hint}>继续后填写报名信息；报名授权协议将在填写页单独确认。</Text>
      </View></>}
    </View>
    <View className={styles.sticky}><Button variant='gradient' loading={busy} disabled={!notice || !batch || loading || busy || agreedHash !== notice.notice_hash} onClick={() => void proceed()}>继续填写报名信息</Button></View>
    <SelectSheet visible={sheet === 'subject'} title='报考科目' value={subjectId} onClose={() => setSheet('')}
      options={(catalog?.subjects || []).map(item => ({ value: item.id, label: item.name }))}
      onSelect={value => { setSubject(value); setBatch(0); setLevel(''); setConditionId(''); resetDownstream(setType, setNotice, setAgreedHash) }} />
    <SelectSheet visible={sheet === 'batch'} title='报名批次' value={batchId ? String(batchId) : ''} onClose={() => setSheet('')}
      options={batchPlans.map(item => ({ value: String(item.id), label: item.name }))}
      emptyText='该科目暂无可报名批次'
      onSelect={value => { setBatch(Number(value)); setLevel(''); setConditionId(''); resetDownstream(setType, setNotice, setAgreedHash) }} />
    <SelectSheet visible={sheet === 'level'} title='报考等级' value={level} onClose={() => setSheet('')}
      options={levelValues.map(item => ({ value: item, label: item || '等级待核实' }))}
      emptyText='该批次暂无可报考等级'
      onSelect={selectLevel} />
    <SelectSheet visible={sheet === 'type'} title='报名方式' value={type} onClose={() => setSheet('')}
      options={batch ? batch.prices.map(item => ({ value: item.value, label: item.label })) : []}
      onSelect={value => { setType(value); setNotice(null); setAgreedHash('') }} />
  </View>
}
