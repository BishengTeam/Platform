import { useEnrollmentConfirmation } from '@/hooks/useEnrollmentConfirmation'
import { ConfirmationSummary } from '@/components/CertificationEnrollment/ConfirmationSummary'
import { enrollmentContactDraft, enrollmentDetailUrl, enrollmentPhone } from '@/utils/enrollment'
import { clearEnrollmentDraft, loadEnrollmentDraft, saveEnrollmentDraft } from '@/utils/enrollmentFormDraft'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Input, Text, View, Picker, RadioGroup, Radio, Label } from '@tarojs/components'
import Taro, { useDidShow, useLoad } from '@tarojs/taro'
import { AuthGuard } from '@/components/AuthGuard'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/Button'
import { DocumentActions } from '@/components/DocumentActions'
import { useDocumentActions } from '@/hooks/useDocumentActions'
import { useCertificationBatchClock } from '@/hooks/useCertificationBatchClock'
import { assertCertificationBatchOpen, certificationBatchState, formatCertificationApplyRange } from '@/utils/certificationBatch'
import { h3cService } from '@/services/h3cService'
import {
  DEFAULT_H3C_XUEXIN_GUIDE_ENTRY_TEXT,
  H3C_STUDENT_XUEXIN_GUIDE_SCENE,
  getDocumentScene,
} from '@/services/documentService'
import type { DocumentSceneSlot } from '@/services/documentService'
import { ROUTES } from '@/constants/routes'
import { STRINGS } from '@/constants/strings'
import { ensureAgreementSigned } from '@/utils/agreementGate'
import type { H3cExamBatch, H3cProfileDefaults, H3cRegistrationExamSchedule, H3cRegistrationType } from '@/types/h3c'
import styles from './h3c.module.scss'
import { H3C_EDUCATIONS, H3C_STUDENT_METHODS, studentProofLabel, studentQualificationError, type H3cStudentVerificationMethod } from '@/utils/h3cStudent'
import { H3C_REGISTRATION_TYPE_LABELS, isValidH3cPhone } from '@/utils/h3cRegistration'

const TYPE_LABELS = H3C_REGISTRATION_TYPE_LABELS

const TYPE_DESCRIPTIONS: Record<H3cRegistrationType, string> = {
  coupon: '参加新华三大赛获奖、持有厂商赠送考券的考生',
  student: '学生身份享受补贴，需提交学生证明材料',
  full: '无优惠券的社会考生，按全额缴费报名',
}

interface H3cFieldDef {
  key: string
  label: string
  required?: boolean
  placeholder: string
  remark?: string
}

// 本地暂存内容：不含姓名/身份证号（由实名认证自动带出，不落盘）
interface H3cFormDraft {
  school?: string; address?: string; phone?: string; email?: string; education?: string
  first_name_en?: string; last_name_en?: string; coupon_code?: string; verify_code?: string
  couponKey?: string; studentKey?: string
  studentMethod?: H3cStudentVerificationMethod | ''
  batchProductId?: number
}

const BASE_FIELDS: H3cFieldDef[] = [
  { key: 'candidate_name', label: '姓名', required: true, placeholder: '实名认证姓名', remark: '来自实名认证，不可修改' },
  { key: 'gender', label: '性别', required: true, placeholder: '男 / 女', remark: '可选值：男、女' },
  { key: 'candidate_idcard', label: '身份证号', required: true, placeholder: '实名认证身份证号', remark: '来自实名认证，不可修改' },
  { key: 'school', label: '单位/学校', required: true, placeholder: '请输入学校或单位全称' },
  { key: 'address', label: '通信地址', required: true, placeholder: '请输入详细通信地址' },
  { key: 'phone', label: '手机号', required: true, placeholder: '如：188XXXX8888' },
  { key: 'email', label: '邮箱', required: true, placeholder: '如：wxe@XX.com' },
  { key: 'education', label: '学历', required: true, placeholder: '请选择学历' },
  { key: 'first_name_en', label: 'First Name', required: true, placeholder: '如：Xiaoer', remark: '官方模板示例：王小二 → Xiaoer' },
  { key: 'last_name_en', label: 'Last Name', required: true, placeholder: '如：Wang', remark: '官方模板示例：王小二 → Wang' },
]

export default function H3CFormPage() {
  const [batchId, setBatchId] = useState(0)
  const [batchProductId, setBatchProductId] = useState<number>(0)
  const [batch, setBatch] = useState<H3cExamBatch | null>(null)
  const [batchChecking, setBatchChecking] = useState(false)
  const [batchError, setBatchError] = useState('')
  const batchRequest = useRef(0)
  const [type, setType] = useState<H3cRegistrationType>('full')
  const [form, setForm] = useState<Record<string, string>>({
    candidate_name: '', gender: '', candidate_idcard: '', school: '', address: '',
    phone: '', email: '', education: '', first_name_en: '', last_name_en: '',
    coupon_code: '', verify_code: '',
  })
  const [couponKey, setCouponKey] = useState('')
  const [studentKey, setStudentKey] = useState('')
  const [studentMethod, setStudentMethod] = useState<H3cStudentVerificationMethod | ''>('')
  const [educationHint, setEducationHint] = useState('')
  const [examOptions, setExamOptions] = useState<H3cRegistrationExamSchedule[]>([])
  const [examOptionsLoading, setExamOptionsLoading] = useState(false)
  const [examOptionsError, setExamOptionsError] = useState('')
  const [examRetry, setExamRetry] = useState(0)
  const [examScheduleId, setExamScheduleId] = useState(0)
  const [examDate, setExamDate] = useState('')
  const [examSlotId, setExamSlotId] = useState(0)
  const [uploading, setUploading] = useState(false)
  const uploadLock = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const documentActions = useDocumentActions()
  const [guideSlot, setGuideSlot] = useState<DocumentSceneSlot | null>(null)
  const [identityVerified, setIdentityVerified] = useState(false)
  const batchIdRef = useRef(0)
  const draftReady = useRef(false)
  const draftScope = (id: number) => `h3c:${id}`

  const confirmation = useEnrollmentConfirmation('h3c', batchId, type)
  useLoad((options) => {
    const id = Number(options?.batch_id || 0)
    batchIdRef.current = id
    setBatchId(id)
    const urlBatchProductId = Number(options?.batch_product_id || 0)
    if (urlBatchProductId > 0) setBatchProductId(urlBatchProductId)
    if (['coupon', 'student', 'full'].includes(options?.registration_type || '')) setType(options!.registration_type as H3cRegistrationType)
  })

  const restoreDraft = () => {
    const draft = loadEnrollmentDraft<H3cFormDraft>(draftScope(batchIdRef.current))
    if (!draft) return
    setForm((old) => ({
      ...old,
      school: draft.school || old.school,
      address: draft.address || old.address,
      phone: enrollmentPhone(draft.phone) || old.phone,
      email: draft.email || old.email,
      education: draft.education || old.education,
      first_name_en: draft.first_name_en || old.first_name_en,
      last_name_en: draft.last_name_en || old.last_name_en,
      coupon_code: draft.coupon_code || old.coupon_code,
      verify_code: draft.verify_code || old.verify_code,
    }))
    if (draft.couponKey) setCouponKey(draft.couponKey)
    if (draft.studentKey) setStudentKey(draft.studentKey)
    if (draft.studentMethod) setStudentMethod(draft.studentMethod)
    if (draft.batchProductId && !batchProductId) setBatchProductId(draft.batchProductId)
  }

  // useDidShow：从实名认证页返回时重新拉取实名状态（首次进入同样触发）
  useDidShow(() => {
    h3cService.profileDefaults().then((data: H3cProfileDefaults) => {
      const verified =
        data.identity_status === 'verified' &&
        Boolean(data.candidate_name && data.candidate_idcard)
      setIdentityVerified(verified)
      if (!verified) {
        Taro.showToast({ title: '请先完成实名认证', icon: 'none', duration: 2500 })
        restoreDraft()
        return
      }
      // 先资料预填、后本地暂存覆盖：考生明确填过的内容不被资料带出覆盖
      setForm((old) => ({
        ...old,
        candidate_name: data.candidate_name || '',
        gender: data.gender || '',
        candidate_idcard: data.candidate_idcard || '',
        school: data.school || '',
        address: enrollmentContactDraft().address || data.address || '',
        phone: enrollmentPhone(enrollmentContactDraft().phone, data.phone),
        email: enrollmentContactDraft().email || data.email || '',
        education: H3C_EDUCATIONS.includes(data.education || '') ? data.education! : '',
        first_name_en: data.first_name_en || '',
        last_name_en: data.last_name_en || '',
      }))
      restoreDraft()
      if (data.education && !H3C_EDUCATIONS.includes(data.education)) setEducationHint('个人资料中的学历不匹配，请重新选择')
    }).catch(() => {
      setIdentityVerified(false)
      restoreDraft()
      Taro.showToast({ title: '加载实名信息失败，请先完成实名认证', icon: 'none' })
    }).finally(() => { draftReady.current = true })
  })

  // 本地暂存：初始恢复完成前不写入，避免空表单覆盖已存草稿
  useEffect(() => {
    if (!batchId || !draftReady.current) return
    saveEnrollmentDraft(draftScope(batchId), {
      school: form.school, address: form.address, phone: form.phone, email: form.email, education: form.education,
      first_name_en: form.first_name_en, last_name_en: form.last_name_en, coupon_code: form.coupon_code, verify_code: form.verify_code,
      couponKey, studentKey, studentMethod, batchProductId,
    })
  }, [batchId, form, couponKey, studentKey, studentMethod, batchProductId])

  const loadBatch = useCallback(async () => {
    if (!Number.isSafeInteger(batchId) || batchId <= 0) { setBatch(null); return }
    const request = ++batchRequest.current
    setBatchChecking(true); setBatchError('')
    try {
      const batches = await h3cService.listBatches()
      if (request === batchRequest.current) setBatch(batches.find(item => item.id === batchId) || null)
    } catch { if (request === batchRequest.current) setBatchError('批次状态核验失败，请重试') }
    finally { if (request === batchRequest.current) setBatchChecking(false) }
  }, [batchId])
  useEffect(() => { void loadBatch(); return () => { batchRequest.current++ } }, [loadBatch])
  useEffect(() => {
    let active = true
    const needsProduct = Boolean(batch?.products && batch.products.length > 1)
    if (!batchId || !batch || (needsProduct && !batchProductId)) {
      setExamOptions([])
      setExamOptionsLoading(false)
      setExamOptionsError('')
      setExamScheduleId(0)
      setExamDate('')
      setExamSlotId(0)
      return
    }
    setExamOptionsLoading(true)
    setExamOptionsError('')
    h3cService.getRegistrationExamOptions(batchId, needsProduct ? batchProductId : undefined)
      .then((data) => {
        if (!active) return
        setExamOptions(data.schedules)
        setExamScheduleId(previous => data.schedules.some(item => item.id === previous) ? previous : 0)
        setExamDate('')
        setExamSlotId(0)
      })
      .catch((reason) => {
        if (!active) return
        setExamOptions([])
        setExamOptionsError(reason instanceof Error ? reason.message : '考试时间加载失败')
      })
      .finally(() => { if (active) setExamOptionsLoading(false) })
    return () => { active = false }
  }, [batchId, batch?.id, batch?.products?.length, batchProductId, examRetry])
  const now = useCertificationBatchClock(batch ? [batch] : [], loadBatch, batchId > 0)
  const availability = certificationBatchState(batch, now)

  useEffect(() => {
    getDocumentScene(H3C_STUDENT_XUEXIN_GUIDE_SCENE)
      .then(setGuideSlot)
      .catch(() => setGuideSlot(null))
  }, [])

  const update = (key: string, value: string) => setForm((old) => ({ ...old, [key]: value }))
  const selectedExamSchedule = examOptions.find(item => item.id === examScheduleId) || null
  const selectedExamDate = selectedExamSchedule?.dates.find(item => item.date === examDate) || null
  const selectedExamSlot = selectedExamDate?.slots.find(item => item.slot_id === examSlotId) || null

  const goRealname = () => { if (!uploading && !submitting) Taro.navigateTo({ url: `/${ROUTES.MINE_EDIT_PROFILE}` }) }

  const chooseMaterial = async (materialType: 'coupon_proof' | 'student_proof') => {
    if (uploadLock.current || submitting || batchChecking || batchError) return
    uploadLock.current = true
    setUploading(true)
    try {
      assertCertificationBatchOpen(batch)
      // v2 多产品：未选科目时不可提交
      if (batch?.products && batch.products.length > 1 && !batchProductId) {
        Taro.showToast({ title: '请先选择考试科目', icon: 'none' })
        return
      }
      const result = await Taro.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'] })
      const filePath = result.tempFilePaths[0]
      if (!filePath || !batchId) return
      assertCertificationBatchOpen(batch)
      Taro.showLoading({ title: '上传中', mask: true })
      const uploaded = await h3cService.uploadMaterial(filePath, batchId, materialType)
      if (materialType === 'coupon_proof') setCouponKey(uploaded.storage_key)
      else setStudentKey(uploaded.storage_key)
      Taro.showToast({ title: '上传成功', icon: 'success' })
    } catch (error) {
      if ((error as { errMsg?: string })?.errMsg?.includes('cancel')) return
      Taro.showToast({ title: error instanceof Error ? error.message : '上传失败，请重试', icon: 'none', duration: 3000 })
    } finally {
      Taro.hideLoading()
      uploadLock.current = false
      setUploading(false)
    }
  }

  const submit = async () => {
    if (!batch || submitting || uploadLock.current || batchChecking || batchError) return
    const current = certificationBatchState(batch)
    if (!current.canApply) { Taro.showToast({ title: current.message, icon: 'none' }); void loadBatch(); return }
    if (!identityVerified) {
      Taro.showToast({ title: '请先完成实名认证', icon: 'none', duration: 2000 })
      setTimeout(() => Taro.navigateTo({ url: `/${ROUTES.MINE_EDIT_PROFILE}` }), 500)
      return
    }
    if (BASE_FIELDS.some((field) => !form[field.key])) {
      Taro.showToast({ title: '请完整填写报名信息', icon: 'none' })
      return
    }
    if (!H3C_EDUCATIONS.includes(form.education)) {
      Taro.showToast({ title: '请选择学历', icon: 'none' })
      return
    }
    if (!isValidH3cPhone(form.phone)) {
      Taro.showToast({ title: '请输入正确的手机号', icon: 'none' })
      return
    }
    if (!/^\d{17}[\dXx]$/.test(form.candidate_idcard)) {
      Taro.showToast({ title: '请输入正确的身份证号', icon: 'none' })
      return
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      Taro.showToast({ title: '请输入正确的邮箱', icon: 'none' })
      return
    }
    if (type === 'coupon' && (!form.coupon_code || !couponKey)) {
      Taro.showToast({ title: '请上传优惠券证明', icon: 'none' })
      return
    }
    if (type === 'student') {
      const error = studentQualificationError(studentMethod, form.verify_code, studentKey)
      if (error) { Taro.showToast({ title: error, icon: 'none' }); return }
    }
    if (examOptionsLoading) {
      Taro.showToast({ title: '正在加载考试时间，请稍候', icon: 'none' })
      return
    }
    if (examOptionsError) {
      Taro.showToast({ title: '考试时间加载失败，请重试', icon: 'none' })
      return
    }
    if (examOptions.length > 0 && (!examScheduleId || !examDate || !examSlotId)) {
      Taro.showToast({ title: '请选择考试时间', icon: 'none' })
      return
    }
    if (!(await ensureAgreementSigned(
      'cert_registration',
      STRINGS.AGREEMENT_TYPE_CERT_REGISTRATION,
      '提交认证报名前，请先阅读并同意认证报名信息处理授权协议',
    ))) return
    setSubmitting(true)
    // Request subscribe message permission (best-effort).
    const subscribeTemplateId = process.env.TARO_APP_H3C_SUBSCRIBE_TMPL_ID || ''
    if (subscribeTemplateId) {
      try {
        // Taro 4.2's cross-platform declaration incorrectly makes the Alipay-only
        // entityIds field mandatory for the WeChat tmplIds form as well.
        const option = { tmplIds: [subscribeTemplateId] } as unknown as Parameters<
          typeof Taro.requestSubscribeMessage
        >[0]
        await Taro.requestSubscribeMessage(option)
      } catch {
        // User may decline; proceed regardless.
      }
    }

    try {
      assertCertificationBatchOpen(batch)
      const registration = await h3cService.createOrder({
        notice_hash: await confirmation.requireConfirmation(),
        batch_id: batch.id,
        batch_product_id: batchProductId || undefined,
        registration_type: type,
        candidate_name: form.candidate_name,
        gender: form.gender,
        candidate_idcard: form.candidate_idcard,
        school: form.school,
        address: form.address,
        phone: form.phone,
        email: form.email,
        education: form.education,
        first_name_en: form.first_name_en,
        last_name_en: form.last_name_en,
        coupon_code: type === 'coupon' ? form.coupon_code : null,
        verify_code: type === 'student' && studentMethod === 'online_code' ? form.verify_code.trim() : null,
        student_verification_method: type === 'student' ? studentMethod as H3cStudentVerificationMethod : null,
        coupon_proof_key: type === 'coupon' ? couponKey : null,
        student_proof_key: type === 'student' ? studentKey : null,
        ...(examScheduleId && examDate && examSlotId
          ? { exam_schedule_id: examScheduleId, exam_date: examDate, exam_slot_id: examSlotId }
          : {}),
      })
      clearEnrollmentDraft(draftScope(batch.id))
      if (registration.price_cents === 0) {
        Taro.redirectTo({ url: enrollmentDetailUrl('h3c', registration.id) })
      } else {
        Taro.navigateTo({ url: `/${ROUTES.REGISTRATION_CONFIRM}?order_id=${registration.order_id}` })
      }
    } catch (error) {
      Taro.showToast({ title: error instanceof Error ? error.message : '提交失败，请重试', icon: 'none', duration: 3000 })
    } finally {
      setSubmitting(false)
    }
  }

  // v2 多产品：价格从选中科目的产品级读取
  const selectedProduct = batch?.products?.find((bp) => bp.id === batchProductId)
  const price = selectedProduct
    ? (type === 'coupon' ? selectedProduct.coupon_price_cents
       : type === 'student' ? selectedProduct.student_price_cents
       : selectedProduct.full_price_cents) ?? 0
    : batch?.prices.find((item) => item.registration_type === type)?.price_cents ?? 0

  return (
    <AuthGuard>
      <View className={styles.page}>
        <PageHeader title='H3C 报名表单' shouldShowBack />
        <View className={styles.body}>
          <ConfirmationSummary vendor='h3c' batchId={batchId} type={type} notice={confirmation.notice} contact={form} disabled={submitting || uploading} onNoticeConfirmed={confirmation.acceptNotice} />
          <View className={styles.card}>
            <Text className={styles.title}>{batch?.name || (batchChecking ? '加载考试批次中...' : '批次不可用')}</Text>
            {batch && <Text className={styles.remark}>{formatCertificationApplyRange(batch)}</Text>}
            {!availability.canApply && !batchChecking && <Text className={styles.remark}>{availability.message}</Text>}
            {batchError && <Text className={styles.remark}>{batchError}</Text>}
            <Text className={styles.remark} onClick={() => void loadBatch()}>{batchChecking ? '正在核验批次状态…' : '刷新批次状态'}</Text>
          </View>

          {/* v2 多产品：选科目（batch.products 长度 > 1 时显示） */}
          {batch?.products && batch.products.length > 1 && (
            <View className={styles.card}>
              <Text className={styles.title}>选择考试科目</Text>
              {batch.products.map((bp) => (
                <View
                  key={bp.id}
                  className={`${styles.subjectCard} ${batchProductId === bp.id ? styles.subjectActive : ''}`}
                  onClick={() => { if (!uploading && !submitting) setBatchProductId(bp.id) }}
                >
                  <Text className={styles.subjectName}>{bp.product_name}</Text>
                  <View className={styles.subjectPrices}>
                    <Text className={styles.subjectPrice}>考券 ¥{((bp.coupon_price_cents ?? 0) / 100).toFixed(0)}</Text>
                    <Text className={styles.subjectPrice}>学生 ¥{((bp.student_price_cents ?? 0) / 100).toFixed(0)}</Text>
                    <Text className={styles.subjectPrice}>全额 ¥{((bp.full_price_cents ?? 0) / 100).toFixed(0)}</Text>
                  </View>
                  {batchProductId === bp.id && <Text className={styles.subjectCheck}>✓ 已选</Text>}
                </View>
              ))}
              {batchProductId === 0 && <Text className={styles.remark}>请先选择考试科目，再选择报名类型</Text>}
            </View>
          )}

          <View className={styles.card}>
            <Text className={styles.title}>报名类型</Text>
            <View className={styles.grid}>
              {(Object.keys(TYPE_LABELS) as H3cRegistrationType[]).map((key) => (
                <View key={key} className={`${styles.typeButton} ${type === key ? styles.typeActive : ''}`} onClick={() => { if (!uploading && !submitting) setType(key) }}>
                  {TYPE_LABELS[key]}
                </View>
              ))}
            </View>
            <Text className={styles.desc}>{TYPE_DESCRIPTIONS[type]}</Text>
            <Text className={styles.desc}>学生报名仅限大学学籍处于在读状态，并学信网可查。</Text>
            <View className={styles.row}>
              <Text className={styles.label}>应付金额</Text>
              <Text className={styles.price}>{(price / 100).toFixed(2)} 元</Text>
            </View>
          </View>

          <View className={styles.card}>
            <Text className={styles.title}>选择考试时间</Text>
            <Text className={styles.remark}>报名时直接选择考场计划、考试日期和时段；每位考生仅可改期一次，且须在原考试日期之前。</Text>
            {examOptionsLoading && <Text className={styles.remark}>正在加载可选考试时间…</Text>}
            {examOptionsError && <Text className={styles.remark} onClick={() => setExamRetry(value => value + 1)}>{examOptionsError}，点击重试</Text>}
            {!examOptionsLoading && !examOptionsError && examOptions.length === 0 && (
              <Text className={styles.remark}>当前科目暂无可选考试时间，可先提交报名，审核通过后再预约。</Text>
            )}
            {examOptions.length > 0 && <>
              <View className={styles.field}>
                <Text className={styles.label}>考场计划 *</Text>
                <Picker mode='selector' range={examOptions.map(item => item.name)} disabled={uploading || submitting} onChange={event => {
                  const next = examOptions[Number(event.detail.value)]
                  if (!next) return
                  setExamScheduleId(next.id)
                  setExamDate('')
                  setExamSlotId(0)
                }}>
                  <View className={`${styles.input} ${styles.pickerValue}`}>{selectedExamSchedule?.name || '请选择考场计划'}</View>
                </Picker>
                {selectedExamSchedule?.exam_location && <Text className={styles.remark}>考试地点：{selectedExamSchedule.exam_location}</Text>}
              </View>
              <View className={styles.field}>
                <Text className={styles.label}>考试日期 *</Text>
                <Picker mode='selector' range={selectedExamSchedule?.dates.map(item => item.date) || []} disabled={!selectedExamSchedule || uploading || submitting} onChange={event => {
                  const next = selectedExamSchedule?.dates[Number(event.detail.value)]
                  if (!next) return
                  setExamDate(next.date)
                  setExamSlotId(0)
                }}>
                  <View className={`${styles.input} ${styles.pickerValue}`}>{examDate || '请选择考试日期'}</View>
                </Picker>
              </View>
              <View className={styles.field}>
                <Text className={styles.label}>考试时段 *</Text>
                <Picker mode='selector' range={selectedExamDate?.slots.map(item => `${item.label}（${item.remaining < 0 ? '不限' : `剩余${item.remaining}`}）`) || []} disabled={!selectedExamDate || uploading || submitting} onChange={event => {
                  const next = selectedExamDate?.slots[Number(event.detail.value)]
                  if (next) setExamSlotId(next.slot_id)
                }}>
                  <View className={`${styles.input} ${styles.pickerValue}`}>{selectedExamSlot ? `${selectedExamSlot.label}（${selectedExamSlot.remaining < 0 ? '不限' : `剩余${selectedExamSlot.remaining}`}）` : '请选择考试时段'}</View>
                </Picker>
              </View>
            </>}
          </View>

          <View className={styles.card}>
            <Text className={styles.title}>基础信息</Text>
            <Text className={styles.remark}>带 * 为必填项，填写内容与官方报名模板保持一致</Text>
            {BASE_FIELDS.map((field) => (
              <View key={field.key} className={styles.field}>
                <View className={styles.labelRow}>
                  {field.required && <Text className={styles.required}>*</Text>}
                  <Text className={styles.label}>{field.label}</Text>
                </View>
                {field.key === 'education' ? <>
                  <Picker mode='selector' range={H3C_EDUCATIONS} value={Math.max(0, H3C_EDUCATIONS.indexOf(form.education))}
                    onChange={event => { update('education', H3C_EDUCATIONS[Number(event.detail.value)]); setEducationHint('') }}>
                    <View className={`${styles.input} ${styles.pickerValue}`}>{form.education || '请选择学历'}</View>
                  </Picker>
                  {educationHint && <Text className={styles.remark}>{educationHint}</Text>}
                </> : field.key === 'candidate_name' || field.key === 'candidate_idcard' ? (identityVerified ? <Input
                  className={`${styles.input} ${styles.inputDisabled}`}
                  placeholder={field.placeholder}
                  placeholderClass={styles.placeholder}
                  value={form[field.key]}
                  disabled
                  onInput={(event) => update(field.key, event.detail.value)}
                /> : <View className={`${styles.input} ${styles.inputDisabled} ${styles.pickerValue}`} onClick={goRealname}>
                  <Text className={styles.placeholder}>{field.placeholder}（点击前往实名认证）</Text>
                </View>) : <Input
                  className={styles.input}
                  placeholder={field.placeholder}
                  placeholderClass={styles.placeholder}
                  value={form[field.key]}
                  onInput={(event) => update(field.key, event.detail.value)}
                />}
                {field.remark && <Text className={styles.remark}>{(field.key === 'candidate_name' || field.key === 'candidate_idcard') && !identityVerified ? '实名认证通过后自动带出；点击上方栏目前往实名认证' : field.remark}</Text>}
              </View>
            ))}
          </View>

          {type === 'coupon' && (
            <View className={styles.card}>
              <Text className={styles.title}>考券材料</Text>
              <View className={styles.field}>
                <View className={styles.labelRow}>
                  <Text className={styles.required}>*</Text>
                  <Text className={styles.label}>考券号</Text>
                </View>
                <Input
                  className={styles.input}
                  placeholder='请输入考券号'
                  placeholderClass={styles.placeholder}
                  value={form.coupon_code}
                  onInput={(event) => update('coupon_code', event.detail.value)}
                />
                <Text className={styles.remark}>参加新华三大赛获奖、由厂商赠送的考券号</Text>
              </View>
              <View className={styles.uploadBox} onClick={() => chooseMaterial('coupon_proof')}>
                <Text className={couponKey ? styles.uploaded : ''}>{couponKey ? '优惠券证明已上传' : '上传 JPG 优惠券证明'}</Text>
              </View>
              <Text className={styles.remark}>学生/内部员工优惠券需提供证明图片，JPG 格式</Text>
            </View>
          )}

          {type === 'student' && (
            <View className={styles.card}>
              <Text className={styles.title}>学生材料</Text>
              <Text className={styles.label}>学生资格核验方式 *</Text>
              <RadioGroup onChange={event => {
                if (uploadLock.current || submitting || event.detail.value === studentMethod) return
                setStudentMethod(event.detail.value as H3cStudentVerificationMethod)
                setStudentKey('')
                update('verify_code', '')
              }}>
                {H3C_STUDENT_METHODS.map(item => <Label key={item.value} className={styles.methodOption}>
                  <Radio value={item.value} checked={studentMethod === item.value} disabled={uploading || submitting} />
                  <Text>{item.label}</Text>
                </Label>)}
              </RadioGroup>
              {studentMethod === 'online_code' && <>
              <View className={styles.field}>
                <View className={styles.labelRow}>
                  <Text className={styles.required}>*</Text>
                  <Text className={styles.label}>学信网在线验证码</Text>
                </View>
                <Input
                  className={styles.input}
                  placeholder='请输入学信网在线验证码'
                  placeholderClass={styles.placeholder}
                  value={form.verify_code}
                  onInput={(event) => update('verify_code', event.detail.value)}
                />
                <DocumentActions scene={H3C_STUDENT_XUEXIN_GUIDE_SCENE} title={guideSlot?.entry_text || DEFAULT_H3C_XUEXIN_GUIDE_ENTRY_TEXT} previewLabel='预览教程' controller={documentActions} disabled={submitting} />
                <Text className={styles.remark}>学信网在线验证码必填；请先按教程查询并复制验证码。</Text>
              </View>
              </>}
              {studentMethod && <>
              <Text className={styles.label}>{studentProofLabel(studentMethod)} *</Text>
              <View className={styles.uploadBox} onClick={() => chooseMaterial('student_proof')}>
                <Text className={studentKey ? styles.uploaded : ''}>{uploading ? '上传中…' : studentKey ? `${studentProofLabel(studentMethod)}已上传` : `上传 JPG ${studentProofLabel(studentMethod)}`}</Text>
              </View>
              <Text className={styles.remark}>{studentMethod === 'online_code'
                ? '上传清晰身份证人像面，用于核验学籍信息。'
                : '请上传有学院盖章的学籍证图片。'} JPG格式，切换核验方式后需重新上传。</Text>
              </>}
            </View>
          )}

          <Button
            variant='gradient'
            size='lg'
            disabled={!identityVerified || !availability.canApply || batchChecking || Boolean(batchError) || submitting || uploading}
            onClick={submit}
          >
            {!availability.canApply ? availability.action : batchChecking || batchError ? '请先核验批次状态' : identityVerified
              ? submitting ? '提交中...' : price === 0 ? '提交报名' : '提交报名，前往付款'
              : '请先完成实名认证'}
          </Button>
        </View>
      </View>
    </AuthGuard>
  )
}
