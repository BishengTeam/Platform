import { OFFLINE_PAYMENT_LABELS as labels } from '@/utils/offlinePayment'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { AuthGuard } from '@/components/AuthGuard'
import { PageHeader } from '@/components/PageHeader'
import { RefreshableScrollView } from '@/components/RefreshableScrollView'
import {
  CompetitionRegForm,
  isFixedFieldAlias,
  validateCompetitionRegForm,
  type CompetitionRegFormValues,
} from '@/components/CompetitionRegForm'
import { getOrderDetail } from '@/services/dataService'
import type { OrderDetail } from '@/types/orders'
import { JourneyPanel } from '@/components/CertificationEnrollment/JourneyPanel'
import { ROUTES } from '@/constants/routes'
import { h3cService } from '@/services/h3cService'
import {
  getMyCompetitionRegistrations,
  updateCompetitionRegistration,
} from '@/services/zoneService'
import { formatDateTime } from '@/utils/format'
import {
  nispService,
  type NispMaterialType,
  type NispRegistration,
} from '@/services/nispService'
import {
  rensheService,
  type RensheApplicationDetail,
  type RenshePlan,
} from '@/services/rensheService'
import type { H3cExamBooking, H3cRegistration } from '@/types/h3c'
import { H3C_STUDENT_METHODS, studentProofLabel, type H3cStudentVerificationMethod } from '@/utils/h3cStudent'
import type { CompetitionMyRegistration } from '@/types'
import sharedStyles from './registrations.module.scss'
import styles from './registration-detail.module.scss'
import { CHANGE_LABELS, correctionAvailable } from '@/utils/rensheGraduated'
import { nispContactFieldError } from '@/utils/nispForm'
import { H3C_REGISTRATION_TYPE_LABELS, isValidH3cPhone } from '@/utils/h3cRegistration'
import { correctionDeadlineState } from '@/utils/correctionDeadline'
import { useCertificationBatchClock } from '@/hooks/useCertificationBatchClock'
import { readRegistrationPreview, type RegistrationPreview } from '@/utils/registrationPreview'

function PaymentProgress({ orderId, onLoaded }: { orderId: number; onLoaded: (order: OrderDetail) => void }) {
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => { try { const value = await getOrderDetail(orderId); if (!value) throw new Error('订单不存在'); setOrder(value); onLoaded(value); setError('') } catch { setError('付款进度加载失败，点击重试') } }, [orderId, onLoaded])
  useEffect(() => { void load() }, [load])
  return <View><View className={sharedStyles.row}><Text className={sharedStyles.label}>付款进度</Text><Text className={sharedStyles.value} onClick={() => void load()}>{error || (!order ? '加载中…' : order.paymentStatusLabel || (order.status === 'closed' ? order.offlineStatus === 'exception' ? labels.exception : labels.closed : labels[order.offlineStatus || ''] || (['paid', 'completed'].includes(order.status) ? '付款已确认' : '请查看订单')))}</Text></View><Text className={styles.paymentLink} onClick={() => void Taro.navigateTo({ url: `/${ROUTES.ORDER_DETAIL}?order_id=${orderId}` })}>查看订单付款进度</Text></View>
}

type RegistrationKind = 'h3c' | 'nisp' | 'competition' | 'renshe'
type H3cRegistrationDetail = H3cRegistration & { kind: 'H3C' }
type NispRegistrationDetail = NispRegistration & {
  kind: 'NISP'
  levelLabel: string
}
type CertificationRegistrationDetail = H3cRegistrationDetail | NispRegistrationDetail

const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  pending_payment: { label: '待付款核验', cls: sharedStyles.statusPending },
  pending_review: { label: '审核中', cls: sharedStyles.statusReview },
  rejected_awaiting_resubmission: { label: '待补交材料', cls: sharedStyles.statusRejected },
  pending_refund_confirmation: { label: '待确认退款', cls: sharedStyles.statusPending },
  refund_processing: { label: '退款中', cls: sharedStyles.statusPending },
  approved: { label: '初审通过', cls: sharedStyles.statusApproved },
  final_approved: { label: '终审通过', cls: sharedStyles.statusApproved },
  refunded_closed: { label: '已退款关闭', cls: sharedStyles.statusNeutral },
  cancelled: { label: '已取消', cls: sharedStyles.statusNeutral },
  draft: { label: '草稿', cls: sharedStyles.statusNeutral },
  pending_initial_review: { label: '待初审', cls: sharedStyles.statusReview },
  initial_rejected: { label: '待补正 · 初审退回', cls: sharedStyles.statusRejected },
  pending_external_review: { label: '待外审', cls: sharedStyles.statusReview },
  external_rejected: { label: '待补正 · 外审退回', cls: sharedStyles.statusRejected },
  external_approved: { label: '外审通过', cls: sharedStyles.statusApproved },
  closed: { label: '已关闭', cls: sharedStyles.statusNeutral },
}

const TYPE_LABELS = H3C_REGISTRATION_TYPE_LABELS
const H3C_BOOKING_ELIGIBLE_STATUSES = ['approved', 'final_approved']

const FIELD_LABELS: Record<string, string> = {
  candidate_name: '姓名',
  gender: '性别',
  candidate_idcard: '身份证号',
  school: '学校',
  address: '地址',
  phone: '手机号',
  email: '邮箱',
  education: '学历',
  first_name_en: '英文名',
  last_name_en: '英文姓',
  student_verification_method: '学生资格核验方式',
  name: '姓名',
  pinyin: '拼音',
  major: '专业',
  id_card: '身份证号',
  province: '报考省份',
  training_type: '培训类型',
  birth_date: '出生日期',
  institution: '培训机构',
  age: '年龄',
  zip_code: '邮编',
}

const NISP_MATERIAL_LABELS: Record<NispMaterialType, string> = {
  id_card_both_sides: '身份证双面',
  portrait_photo: '证件照',
  xuexin_report: '学籍报告',
  application_form: '申请表',
}

function parseRegistrationKind(value: string | undefined): RegistrationKind | null {
  if (
    value === 'h3c'
    || value === 'nisp'
    || value === 'competition'
    || value === 'renshe'
  ) return value
  return null
}

function formatExamDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d} ${h}:${min}`
}

function snapshotText(
  snapshot: Record<string, unknown> | undefined,
  key: string,
): string | null {
  const value = snapshot?.[key]
  return value === undefined || value === null || value === '' ? null : String(value)
}

function snapshotEntries(snapshot: Record<string, unknown>) {
  return Object.entries(snapshot)
    .filter(([key]) => key !== 'exam_date' && key !== 'exam_location' && FIELD_LABELS[key])
    .map(([key, value]) => ({ label: FIELD_LABELS[key], value: key === 'student_verification_method'
      ? H3C_STUDENT_METHODS.find(item => item.value === value)?.label || '-' : String(value ?? '-') }))
}

function isUserCancelled(error: unknown): boolean {
  return Boolean((error as { errMsg?: string } | null)?.errMsg?.includes('cancel'))
}

function findCurrentBooking(
  rows: H3cExamBooking[],
  registrationId: number,
): H3cExamBooking | null {
  const exact = rows.find(
    item => item.registration_id === registrationId && item.status === 'booked'
  )
  if (exact) return exact
  // Compatibility with older booking-list payloads that omitted registration_id.
  // New payloads stay exact so two H3C subjects do not display each other's booking.
  const rowsHaveRegistrationIds = rows.some(
    item => Number.isSafeInteger(item.registration_id)
  )
  if (rowsHaveRegistrationIds || rows.length === 0) return null
  return rows.find(item => item.status === 'booked') || null
}

async function chooseNispFile(materialType: NispMaterialType): Promise<string> {
  if (materialType === 'portrait_photo') {
    const result = await Taro.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
    })
    return result.tempFilePaths[0] || ''
  }

  const result = await Taro.chooseMessageFile({
    count: 1,
    type: 'file',
    extension: ['pdf'],
  })
  return result.tempFiles[0]?.path || ''
}

function competitionEditValues(
  registration: CompetitionMyRegistration,
): CompetitionRegFormValues {
  return {
    school: registration.school || '',
    real_name: registration.real_name || '',
    phone: registration.phone || '',
    // 别名键（name/school/phone_number）由固定三项承载，回填时剔除避免重复
    custom: Object.fromEntries(
      Object.entries(registration.custom_field_values || {}).filter(([key]) => !isFixedFieldAlias(key)),
    ),
  }
}

export default function RegistrationDetailPage() {
  const [progressOrder, setProgressOrder] = useState<OrderDetail | null>(null)
  const cancellable = Boolean(progressOrder && progressOrder.status === "pending" && (progressOrder.paymentChannel !== "bank_transfer" || progressOrder.offlineStatus === "awaiting_proof"))
  const { params } = useRouter()
  const kind = parseRegistrationKind(params?.type)
  const registrationId = Number(params?.id)
  const previewKey = kind ? `${kind}-${registrationId}` : ''

  const [certRegistration, setCertRegistration] = useState<CertificationRegistrationDetail | null>(null)
  const [rensheRegistration, setRensheRegistration] = useState<RensheApplicationDetail | null>(null)
  const [renshePlan, setRenshePlan] = useState<RenshePlan | null>(null)
  const [competitionRegistration, setCompetitionRegistration] = useState<CompetitionMyRegistration | null>(null)
  const [editValues, setEditValues] = useState<CompetitionRegFormValues>({
    school: '',
    real_name: '',
    phone: '',
    custom: {},
  })
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<RegistrationPreview | null>(() => (
    previewKey ? readRegistrationPreview(previewKey) : null
  ))
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [examBooking, setExamBooking] = useState<H3cExamBooking | null>(null)
  const firstBookingShow = useRef(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)

    if (!kind || !Number.isInteger(registrationId) || registrationId <= 0) {
      setCertRegistration(null)
      setCompetitionRegistration(null)
      setRensheRegistration(null)
      setRenshePlan(null)
      setError('报名链接无效')
      setLoading(false)
      return
    }

    try {
      setCertRegistration(null)
      setCompetitionRegistration(null)

      if (kind === 'h3c') {
        const detail = await h3cService.getRegistration(registrationId)
        setCertRegistration({ ...detail, kind: 'H3C' })
        setPreview(null)
        return
      }

      if (kind === 'nisp') {
        const detail = await nispService.getRegistration(registrationId)
        setCertRegistration({
          ...detail,
          kind: 'NISP',
          levelLabel: detail.level === '1' ? '一级' : '二级',
        })
        setPreview(null)
        return
      }

      if (kind === 'renshe') {
        const detail = await rensheService.getApplication(registrationId)
        setRensheRegistration(detail)
        setRenshePlan(detail.plan)
        setPreview(null)
        return
      }

      const competitions = await getMyCompetitionRegistrations()
      const detail = competitions.find(item => item.id === registrationId)
      if (!detail) {
        setError('报名记录不存在或已失效')
        return
      }
      setCompetitionRegistration(detail)
      setEditValues(competitionEditValues(detail))
      setPreview(null)
    } catch {
      setError('加载失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }, [kind, registrationId])

  useEffect(() => {
    void load()
  }, [load])

  const loadExamBooking = useCallback(async () => {
    if (
      certRegistration?.kind !== 'H3C'
      || !H3C_BOOKING_ELIGIBLE_STATUSES.includes(certRegistration.status)
    ) {
      setExamBooking(null)
      return
    }
    try {
      const rows = await h3cService.listExamBookings()
      setExamBooking(findCurrentBooking(rows, certRegistration.id))
    } catch {
      setExamBooking(null)
    }
  }, [certRegistration?.id, certRegistration?.kind, certRegistration?.status])

  useEffect(() => {
    firstBookingShow.current = true
    void loadExamBooking()
  }, [loadExamBooking])

  useDidShow(() => {
    if (firstBookingShow.current) {
      firstBookingShow.current = false
      return
    }
    void loadExamBooking()
  })

  const correctionNow = useCertificationBatchClock([], load, kind === 'h3c' || kind === 'nisp' || Boolean(rensheRegistration?.correction_due_at), [
    certRegistration?.pending_correction?.due_at || certRegistration?.resubmission_due_at,
    rensheRegistration?.correction_due_at,
  ])
  const correctionDeadline = correctionDeadlineState(certRegistration, correctionNow)
  const rensheCorrectionDeadline = correctionDeadlineState(
    rensheRegistration?.correction_due_at
      ? { status: 'rejected_awaiting_resubmission', correction_due_at: rensheRegistration.correction_due_at }
      : null,
    correctionNow,
  )

  const promptCorrectionField = async (
    field: string,
    currentValue: string,
  ): Promise<string | null> => {
    const labels: Record<string, string> = {
      phone: '手机号', email: '邮箱', school: '学校/单位', address: '通信地址',
      verify_code: '学籍验证码', pinyin: '拼音', major: '专业', province: '报考省份',
      gender: '性别', age: '年龄', education: '最高学历', zip_code: '邮编',
    }
    const result = await Taro.showModal({
      title: `补正${labels[field] || field}`,
      editable: true,
      placeholderText: `请输入正确的${labels[field] || field}`,
      content: currentValue,
      confirmText: '确定',
      cancelText: '取消',
    } as never)
    const editableResult = result as unknown as { confirm?: boolean; content?: string }
    if (!editableResult.confirm) return null
    return String(editableResult.content || '').trim()
  }

  const uploadH3c = async (registration: H3cRegistration): Promise<boolean> => {
    const correction = registration.pending_correction
    const fieldValues: Record<string, string | null> = {}
    const verificationCorrection = registration.registration_type === 'student' && (
      correction?.allowed_fields.some(field => ['verify_code', 'student_verification_method'].includes(field))
      || correction?.allowed_material_types?.includes('student_proof')
    )
    let verificationMethod: H3cStudentVerificationMethod | undefined
    if (verificationCorrection) {
      try {
        const selected = await Taro.showActionSheet({ itemList: H3C_STUDENT_METHODS.map(item => item.label) })
        verificationMethod = H3C_STUDENT_METHODS[selected.tapIndex].value
      } catch (error) {
        if (isUserCancelled(error)) return false
        throw error
      }
      if (verificationMethod === 'online_code') {
        const code = await promptCorrectionField('verify_code', String(registration.candidate_snapshot.verify_code || ''))
        if (code === null) return false
        if (!code) { Taro.showToast({ title: '请填写学信网在线验证码', icon: 'none' }); return false }
        fieldValues.verify_code = code
      } else fieldValues.verify_code = null
    }
    for (const field of correction?.allowed_fields || []) {
      if (verificationCorrection && ['verify_code', 'student_verification_method'].includes(field)) continue
      const value = await promptCorrectionField(
        field,
        String(registration.candidate_snapshot[field] ?? ''),
      )
      if (value === null || !value) return false
      if (field === 'phone' && !isValidH3cPhone(value)) {
        Taro.showToast({ title: '请输入正确的手机号', icon: 'none' })
        return false
      }
      fieldValues[field] = value
    }

    const materialTypes = [...new Set((
      correction?.allowed_material_types
      ?? registration.latest_review?.rejected_material_types
      ?? []
    ).filter(type => type === 'coupon_proof' || type === 'student_proof').concat(verificationCorrection ? ['student_proof'] : []))]
    const materialValues: Record<string, string> = {}
    for (const materialType of materialTypes) {
      try {
        Taro.showToast({ title: `请选择${materialType === 'student_proof' ? studentProofLabel(verificationMethod) : '考券证明图片'}`, icon: 'none' })
        const result = await Taro.chooseImage({
          count: 1,
          sizeType: ['compressed'],
          sourceType: ['album', 'camera'],
        })
        const filePath = result.tempFilePaths[0]
        if (!filePath) return false
        Taro.showLoading({ title: '上传中', mask: true })
        const uploaded = await h3cService.uploadMaterial(
          filePath, registration.batch_id, materialType,
        )
        materialValues[materialType] = uploaded.storage_key
      } catch (err) {
        if (isUserCancelled(err)) return false
        throw err
      } finally {
        Taro.hideLoading()
      }
    }

    await h3cService.resubmitMaterials(registration.id, {
      ...fieldValues,
      student_verification_method: verificationMethod,
      coupon_proof_key: materialValues.coupon_proof ?? null,
      student_proof_key: materialValues.student_proof ?? null,
    })
    return true
  }

  const uploadNisp = async (registration: NispRegistration): Promise<boolean> => {
    const correction = registration.pending_correction
    const fieldValues: Record<string, string> = {}
    for (const field of correction?.allowed_fields || []) {
      const value = await promptCorrectionField(
        field,
        String(registration.candidate_snapshot[field] ?? ''),
      )
      if (value === null || !value) return false
      const error = nispContactFieldError(field, value)
      if (error) {
        Taro.showToast({ title: error, icon: 'none' })
        return false
      }
      fieldValues[field] = value
    }

    const materialTypes = (
      correction?.allowed_material_types
      ?? registration.latest_review?.rejected_material_types
      ?? []
    ).filter((type): type is NispMaterialType => type in NISP_MATERIAL_LABELS)
    const payload: Partial<Record<NispMaterialType, string>> = {}
    for (const materialType of materialTypes) {
      Taro.showToast({ title: `请选择${NISP_MATERIAL_LABELS[materialType]}`, icon: 'none' })
      let filePath = ''
      try {
        filePath = await chooseNispFile(materialType)
      } catch (err) {
        if (isUserCancelled(err)) return false
        throw err
      }
      if (!filePath) return false

      Taro.showLoading({ title: '上传中', mask: true })
      try {
        const uploaded = await nispService.uploadMaterial(filePath, materialType)
        payload[materialType] = uploaded.storage_key
      } finally {
        Taro.hideLoading()
      }
    }

    await nispService.resubmitMaterials(registration.id, {
      pinyin: fieldValues.pinyin ?? null,
      phone: fieldValues.phone ?? null,
      email: fieldValues.email ?? null,
      school: fieldValues.school ?? null,
      major: fieldValues.major ?? null,
      province: fieldValues.province ?? null,
      gender: fieldValues.gender ?? null,
      age: fieldValues.age ? Number(fieldValues.age) : null,
      education: fieldValues.education ?? null,
      address: fieldValues.address ?? null,
      zip_code: fieldValues.zip_code ?? null,
      id_card_both_sides_key: payload.id_card_both_sides ?? null,
      portrait_photo_key: payload.portrait_photo ?? null,
      xuexin_report_key: payload.xuexin_report ?? null,
      application_form_key: payload.application_form ?? null,
    })
    return true
  }

  const submitCorrection = async () => {
    if (!certRegistration || actionLoading) return
    if (correctionDeadlineState(certRegistration)?.expired) {
      Taro.showToast({ title: '补正期限已过，请联系管理员', icon: 'none' })
      void load()
      return
    }
    setActionLoading(true)
    try {
      const submitted = certRegistration.kind === 'H3C'
        ? await uploadH3c(certRegistration)
        : await uploadNisp(certRegistration)
      if (!submitted) return
      Taro.showToast({ title: '补正已提交', icon: 'success' })
      await load()
    } catch (err) {
      Taro.showToast({
        title: err instanceof Error ? err.message : '提交失败',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      setActionLoading(false)
    }
  }

  const cancelPayment = () => {
    if (!certRegistration || actionLoading) return
    Taro.showModal({
      title: '取消报名',
      content: `确定要取消报名 ${certRegistration.registration_no} 吗？`,
      confirmText: '确定取消',
      cancelText: '再想想',
      success: async (res: { confirm?: boolean; content?: string }) => {
        if (!res.confirm) return
        setActionLoading(true)
        try {
          if (certRegistration.kind === 'H3C') {
            await h3cService.cancelPayment(certRegistration.id)
          } else {
            await nispService.cancelPayment(certRegistration.id)
          }
          Taro.showToast({ title: '已取消', icon: 'success' })
          await load()
        } catch (err) {
          Taro.showToast({
            title: err instanceof Error ? err.message : '取消失败',
            icon: 'none',
          })
        } finally {
          setActionLoading(false)
        }
      },
    })
  }

  const saveCompetitionEdit = async () => {
    if (!competitionRegistration || savingEdit) return
    const validationError = validateCompetitionRegForm(
      editValues,
      competitionRegistration.custom_fields,
    )
    if (validationError) {
      Taro.showToast({ title: validationError, icon: 'none' })
      return
    }

    setSavingEdit(true)
    try {
      await updateCompetitionRegistration(competitionRegistration.id, {
        school: editValues.school.trim(),
        real_name: editValues.real_name.trim(),
        phone: editValues.phone.trim(),
        custom_field_values:
          Object.keys(editValues.custom).length > 0 ? editValues.custom : undefined,
      })
      Taro.showToast({ title: '已保存', icon: 'success' })
      await load()
    } catch (err) {
      Taro.showToast({
        title: err instanceof Error ? err.message : '保存失败',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      setSavingEdit(false)
    }
  }

  const cancelRenshePayment = () => {
    if (!rensheRegistration || actionLoading) return
    Taro.showModal({
      title: '取消待支付报名',
      content: '确定取消本次职业技能等级认证报名吗？已填写的版本历史会保留。',
      confirmText: '确定取消',
      cancelText: '再想想',
      success: async (res) => {
        if (!res.confirm || !rensheRegistration) return
        setActionLoading(true)
        try {
          await rensheService.cancelPayment(rensheRegistration.id)
          Taro.showToast({ title: '已取消', icon: 'success' })
          await load()
        } catch (error) {
          Taro.showToast({
            title: error instanceof Error ? error.message : '取消失败',
            icon: 'none',
          })
        } finally {
          setActionLoading(false)
        }
      },
    })
  }

  const requestRensheRefund = () => {
    if (!rensheRegistration || actionLoading) return
    Taro.showModal({
      title: '申请人社报名退款',
      editable: true,
      placeholderText: '请填写退款原因',
      confirmText: '提交申请',
      cancelText: '取消',
      success: async (res: { confirm?: boolean; content?: string }) => {
        if (!res.confirm || !rensheRegistration) return
        const reason = String((res as unknown as { content?: string }).content || '').trim()
        if (!reason) {
          Taro.showToast({ title: '请填写退款原因', icon: 'none' })
          return
        }
        setActionLoading(true)
        try {
          await rensheService.requestRefund(
            rensheRegistration.id,
            reason,
            rensheRegistration.status === 'external_approved' ? 'exception' : 'normal',
          )
          Taro.showToast({ title: '退款申请已提交', icon: 'success' })
          await load()
        } catch (error) {
          Taro.showToast({
            title: error instanceof Error ? error.message : '退款申请失败',
            icon: 'none',
            duration: 3000,
          })
        } finally {
          setActionLoading(false)
        }
      },
    } as never)
  }

  const copyNispLoginPhone = async (phone: string) => {
    try {
      await Taro.setClipboardData({ data: phone })
    } catch {
      Taro.showToast({ title: '复制失败，请手动记录', icon: 'none' })
    }
  }

  const registrationTypeLabel = certRegistration
    ? certRegistration.kind === 'H3C'
      ? TYPE_LABELS[certRegistration.registration_type] || certRegistration.registration_type
      : `NISP ${certRegistration.levelLabel}`
    : ''

  const registeredExamDate = certRegistration?.kind === 'NISP'
    ? snapshotText(certRegistration?.candidate_snapshot, 'exam_date')
    : null
  const registeredExamLocation = certRegistration?.kind === 'NISP'
    ? snapshotText(certRegistration?.candidate_snapshot, 'exam_location')
    : null
  const examDate = certRegistration?.kind === 'H3C'
    ? certRegistration.exam_date
    : certRegistration?.latest_exam_date || registeredExamDate
  const examLocation = certRegistration?.kind === 'H3C'
    ? examBooking?.exam_location || '以考试预约结果为准'
    : certRegistration?.latest_exam_location ?? registeredExamLocation
  const nispPhone = certRegistration?.kind === 'NISP'
    ? snapshotText(certRegistration.candidate_snapshot, 'phone')
    : null

  const showCorrectionAction = certRegistration?.status === 'rejected_awaiting_resubmission' && !correctionDeadline?.expired
  const showCancelAction = certRegistration?.status === 'pending_payment' && cancellable
  const showCompetitionSave = Boolean(competitionRegistration?.editable)
  const showRensheCorrection = Boolean(
    rensheRegistration
    && renshePlan && correctionAvailable(rensheRegistration, renshePlan),
  )
  // 草稿不是"补正"：填到一半退出后必须有回到表单继续填写的入口，否则报名详情是死路。
  const showRensheDraft = rensheRegistration?.status === 'draft'
  const showRensheCancel = rensheRegistration?.status === 'pending_payment' && cancellable
  const showRenshePay = rensheRegistration?.status === 'pending_payment'
    && Boolean(rensheRegistration.current_order_id)
  const showRensheRefund = Boolean(
    rensheRegistration
    && progressOrder && Number(progressOrder.amountPaid) > 0
    && rensheRegistration.current_order_status
    && ['paid', 'completed'].includes(rensheRegistration.current_order_status)
    && rensheRegistration.status !== 'closed'
    && !['requested', 'approved', 'processing', 'failed']
      .includes(rensheRegistration.current_refund_status || ''),
  )
  const openRensheForm = async (
    registration: RensheApplicationDetail,
    failureLabel: string,
  ) => {
    const project = registration.batch_project_id
      ? `&batch_project_id=${registration.batch_project_id}`
      : ''
    try {
      await Taro.navigateTo({
        url: `/${ROUTES.RENSHE_FORM}?plan_id=${registration.plan_id}&application_id=${registration.id}${project}`,
      })
    } catch {
      Taro.showToast({ title: `${failureLabel}页面打开失败，请重试`, icon: 'none' })
    }
  }
  const showActionFooter = Boolean(
    showCorrectionAction
    || showCancelAction
    || showCompetitionSave
    || showRensheCorrection
    || showRensheDraft
    || showRensheCancel
    || showRenshePay
    || showRensheRefund,
  )

  return (
    <AuthGuard>
      <View className={styles.page}>
        <PageHeader
          title={kind === 'competition' ? '竞赛报名详情' : kind === 'renshe' ? '职业技能等级认证报名详情' : '认证报名详情'}
          shouldShowBack
          fallbackUrl={`/${ROUTES.MINE_REGISTRATIONS}`}
        />
        <RefreshableScrollView
          className={`${styles.body} ${showActionFooter ? styles.bodyWithFooter : ''}`}
          onRefresh={load}
        >
          {loading && preview && (
            <View className={styles.contentCard}>
              <View className={styles.header}>
                <Text className={styles.title}>{preview.title}</Text>
                <Text className={`${sharedStyles.status} ${
                  preview.statusGroup === 'passed'
                    ? sharedStyles.statusApproved
                    : preview.statusGroup === 'closed'
                      ? sharedStyles.statusNeutral
                      : sharedStyles.statusPending
                }`}>
                  {preview.statusLabel}
                </Text>
              </View>
              {preview.extraRows.map(row => (
                <View key={row.label} className={sharedStyles.row}>
                  <Text className={sharedStyles.label}>{row.label}</Text>
                  <Text className={row.label === '金额' ? sharedStyles.amount : sharedStyles.value}>
                    {row.value}
                  </Text>
                </View>
              ))}
              <Text className={styles.previewLoading}>详情加载中...</Text>
            </View>
          )}
          {loading && !preview && <View className={styles.placeholder}>加载中...</View>}
          {!loading && !error && kind && kind !== 'competition' && (certRegistration || rensheRegistration?.current_order_id) && <JourneyPanel vendor={kind} id={registrationId} />}

          {!loading && error && (
            <View className={styles.placeholder}>
              <Text>{error}</Text>
              {kind && Number.isInteger(registrationId) && registrationId > 0 && (
                <View className={styles.retryBtn} onClick={() => { void load() }}>
                  <Text>重新加载</Text>
                </View>
              )}
            </View>
          )}

          {!loading && !error && certRegistration && (
            <View className={styles.contentCard}>
              <View className={styles.header}>
                <Text className={styles.title}>{certRegistration.registration_no}</Text>
                <Text className={`${sharedStyles.status} ${STATUS_CONFIG[certRegistration.status]?.cls || ''}`}>
                  {STATUS_CONFIG[certRegistration.status]?.label || certRegistration.status}
                </Text>
              </View>
              <Text className={styles.subtitle}>{registrationTypeLabel}</Text>

              {certRegistration.kind === 'H3C'
                && H3C_BOOKING_ELIGIBLE_STATUSES.includes(certRegistration.status) && (
                <View
                  className={`${styles.retryBtn} ${examBooking ? styles.viewBookingBtn : ''}`}
                  onClick={() => Taro.navigateTo({
                    url: `/${ROUTES.H3C_EXAM_BOOKING}?registration_id=${certRegistration.id}`,
                  })}
                >
                  <Text>
                    {examBooking
                      ? `📅 ${examBooking.exam_date.slice(0, 10)} ${examBooking.slot_label}`
                      : '预约考试日期'}
                  </Text>
                </View>
              )}

              {correctionDeadline && (
                <View className={`${sharedStyles.correctionNotice} ${correctionDeadline.expired ? sharedStyles.correctionExpired : ''}`}>
                  <Text className={sharedStyles.correctionDeadline}>补正截止：{correctionDeadline.label}</Text>
                  <Text>{correctionDeadline.message}</Text>
                </View>
              )}

              {certRegistration.status === 'rejected_awaiting_resubmission'
                && certRegistration.latest_review && (
                <View className={sharedStyles.rejectReason}>
                  <Text>
                    拒绝原因：{certRegistration.latest_review.reason_detail
                      || certRegistration.latest_review.reason_code
                      || '请联系客服'}
                  </Text>
                </View>
              )}

              {certRegistration.kind === 'NISP'
                && certRegistration.status === 'final_approved' && (
                <View className={sharedStyles.finalApprovedCard}>
                  <Text className={sharedStyles.finalApprovedTitle}>终审已通过</Text>
                  <Text className={sharedStyles.finalApprovedText}>
                    请前往 NISP 官网 www.cisp.cn 登录并查询证书信息。登录账号为报名时填写的手机号。
                  </Text>
                  <View className={sharedStyles.loginAccountRow}>
                    <Text className={sharedStyles.loginAccountLabel}>NISP 官网</Text>
                    <Text className={sharedStyles.loginAccountValue}>www.cisp.cn</Text>
                  </View>
                  <View className={sharedStyles.loginAccountRow}>
                    <Text className={sharedStyles.loginAccountLabel}>官网登录账号（手机号）</Text>
                    <Text className={sharedStyles.loginAccountValue}>{nispPhone || '-'}</Text>
                    {nispPhone && (
                      <View
                        className={sharedStyles.copyPhoneBtn}
                        onClick={() => { void copyNispLoginPhone(nispPhone) }}
                      >
                        <Text>复制</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}


              {certRegistration.status === 'approved' && (examDate || examLocation) && (
                <>
                  <Text className={sharedStyles.sectionTitle}>
                    {certRegistration.kind === 'NISP' ? '最新考试安排' : '考试安排'}
                  </Text>
                  {examDate && (
                    <View className={sharedStyles.row}>
                      <Text className={sharedStyles.label}>考试时间</Text>
                      <Text className={sharedStyles.value}>{formatExamDate(examDate)}</Text>
                    </View>
                  )}
                  {examLocation && (
                    <View className={sharedStyles.row}>
                      <Text className={sharedStyles.label}>考试地点</Text>
                      <Text className={sharedStyles.value}>{examLocation}</Text>
                    </View>
                  )}
                </>
              )}

              {certRegistration.status === 'approved'
                && certRegistration.kind === 'NISP'
                && (registeredExamDate || registeredExamLocation) && (
                <>
                  <Text className={sharedStyles.sectionTitle}>报名时安排</Text>
                  {registeredExamDate && (
                    <View className={sharedStyles.row}>
                      <Text className={sharedStyles.label}>考试时间</Text>
                      <Text className={sharedStyles.value}>{formatExamDate(registeredExamDate)}</Text>
                    </View>
                  )}
                  {registeredExamLocation && (
                    <View className={sharedStyles.row}>
                      <Text className={sharedStyles.label}>考试地点</Text>
                      <Text className={sharedStyles.value}>{registeredExamLocation}</Text>
                    </View>
                  )}
                </>
              )}

              {certRegistration && <PaymentProgress orderId={certRegistration.order_id} onLoaded={setProgressOrder} />}
              <Text className={sharedStyles.sectionTitle}>报名信息</Text>
              {snapshotEntries(certRegistration.candidate_snapshot).map((entry) => (
                <View className={sharedStyles.row} key={entry.label}>
                  <Text className={sharedStyles.label}>{entry.label}</Text>
                  <Text className={sharedStyles.value}>{entry.value}</Text>
                </View>
              ))}

              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>订单号</Text>
                <Text className={sharedStyles.value}>
                  {certRegistration.out_trade_no || '-'}
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>报名金额</Text>
                <Text className={sharedStyles.value}>
                  {(certRegistration.price_cents / 100).toFixed(2)} 元
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>报名时间</Text>
                <Text className={sharedStyles.value}>
                  {formatDateTime(certRegistration.created_at, '-')}
                </Text>
              </View>
            </View>
          )}

          {!loading && !error && rensheRegistration && (
            <View className={styles.contentCard}>
              <View className={styles.header}>
                <Text className={styles.title}>
                  {renshePlan?.name || `职业技能等级认证报名 #${rensheRegistration.id}`}
                </Text>
                <Text className={`${sharedStyles.status} ${STATUS_CONFIG[rensheRegistration.status]?.cls || ''}`}>
                  {STATUS_CONFIG[rensheRegistration.status]?.label || rensheRegistration.status}
                </Text>
              </View>
              <Text className={styles.subtitle}>
                {renshePlan?.occupation_name || '职业技能等级认证'}
              </Text>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>技能等级</Text>
                <Text className={sharedStyles.value}>{renshePlan?.skill_level || '待核实'}</Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>考试 / 申报</Text>
                <Text className={sharedStyles.value}>
                  {renshePlan?.exam_type || '待核实'} · {renshePlan?.application_type || '待核实'}
                </Text>
              </View>

              {rensheRegistration.latest_rejection_reason && (
                <View className={sharedStyles.rejectReason}>
                  <Text>
                    {rensheRegistration.latest_rejection_stage === 'external' ? '外审退回' : '初审退回'}：
                    {rensheRegistration.latest_rejection_reason}
                  </Text>
                </View>
              )}
              {Boolean(rensheRegistration.required_changes?.length) && (
                <View className={sharedStyles.rejectReason}>
                  <Text>待修改项：{rensheRegistration.required_changes?.map(key => CHANGE_LABELS[key] || key).join('、')}</Text>
                </View>
              )}

              <Text className={sharedStyles.sectionTitle}>报名信息</Text>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>联系电话</Text>
                <Text className={sharedStyles.value}>
                  {rensheRegistration.draft_data?.contact_phone || '-'}
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>电子邮箱</Text>
                <Text className={sharedStyles.value}>
                  {rensheRegistration.draft_data?.email || '-'}
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>通讯地址</Text>
                <Text className={sharedStyles.value}>
                  {rensheRegistration.draft_data?.mailing_address || '-'}
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>当前版本</Text>
                <Text className={sharedStyles.value}>
                  {rensheRegistration.current_version_id ? '已生成 immutable 版本' : '草稿'}
                </Text>
              </View>
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>提交时间</Text>
                <Text className={sharedStyles.value}>
                  {formatDateTime(rensheRegistration.submitted_at, '-')}
                </Text>
              </View>

              <Text className={sharedStyles.sectionTitle}>支付与退款</Text>
              {rensheRegistration.current_order_id && <PaymentProgress orderId={rensheRegistration.current_order_id} onLoaded={setProgressOrder} />}
              <View className={sharedStyles.row}>
                <Text className={sharedStyles.label}>订单状态</Text>
                <Text className={sharedStyles.value}>
                  {rensheRegistration.current_order_status || '-'}
                </Text>
              </View>
              {rensheRegistration.current_refund_status && (
                <>
                  <View className={sharedStyles.row}>
                    <Text className={sharedStyles.label}>退款状态</Text>
                    <Text className={sharedStyles.value}>
                      {rensheRegistration.current_refund_status}
                    </Text>
                  </View>
                  {rensheRegistration.current_refund_retry_count != null && (
                    <View className={sharedStyles.row}>
                      <Text className={sharedStyles.label}>重试次数</Text>
                      <Text className={sharedStyles.value}>
                        {rensheRegistration.current_refund_retry_count}
                      </Text>
                    </View>
                  )}
                </>
              )}
              {rensheCorrectionDeadline && (
                <View className={`${sharedStyles.correctionNotice} ${rensheCorrectionDeadline.expired ? sharedStyles.correctionExpired : ''}`}>
                  <Text className={sharedStyles.correctionDeadline}>补正截止：{rensheCorrectionDeadline.label}</Text>
                  <Text>{rensheCorrectionDeadline.message}</Text>
                </View>
              )}
              {rensheRegistration.frozen_at && (
                <View className={sharedStyles.rejectReason}>
                  <Text>退款处理中，报名资料已冻结：{rensheRegistration.freeze_reason || '-'}</Text>
                </View>
              )}


              <Text className={sharedStyles.sectionTitle}>版本记录</Text>
              {rensheRegistration.versions.map(version => (
                <View className={sharedStyles.row} key={version.id}>
                  <Text className={sharedStyles.label}>V{version.version_no}</Text>
                  <Text className={sharedStyles.value}>
                    {formatDateTime(version.submitted_at, '-')}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {!loading && !error && competitionRegistration && (
            <View className={styles.contentCard}>
              <View className={styles.header}>
                <Text className={styles.title}>{competitionRegistration.competition_name}</Text>
                <Text className={styles.trackBadge}>
                  {competitionRegistration.track || '竞赛报名'}
                </Text>
              </View>

              {competitionRegistration.editable ? (
                <>
                  <Text className={sharedStyles.sectionTitle}>修改报名信息</Text>
                  <CompetitionRegForm
                    fields={competitionRegistration.custom_fields}
                    values={editValues}
                    onChange={setEditValues}
                  />
                </>
              ) : (
                <>
                  <Text className={sharedStyles.sectionTitle}>报名信息</Text>
                  <View className={sharedStyles.row}>
                    <Text className={sharedStyles.label}>学校</Text>
                    <Text className={sharedStyles.value}>{competitionRegistration.school}</Text>
                  </View>
                  <View className={sharedStyles.row}>
                    <Text className={sharedStyles.label}>姓名</Text>
                    <Text className={sharedStyles.value}>
                      {competitionRegistration.real_name || '-'}
                    </Text>
                  </View>
                  <View className={sharedStyles.row}>
                    <Text className={sharedStyles.label}>手机号</Text>
                    <Text className={sharedStyles.value}>
                      {competitionRegistration.phone || '-'}
                    </Text>
                  </View>
                  {Object.entries(competitionRegistration.custom_field_values || {}).filter(([key]) => !isFixedFieldAlias(key)).map(([key, value]) => {
                    const label = competitionRegistration.custom_fields
                      ?.find((field) => field.key === key)?.label || key
                    const text = Array.isArray(value)
                      ? value.join('、')
                      : String(value ?? '-')
                    return (
                      <View className={sharedStyles.row} key={key}>
                        <Text className={sharedStyles.label}>{label}</Text>
                        <Text className={sharedStyles.value}>{text}</Text>
                      </View>
                    )
                  })}
                  <View className={sharedStyles.row}>
                    <Text className={sharedStyles.label}>报名时间</Text>
                    <Text className={sharedStyles.value}>
                      {formatDateTime(competitionRegistration.created_at, '-')}
                    </Text>
                  </View>
                  <View className={sharedStyles.rejectReason}>
                    <Text>报名已截止，信息仅可查看；如需修改请联系管理员</Text>
                  </View>
                </>
              )}
            </View>
          )}
        </RefreshableScrollView>

        {showActionFooter && (
          <View className={styles.actionFooter}>
            {showCorrectionAction && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionPrimary}`}
                onClick={() => { void submitCorrection() }}
              >
                <Text>{actionLoading ? '提交中…' : certRegistration?.pending_correction ? '提交补正' : '补交材料'}</Text>
              </View>
            )}

            {showCancelAction && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionSecondary}`}
                onClick={cancelPayment}
              >
                <Text>{actionLoading ? '处理中…' : '取消报名'}</Text>
              </View>
            )}

            {showCompetitionSave && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionPrimary}`}
                onClick={() => { void saveCompetitionEdit() }}
              >
                <Text>{savingEdit ? '保存中…' : '保存修改'}</Text>
              </View>
            )}

            {showRensheDraft && rensheRegistration && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionPrimary}`}
                onClick={() => { void openRensheForm(rensheRegistration, '继续填写报名') }}
              >
                <Text>继续填写报名</Text>
              </View>
            )}

            {showRensheCorrection && rensheRegistration && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionPrimary}`}
                onClick={() => { void openRensheForm(rensheRegistration, '重新提交审核') }}
              >
                <Text>重新提交审核</Text>
              </View>
            )}

            {showRenshePay && rensheRegistration?.current_order_id && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionPrimary}`}
                onClick={() => Taro.navigateTo({
                  url: `/${ROUTES.REGISTRATION_CONFIRM}?order_id=${rensheRegistration.current_order_id}`,
                })}
              >
                <Text>查看付款进度</Text>
              </View>
            )}

            {showRensheCancel && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionSecondary}`}
                onClick={cancelRenshePayment}
              >
                <Text>{actionLoading ? '处理中…' : '取消报名'}</Text>
              </View>
            )}

            {showRensheRefund && (
              <View
                className={`${sharedStyles.actionBtn} ${sharedStyles.actionSecondary}`}
                onClick={requestRensheRefund}
              >
                <Text>{actionLoading ? '提交中…' : '申请退款'}</Text>
              </View>
            )}
          </View>
        )}
      </View>
    </AuthGuard>
  )
}
