import { useEnrollmentConfirmation } from '@/hooks/useEnrollmentConfirmation'
import { ConfirmationSummary } from '@/components/CertificationEnrollment/ConfirmationSummary'
import { enrollmentContactDraft, enrollmentDetailUrl, enrollmentPhone } from '@/utils/enrollment'
import { clearEnrollmentDraft, loadEnrollmentDraft, saveEnrollmentDraft } from '@/utils/enrollmentFormDraft'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Checkbox, Picker, ScrollView, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { AuthGuard } from '@/components/AuthGuard'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/Button'
import { FormInput } from '@/components/FormInput'
import { MaterialItem, RegistrationSummary, RegistrationSubmitBar, RequirementDisclosure } from '@/components/RegistrationParts'
import { DocumentActions } from '@/components/DocumentActions'
import type { DocumentActionsController } from '@/hooks/useDocumentActions'
import { currentWorkUnit, materialSources } from '@/utils/registrationMaterial'
import { ROUTES } from '@/constants/routes'
import { canSendCommitmentTemplate, TEMPLATE_SHARE_UNSUPPORTED, rensheService, type RenshePlan, type RensheApplicationDetail, type RensheEducationInfo, type RensheUploadedMaterial, type RensheReportingInfo, type RensheReportingOptions, type RensheEmploymentInfo } from '@/services/rensheService'
import type { UserProfileAggregated } from '@/types/profile'
import AgreementDrawer from '@/components/AgreementDrawer'
import { hasAcceptedLatest } from '@/services/agreementService'
import { validatePhone, validateEmail } from '@/utils/validator'
import { formatDateTime } from '@/utils/format'
import { assertCertificationBatchOpen, certificationBatchState, formatCertificationApplyRange } from '@/utils/certificationBatch'
import { CHANGE_LABELS, INSTITUTION_LABELS, EDUCATION_LABELS, chinaDate, correctionAvailable, validateGraduatedFile, validateReportingInfo, validateDegreeEducation, workDateHint, rensheBatchWindow, rensheMaterialExtensions } from '@/utils/rensheGraduated'
import styles from './renshe.module.scss'
import EmploymentFields, { emptyExperience } from './employment-fields'
import { validateEmploymentInfo } from '@/utils/rensheEmployment'
import { isEmploymentRule, LEVEL_FIVE_EMPLOYMENT_RULE, LEVEL_THREE_RULE } from '@/utils/rensheGraduated'

import { validateLevelThreeInfo } from '@/utils/rensheLevelThree'
import TitleCertificateFields from './title-certificate-fields'
import { levelFiveAgeBasis, validateLevelFiveAge } from '@/utils/rensheLevelFive'

interface Props { plan: RenshePlan; profile: UserProfileAggregated | null; application: RensheApplicationDetail | null; now?: number; batchChecking?: boolean; batchCheckError?: string; onRefreshBatch?: () => void; batchProjectId?: number; initialAdmissionPath?: string; onSwitchProject?: (projectId: number, admissionPath: string) => void }

const FORM_STEPS = ['证件信息', '基本信息', '个人经历', '证件照', '申报信息', '佐证材料'] as const
const LEVEL_THREE_STEPS = ['基本信息', '申报信息', '佐证材料'] as const
const PHOTO_MATERIAL_KINDS = ['id_card_front', 'id_card_back', 'portrait', 'registration_portrait']

export default function GraduatedForm({ plan, profile, application, now = Date.now(), batchChecking = false, batchCheckError = '', onRefreshBatch, batchProjectId, initialAdmissionPath = '', onSwitchProject }: Props) {
  const confirmation = useEnrollmentConfirmation('renshe', plan.id, undefined, batchProjectId)
  const draft = application?.draft_data
  const [step, setStep] = useState(0)
  const [agreementOpen, setAgreementOpen] = useState(false)
  // 本地暂存优先于服务端 draft_data：本机最近一次未提交的填写内容最接近用户意图
  const localDraft = loadEnrollmentDraft<{
    qualification?: RensheEmploymentInfo; education?: Partial<RensheEducationInfo>; graduated?: boolean
    phone?: string; email?: string; address?: string
    materials?: Record<string, RensheUploadedMaterial>; reporting?: Partial<RensheReportingInfo>
  }>(`renshe_grad:${plan.id}:${batchProjectId || 0}`)
  const employment = isEmploymentRule(plan.renshe_config?.qualification_rule)
  const levelThree = plan.renshe_config?.qualification_rule === LEVEL_THREE_RULE
  const levelFive = plan.renshe_config?.qualification_rule === LEVEL_FIVE_EMPLOYMENT_RULE
  const formSteps = levelThree ? LEVEL_THREE_STEPS : FORM_STEPS
  const showIdentity = levelThree ? step === 0 : step === 0
  const showBasic = levelThree ? step === 0 : step === 1
  const showPersonal = levelThree ? step === 0 : step === 2
  const showPhotos = levelThree ? step === 2 : step === 3
  const showDeclaration = levelThree ? step === 1 : step === 4
  const showMaterials = levelThree ? step === 2 : step === 5
  const compound = plan.application_type === '复合型'
  const savedQualification = localDraft?.qualification || draft?.qualification_info
  const qualificationSeed = savedQualification && (!initialAdmissionPath || savedQualification.admission_path === initialAdmissionPath)
    ? savedQualification : null
  const [qualification, setQualification] = useState<RensheEmploymentInfo>(() => {
    const initial = qualificationSeed || {
      ...(initialAdmissionPath ? { admission_path: initialAdmissionPath } : {}),
      cultural_education: profile?.student?.education || '', work_experiences: [emptyExperience()],
    }
    return {
      ...initial,
      cultural_education: initial.cultural_education === 'higher_vocational' ? 'associate' : initial.cultural_education,
    }
  })
  const [education, setEducation] = useState<Partial<RensheEducationInfo>>(localDraft?.education || draft?.education_info || {
    school: profile?.student?.school || '', major: profile?.student?.major || '', education: profile?.student?.education || '',
  })
  const [graduated, setGraduated] = useState(Boolean(localDraft?.graduated ?? draft?.education_info?.graduated))
  const [phone, setPhone] = useState(enrollmentPhone(localDraft?.phone, draft?.contact_phone, enrollmentContactDraft().phone, profile?.profile.phone_raw))
  const [email, setEmail] = useState(localDraft?.email || draft?.email || enrollmentContactDraft().email || profile?.profile.email || '')
  const [address, setAddress] = useState(localDraft?.address || draft?.mailing_address || enrollmentContactDraft().address || profile?.profile.address || '')
  const [materials, setMaterials] = useState<Record<string, RensheUploadedMaterial>>(localDraft?.materials || draft?.materials || {})
  const [busy, setBusy] = useState('')
  const operationLock = useRef(false)
  const [scrollTarget, setScrollTarget] = useState('')
  // 键盘弹出时不交给系统上推整页，改为滚动内部 ScrollView 聚焦当前输入框（与深信服表单一致）
  const focusField = useCallback((id: string) => {
    setScrollTarget('')
    Taro.nextTick(() => setScrollTarget(id))
  }, [])
  const [fileShareSupported, setFileShareSupported] = useState(canSendCommitmentTemplate)
  const [error, setError] = useState('')
  const [materialErrors, setMaterialErrors] = useState<Record<string, string>>({})
  const [templateError, setTemplateError] = useState('')
  const [options, setOptions] = useState<RensheReportingOptions | null>(null)
  const [optionsError, setOptionsError] = useState('')
  const [retry, setRetry] = useState(0)
  const [reporting, setReporting] = useState<Partial<RensheReportingInfo>>(() => {
    const saved = localDraft?.reporting || draft?.reporting_info || {}
    const type = profile?.realname?.user_type
    const candidateSource = type === 'student' ? '院校学生' : type === 'enterprise' ? '企业职工' : type === 'social' ? '社会人员' : ''
    return {
      ethnicity: profile?.realname?.ethnicity || '', political_status: profile?.realname?.political_status || '',
      ...saved,
      ...(saved.candidate_source ? {} : candidateSource ? { candidate_source: candidateSource } : {}),
    }
  })
  const reportField = (field: keyof RensheReportingInfo, value: string | boolean | null) => setReporting(previous => ({ ...previous, [field]: value }))
  useEffect(() => {
    let active = true
    setOptions(null); setOptionsError('')
    rensheService.getReportingOptions(plan.id, batchProjectId).then(value => { if (active) setOptions(value) }).catch(value => { if (active) setOptionsError(value instanceof Error ? value.message : '报送要求加载失败，请重试') })
    return () => { active = false }
  }, [plan.id, batchProjectId, retry])
  const admissionPaths = (() => {
    const own = options?.rule_profile?.admission_paths || plan.renshe_config?.rule_profile?.admission_paths || []
    if (!levelThree || !plan.projects?.length) return own
    const byId = new Map<string, typeof own[number] & { project_id?: number }>()
    for (const project of plan.projects) {
      if (project.product_code && plan.product_type && project.product_code !== plan.product_type) continue
      if (project.skill_level && plan.skill_level && project.skill_level !== plan.skill_level) continue
      for (const path of project.config?.rule_profile?.admission_paths || []) {
        if (!byId.has(path.id)) byId.set(path.id, { ...path, project_id: project.id })
      }
    }
    if (!byId.size) own.forEach(path => byId.set(path.id, path))
    return [...byId.values()]
  })()
  const branch = admissionPaths.find(item => item.id === qualification.admission_path)
  const educationRequired = levelThree ? Boolean(branch?.education) : !employment
  const realname = profile?.realname
  const fiveAgeError = levelFive ? validateLevelFiveAge(realname?.birth_date, application?.versions) : null
  const identityReady = realname?.identity_status === 'verified'
  const correcting = Boolean(application && ['initial_rejected', 'external_rejected'].includes(application.status))
  const availability = certificationBatchState(rensheBatchWindow(plan), now)
  const activeProject = batchProjectId ? plan.projects?.find(item => item.id === batchProjectId) : undefined
  const newRegistrationBlocked = Boolean(activeProject && !activeProject.is_active && !application)
  const editable = (((!application || application.status === 'draft') && availability.canApply) || (correcting && correctionAvailable(application!, plan, now))) && !newRegistrationBlocked
  const locked = !editable || Boolean(application?.frozen_at)
  // 本地暂存：锁定（已提交/冻结）时不写入；初始值已在 useState 恢复，无覆盖风险
  useEffect(() => {
    if (locked) return
    saveEnrollmentDraft(`renshe_grad:${plan.id}:${batchProjectId || 0}`, { qualification, education, graduated, phone, email, address, materials, reporting })
  }, [locked, plan.id, qualification, education, graduated, phone, email, address, materials, reporting])
  const assertAvailable = () => {
    if (correcting) {
      if (!application || !correctionAvailable(application, plan, Date.now())) throw new Error('当前报名不在有效补正期内')
    } else assertCertificationBatchOpen(rensheBatchWindow(plan))
  }
  const requirements = (plan.renshe_config?.materials || []).filter(item => !levelThree || (branch ? branch.material_kinds.includes(item.kind) : ['id_card_front', 'id_card_back', 'registration_portrait', 'commitment_letter'].includes(item.kind))).map(item => levelThree ? { ...item, required: true } : item)
  // 照片类材料也全部由本人在本批次重新上传，不复用实名认证照片。
  const materialRequirements = requirements
  const photoRequirements = materialRequirements.filter(item => PHOTO_MATERIAL_KINDS.includes(item.kind))
  const uploadRequirements = materialRequirements.filter(item => !PHOTO_MATERIAL_KINDS.includes(item.kind))
  const uploadedCount = materialRequirements.filter(item => materials[item.kind]).length
  const setField = (field: keyof RensheEducationInfo, value: string) => setEducation(previous => ({ ...previous, [field]: value }))
  // 提交前的阻断必须可见：错误写到页面最底部时，固定底栏可以在任意滚动位置被点到，
  // 只 setError 会出现「点了没反应」。统一补 toast + 滚到错误卡片。
  const reject = (message: string) => {
    setError(message)
    // 系统 toast 会截断长文案；长提示改用可完整阅读的弹窗，同时仍保留底部错误卡片。
    if (message.length > 18) {
      void Taro.showModal({ title: '提示', content: message, showCancel: false, confirmText: '知道了' })
    } else {
      Taro.showToast({ title: message, icon: 'none', duration: 3000 })
    }
    focusField('renshe-submit-error')
  }
  const fail = (value: unknown) => reject(value instanceof Error ? value.message : '操作失败，请重试')
  const submitBlockedReason = busy ? '' :
    locked ? (newRegistrationBlocked ? '当前报考项目已下架，不能新建报名'
      : application?.frozen_at ? '退款处理中，资料已冻结'
        : application && application.status !== 'draft' ? '报名已提交，请在报名详情查看进度'
          : '当前批次或补正期限不允许提交')
      : batchChecking ? '正在核验批次状态，请稍候'
        : batchCheckError ? batchCheckError
          : !identityReady ? '请先完成本人实名认证'
            : !options ? (optionsError || '正在加载本批次报送要求，请稍候')
              : ''

  const upload = async (kind: string, extensions: string[]) => {
    if (busy || operationLock.current || locked || !identityReady || !options) return
    operationLock.current = true
    setBusy(kind)
    setMaterialErrors(previous => ({ ...previous, [kind]: '' }))
    try {
      let path: string; let size: number; let filename: string
      const sources = materialSources(extensions)
      let source = sources[0]
      if (sources.length > 1) {
        const choice = await Taro.showActionSheet({ itemList: ['从微信聊天文件选择', '拍照或从相册选择图片'] })
        source = sources[choice.tapIndex]
      }
      if (source === 'image') {
        const selected = await Taro.chooseMedia({ count: 1, mediaType: ['image'], sizeType: ['original'], sourceType: ['album', 'camera'] })
        if (!selected.tempFiles[0]) return
        path = selected.tempFiles[0].tempFilePath; size = selected.tempFiles[0].size; filename = path
      } else if (source === 'file') {
        const selected = await Taro.chooseMessageFile({ count: 1, type: 'file', extension: extensions.map(value => value.replace(/^\./, '')) })
        if (!selected.tempFiles[0]) return
        path = selected.tempFiles[0].path; size = selected.tempFiles[0].size; filename = selected.tempFiles[0].name
      } else return
      const validation = validateGraduatedFile(kind, filename, size, extensions)
      if (validation) { setMaterialErrors(previous => ({ ...previous, [kind]: validation })); return }
      setBusy(kind)
      const uploaded = await rensheService.uploadMaterial(plan.id, kind, path, batchProjectId)
      setMaterials(previous => ({ ...previous, [kind]: uploaded }))
    } catch (value) {
      if (!/cancel/i.test(String((value as { errMsg?: string })?.errMsg || (value as Error)?.message || ''))) setMaterialErrors(previous => ({ ...previous, [kind]: value instanceof Error ? value.message : '材料上传失败，请重试' }))
    } finally { operationLock.current = false; setBusy('') }
  }

  const operateTemplate = async (action: 'preview' | 'send') => {
    if (busy || operationLock.current) return
    setTemplateError('')
    if (!options?.commitment_template) { setTemplateError('暂无可用承诺书模板，请联系管理员'); return }
    if (action === 'send') {
      const supported = canSendCommitmentTemplate()
      setFileShareSupported(supported)
      if (!supported) { setTemplateError(TEMPLATE_SHARE_UNSUPPORTED); return }
    }
    // The ref blocks a second tap before React has rendered the busy state.
    operationLock.current = true
    setBusy(`template-${action}`)
    try {
      const file = await rensheService.getCommitmentTemplateFile(plan.id, options.commitment_template.filename, batchProjectId)
      if (action === 'preview') await rensheService.previewCommitmentTemplate(file)
      else await rensheService.sendCommitmentTemplate(file)
    } catch (value) { setTemplateError(value instanceof Error ? value.message : '模板操作失败，请重试') }
    finally { operationLock.current = false; setBusy('') }
  }

  const submit = async () => {
    if (busy || operationLock.current) return
    const blocked = locked
      ? (newRegistrationBlocked ? '当前报考项目已下架，不能新建报名'
        : application?.frozen_at ? '退款处理中，资料已冻结'
          : application && application.status !== 'draft' ? '报名已提交，请在报名详情查看进度'
            : '当前批次或补正期限不允许提交')
      : batchChecking ? '正在核验批次状态，请稍候'
        : batchCheckError ? batchCheckError
          : !identityReady ? '请先完成本人实名认证'
            : !options ? (optionsError || '正在加载本批次报送要求，请稍候')
              : ''
    if (blocked) { reject(blocked); return }
    setError('')
    try { assertAvailable() } catch (value) { fail(value); return }
    if (levelFive) {
      const ageError = validateLevelFiveAge(realname?.birth_date, application?.versions)
      if (ageError) { reject(ageError); return }
    }
    if (!options) { reject(optionsError || '正在加载本批次报送要求，请稍候'); return }
    const reportingError = validateReportingInfo(reporting, options)
    if (reportingError) { reject(reportingError); return }
    const workDate = reporting.work_start_date
    const enrollmentDate = reporting.enrollment_date
    const years = reporting.occupation_years
    if (levelThree) {
      const qualificationError = validateLevelThreeInfo(qualification, branch, reporting, education)
      if (qualificationError) { reject(qualificationError); return }
    } else if (employment) {
      const qualificationError = validateEmploymentInfo(qualification, compound, reporting, levelFive)
      if (qualificationError) { reject(qualificationError); return }
    }
    if (educationRequired) {
    if (!graduated) { reject('本期仅接受已取得毕业证的申请人，请确认毕业情况'); return }
    if (['school', 'institution_type', 'education', 'major', 'graduation_date', 'certificate_number'].some(key => !String(education[key as keyof RensheEducationInfo] || '').trim())) { reject('请完整填写毕业学历信息'); return }
    if (education.graduation_date! > chinaDate() || education.graduation_date! < '1900-01-01') { reject('毕业日期不得晚于今天'); return }
    const educationError = validateDegreeEducation(education, options)
    if (educationError) { reject(educationError); return }
    }
    if (!validatePhone(phone).valid || !validateEmail(email).valid || !address.trim()) { reject('请填写有效手机号、邮箱和通讯地址'); return }
    const missing = materialRequirements.filter(item => item.required && !materials[item.kind])
    if (missing.length) { setMaterialErrors(Object.fromEntries(missing.map(item => [item.kind, `请上传${item.name}`]))); reject('请补齐标记为必填的报名材料'); return }
    if (!realname?.id_card_front_oss || !realname?.id_card_back_oss || (requirements.some(item => item.kind === 'portrait' && item.required) && !realname?.avatar_oss)) { reject('实名材料不完整，请通过实名更正流程补齐'); return }
    operationLock.current = true
    setBusy('submit')
    try {
      if (!(await hasAcceptedLatest('cert_registration'))) {
        setAgreementOpen(true)
        return
      }
      assertAvailable()
      const saved = await rensheService.saveDraft({ plan_id: plan.id, batch_project_id: batchProjectId, contact_phone: phone.trim(), email: email.trim(), mailing_address: address.trim(), ...(employment ? { qualification_info: qualification } : {}), ...(educationRequired ? { education_info: { ...education, graduated: true } as RensheEducationInfo } : {}), reporting_info: { ...reporting, work_start_date: reporting.has_work_experience ? workDate || null : null, enrollment_date: enrollmentDate || null, occupation_years: years === '' || years == null ? null : years } as RensheReportingInfo })
      assertAvailable()
      const result = await rensheService.submit(saved.id, correcting ? undefined : await confirmation.requireConfirmation())
      clearEnrollmentDraft(`renshe_grad:${plan.id}:${batchProjectId || 0}`)
      if (result.payment_required) await Taro.navigateTo({ url: `/${ROUTES.REGISTRATION_CONFIRM}?order_id=${result.order_id}` })
      else if (!correcting) await Taro.redirectTo({ url: enrollmentDetailUrl('renshe', saved.id) })
      else await Taro.redirectTo({ url: `/${ROUTES.MINE_REGISTRATION_DETAIL}?type=renshe&id=${saved.id}` })
    } catch (value) { fail(value) } finally { operationLock.current = false; setBusy('') }
  }

  const picker = (field: 'institution_type' | 'education', label: string, values: string[], labels: Record<string, string>) => (
    <View className={styles.pickerField}>
      <Text className={styles.label}>{label} *</Text>
      <Picker mode='selector' range={values.map(value => labels[value] || value)} disabled={locked || Boolean(busy) || !options} onChange={event => setField(field, values[Number(event.detail.value)])}>
        <View className={styles.readonlyValue}>{labels[education[field] || ''] || '请选择'} ›</View>
      </Picker>
    </View>
  )
  const reportPicker = (field: 'occupation_status' | 'ethnicity' | 'political_status' | 'candidate_source' | 'social_security_type' | 'appraisal_type', label: string, values: string[]) => <View className={styles.pickerField}><Text className={styles.label}>{label} *</Text><Picker mode='selector' range={values} disabled={locked || Boolean(busy) || !options} onChange={event => reportField(field, values[Number(event.detail.value)])}><View className={styles.readonlyValue}>{reporting[field] || '请选择'} ›</View></Picker></View>
  const reportDatePicker = (field: 'work_start_date' | 'enrollment_date', label: string) => <View className={styles.pickerField}><Text className={styles.label}>{label}</Text><Picker mode='date' start='1900-01-01' end={chinaDate()} value={reporting[field] || ''} disabled={locked || Boolean(busy)} onChange={event => reportField(field, event.detail.value)}><View className={styles.readonlyValue}>{reporting[field] || '请选择真实日期'} ›</View></Picker>{reporting[field] && <Text onClick={() => { if (!locked && !busy) reportField(field, null) }}>清除日期</Text>}</View>

  const commitmentActions: DocumentActionsController = {
    busy: busy === 'template-preview' || busy === 'template-send' ? { scene: 'renshe-commitment', action: busy === 'template-preview' ? 'preview' : 'send' } : null,
    error: templateError ? { scene: 'renshe-commitment', message: templateError } : null,
    shareSupported: fileShareSupported, run: (_scene, action) => operateTemplate(action), isBusy: () => operationLock.current,
  }
  const unitSuggestion = currentWorkUnit(qualification.work_experiences)
  const requiresWorkInfo = employment && (!levelThree || Boolean(branch?.work))
  const candidateSources = options?.candidate_sources || ['院校学生', '企业职工', '社会人员']
  const socialSecurityTypes = options?.social_security_types || ['城乡居民', '企业职工', '机关事业单位']
  const appraisalTypes = options?.appraisal_types || ['初次鉴定', '晋级', '免考']

  const validateContact = (): string => {
    if (!validatePhone(phone).valid || !validateEmail(email).valid || !address.trim()) return '请填写有效手机号、邮箱和通讯地址'
    if (!reporting.candidate_source) return '请选择考生来源'
    if (!reporting.occupation_status) return '请选择从事的职业'
    if (!reporting.ethnicity) return '请选择民族'
    if (!reporting.political_status) return '请选择政治面貌'
    return ''
  }
  const validatePersonal = (): string => {
    if (!options) return optionsError || '正在加载本批次填报要求，请稍候'
    if (levelThree && !branch) return '请选择符合本人情况的具体申报条件'
    if (typeof reporting.has_work_experience !== 'boolean') return '请选择是否参加过工作'
    if (employment && !qualification.cultural_education) return '请选择文化程度'
    if (educationRequired) {
      if (!graduated) return '请确认已取得本次申报学历的毕业证'
      if (['school', 'institution_type', 'education', 'major', 'graduation_date', 'certificate_number'].some(key => !String(education[key as keyof RensheEducationInfo] || '').trim())) return '请完整填写毕业学历信息'
    }
    return ''
  }
  const validateDeclaration = (): string => {
    if (!reporting.social_security_type) return '请选择社保缴费类型'
    if (!reporting.appraisal_type) return '请选择鉴定分类'
    if (requiresWorkInfo && !reporting.social_insurance_unit?.trim()) return '请填写社保参保单位'
    return ''
  }
  const validateStep = (target: number): string => {
    if (levelThree) {
      if (target === 0) return (identityReady ? '' : '请先完成本人实名认证') || validateContact() || validatePersonal()
      if (target === 1) return validateDeclaration()
      return ''
    }
    if (target === 0) return identityReady ? '' : '请先完成本人实名认证'
    if (target === 1) return validateContact()
    if (target === 2) return validatePersonal()
    if (target === 3) {
      const missingPhoto = photoRequirements.find(item => item.required && !materials[item.kind])
      return missingPhoto ? `请上传${missingPhoto.name}` : ''
    }
    if (target === 4) return validateDeclaration()
    return ''
  }
  const goNext = () => {
    const message = validateStep(step)
    if (message) { reject(message); return }
    setError('')
    setScrollTarget('')
    setStep(current => Math.min(formSteps.length - 1, current + 1))
  }
  const goBack = () => {
    setError('')
    setScrollTarget('')
    setStep(current => Math.max(0, current - 1))
  }

  const workInfoCard = (
    <View className={styles.card}>
      <Text className={styles.sectionTitle}>目前工作及年限信息</Text>
      <View className={styles.pickerField}><Text className={styles.label}>是否参加过工作 *</Text><Picker mode='selector' range={['参加过工作', '尚未参加工作']} disabled={locked || Boolean(busy)} onChange={event => setReporting(previous => ({ ...previous, has_work_experience: Number(event.detail.value) === 0, work_start_date: Number(event.detail.value) === 0 ? previous.work_start_date : null }))}><View className={styles.readonlyValue}>{reporting.has_work_experience === undefined ? '请选择' : reporting.has_work_experience ? '参加过工作' : '尚未参加工作'} ›</View></Picker></View>
      <FormInput compact id='renshe-work-unit' required={requiresWorkInfo} label={requiresWorkInfo ? '目前所在公司单位名称' : '目前所在公司单位名称（选填）'} value={reporting.work_unit || ''} placeholder='按实际情况填写' disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-work-unit')} onChange={value => reportField('work_unit', value)} maxlength={128} />
      {unitSuggestion && !reporting.work_unit?.trim() && <Text className={styles.agreementLink} onClick={() => { if (!locked && !busy) reportField('work_unit', unitSuggestion) }}>使用当前工作经历单位：{unitSuggestion}（请核对）</Text>}
      {reporting.has_work_experience && reportDatePicker('work_start_date', options?.employment_reporting.work_date_required === false ? '第一次参加工作的时间（选填）' : '第一次参加工作的时间 *')}
      <Text className={styles.sectionDesc}>{workDateHint(options?.employment_reporting, reporting.has_work_experience)}</Text>
      <FormInput compact id='renshe-years' label='实际职业年限（年）' required={options?.employment_reporting.years_rule === 'required'} placeholder='如实填写，可保留两位小数' value={String(reporting.occupation_years ?? '')} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-years')} onChange={value => reportField('occupation_years', value)} maxlength={7} />
      <Text className={styles.sectionDesc}>{options?.employment_reporting.work_date_required === false ? '职业年限如实填写，不作为学历型报考的工龄门槛。' : '职业年限须符合当前路径要求；涉及工作年限时按实际经历核算，重叠时间不重复累计。'}</Text>
    </View>
  )

  return <AuthGuard><View className={styles.page}>
    <PageHeader title={levelThree ? '三级报名' : employment ? '工龄及证书路径报名' : '已毕业学历型报名'} shouldShowBack />
    <View className={styles.stepsHeader}>
      {formSteps.map((label, index) => (
        <View key={label} className={`${styles.stepItem} ${index === step ? styles.stepItemActive : index < step ? styles.stepItemDone : ''}`}
          onClick={() => { if (index <= step && !busy) { setError(''); setScrollTarget(''); setStep(index) } }}>
          <Text className={styles.stepIndex}>{index + 1}</Text>
          <Text className={styles.stepLabel}>{label}</Text>
        </View>
      ))}
    </View>
    <ScrollView scrollY className={styles.scrollView} scrollIntoView={scrollTarget} scrollWithAnimation>
      <View className={`${styles.scrollContent} ${styles.bodyWithFooter}`}>
      <ConfirmationSummary vendor='renshe' batchId={plan.id} batchProjectId={batchProjectId} notice={confirmation.notice} correcting={correcting} contact={{ phone, email, address }} disabled={Boolean(busy)} onNoticeConfirmed={confirmation.acceptNotice} />
      <RegistrationSummary title={plan.name} subtitle={`${plan.occupation_name} · ${plan.skill_level}`} badge={plan.application_type} priceCents={plan.price_cents}
        items={[{ label: '报名时间', value: formatCertificationApplyRange(plan), wide: true }, { label: '考试时间', value: formatDateTime(plan.exam_date, '待公布') }, { label: '考试地点', value: plan.exam_location || '以批次安排为准' }]}>
        <RequirementDisclosure title='查看报考要求'>
          <Text className={styles.sectionDesc}>{levelThree ? branch?.condition || '请选择符合本人情况的具体三级申报路径。' : employment ? levelFive ? '五级须年满16周岁并从事相关职业，不设最低工龄。' : compound ? '须取得五级证书后累计相关工作满3年。' : '须累计相关职业工作满5年。' : '仅接受已取得毕业证、本专业或相关专业的申请人。'}</Text>
          {options?.rule_profile?.related_majors && <Text className={styles.sectionDesc}>相关专业：{options.rule_profile.related_majors}</Text>}
          {options?.rule_profile?.related_occupations && <Text className={styles.sectionDesc}>相关职业：{options.rule_profile.related_occupations}</Text>}
          {options?.rule_profile?.project_limits?.map(item => <Text key={item} className={styles.sectionDesc}>{item}</Text>)}
        </RequirementDisclosure>
      </RegistrationSummary>
      {application?.latest_rejection_reason && <View className={styles.warning}>
        <Text>补正原因：{application.latest_rejection_reason}</Text>
        <Text className={styles.sectionDesc}>待修改：{application.required_changes?.map(key => CHANGE_LABELS[key] || key).join('、')}</Text>
        <Text className={styles.sectionDesc}>补正截止：{formatDateTime(application.correction_due_at, '请联系管理员设置')}</Text>
        <Text className={styles.sectionDesc}>已支付报名补正后重新初审，复用原订单。</Text>
      </View>}
      {!options && <View className={styles.warning}><Text>{optionsError || '正在加载本批次填报要求…'}</Text>{optionsError && <Button variant='secondary' onClick={() => setRetry(value => value + 1)}>重新加载</Button>}</View>}
      {(batchCheckError || batchChecking) && <View className={styles.warning}><Text>{batchChecking ? '正在核验批次状态…' : batchCheckError}</Text>{onRefreshBatch && <Button variant='secondary' onClick={onRefreshBatch}>刷新批次状态</Button>}</View>}
      {locked && <View className={styles.warning}>
        <Text>{newRegistrationBlocked ? '当前报考项目已下架，不能新建报名；已有报名仍可继续办理。' : application?.frozen_at ? '退款处理中，资料已冻结。' : correcting ? '补正期限或批次状态不允许修改，请联系管理员。' : (!application || application.status === 'draft') && !availability.canApply ? availability.message : '报名已提交，可在报名详情查看进度、查看付款进度或取消待支付订单。'}</Text>
        {application && <Button variant='secondary' onClick={() => Taro.redirectTo({ url: `/${ROUTES.MINE_REGISTRATION_DETAIL}?type=renshe&id=${application.id}` })}>查看报名详情</Button>}
      </View>}
      {showIdentity && <>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>证件信息</Text>
          <View className={styles.row}><Text className={styles.label}>姓名</Text><Text className={styles.value}>{realname?.real_name || '未实名'}</Text></View>
          <View className={styles.row}><Text className={styles.label}>证件类型</Text><Text className={styles.value}>居民身份证</Text></View>
        <View className={styles.row}><Text className={styles.label}>证件号码</Text><Text className={styles.value}>{realname?.id_card_raw || realname?.id_card || '-'}</Text></View>
          <Text className={styles.sectionDesc}>姓名、证件号码来自本人已实名资料；身份证正反面照片及证件照需在「证件照」步骤重新上传，不复用实名认证照片。</Text>
          {levelFive && <Text className={styles.sectionDesc}>实名出生日期：{realname?.birth_date || '未提供'}；年龄核算日期：{levelFiveAgeBasis(application?.versions) || '待核实'}{application?.versions.length ? '（首次正式提交，北京时间）' : '（北京时间；正式提交时重新核验）'}。须年满16周岁。</Text>}
          {fiveAgeError && identityReady && <View className={styles.warning}>{fiveAgeError}</View>}
          {!identityReady && <Button onClick={() => Taro.navigateTo({ url: '/pages/mine/edit-profile' })}>去完成本人实名</Button>}
        </View>
      </>}
      {showBasic && <>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>基本信息</Text>
          <Text className={styles.sectionDesc}>以下信息来自问卷星报名信息表；民族、政治面貌可由实名资料带入，请核对后按实际情况填写。</Text>
          {reportPicker('candidate_source', '考生来源', candidateSources)}
          {reportPicker('occupation_status', '从事的职业', options?.occupations || [])}
          <View className={styles.fieldGrid}>
            {reportPicker('ethnicity', '民族', options?.ethnicities || [])}
            {reportPicker('political_status', '政治面貌', options?.political_statuses || [])}
          </View>
        </View>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>联系信息</Text>
          <View className={styles.fieldGrid}>
            <FormInput compact id='renshe-phone' label='手机号' required placeholder='接收报名及补正通知' value={phone} maxlength={11} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-phone')} onChange={setPhone} />
            <FormInput compact id='renshe-email' label='邮箱' required placeholder='请输入常用邮箱' value={email} maxlength={128} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-email')} onChange={setEmail} />
          </View>
          <FormInput compact id='renshe-address' label='通讯地址' required placeholder='请输入完整通讯地址' value={address} maxlength={256} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-address')} onChange={setAddress} />
        </View>
        {levelThree && <View className={styles.card}>
          <Text className={styles.sectionTitle}>文化程度</Text>
          <Text className={styles.sectionDesc}>请如实选择文化程度，报考资格仍按当前申报路径审核。</Text>
          <View className={styles.pickerField}><Text className={styles.label}>文化程度 *</Text><Picker mode='selector' disabled={locked || Boolean(busy) || !options} range={(options?.education_levels || []).map(item => (options?.education_labels || EDUCATION_LABELS)[item] || EDUCATION_LABELS[item] || item)} onChange={event => {
            const levels = options?.education_levels || []
            const next = levels[Number(event.detail.value)]
            if (next) setQualification(previous => ({ ...previous, cultural_education: next }))
          }}><View className={styles.readonlyValue}>{EDUCATION_LABELS[qualification.cultural_education] || '请选择'} ›</View></Picker></View>
        </View>}
      </>}
      {showPersonal && <>
      {levelThree && <View className={styles.card}>
        <Text className={styles.sectionTitle}>具体申报路径 *</Text>
        <Picker mode='selector' range={admissionPaths.map(item => item.condition)} disabled={locked || Boolean(busy)} onChange={event => {
          const next = admissionPaths[Number(event.detail.value)]
          if (!next) return
          const nextProject = (next as typeof next & { project_id?: number }).project_id
          if (nextProject && nextProject !== batchProjectId && onSwitchProject) {
            // 跨申报类型切换条件时，重新绑定对应的报考组合并保留新选条件。
            onSwitchProject(nextProject, next.id)
            return
          }
          setQualification({ admission_path: next.id, cultural_education: qualification.cultural_education, work_experiences: next.work ? [emptyExperience()] : [] })
          setEducation({}); setGraduated(false); setError('')
        }}><View className={styles.readonlyValue}>{branch?.condition || '请选择符合本人情况的一条条件'} ›</View></Picker>
        <Text className={styles.sectionDesc}>切换路径会清空资格字段，必交材料随当前路径变化；请按当前条件核对材料。</Text>
      </View>}
      {levelThree && workInfoCard}
      {employment && (!levelThree || branch) && <EmploymentFields value={qualification} onChange={setQualification} compound={levelThree ? Boolean(branch?.skill) : compound} levelFive={levelFive} skillGrade={levelThree ? 4 : 5} requiredYears={levelThree ? branch?.years : undefined} showWork={!levelThree || Boolean(branch?.work)} showEducation={!levelThree} educationRequired={educationRequired} options={options} disabled={locked || Boolean(busy)} fieldIdPrefix='renshe-grad-employment' onFieldFocus={focusField} />}
      {levelThree && branch?.title && <TitleCertificateFields value={qualification} onChange={setQualification} disabled={locked || Boolean(busy)} fieldIdPrefix='renshe-grad-title' onFieldFocus={focusField} />}
      {educationRequired && <View className={styles.card}>
        <Text className={styles.sectionTitle}>毕业学历信息</Text>
        <Text className={styles.sectionDesc}>已有院校、专业可预填，请按毕业证核对；预填不代表资格审核通过。</Text>
        <View className={styles.declaration} onClick={() => { if (!locked && !busy) setGraduated(!graduated) }}><Checkbox value='graduated' checked={graduated} disabled={locked || Boolean(busy)} color='#3366ff' /><Text>本人已取得本次申报学历的毕业证</Text></View>
        <FormInput compact id='renshe-edu-school' label='毕业院校' required placeholder='按毕业证填写完整院校名称' value={education.school || ''} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-edu-school')} onChange={value => setField('school', value)} maxlength={128} />
        <View className={styles.fieldGrid}>
        {picker('institution_type', '院校类型', options?.institution_types || [], INSTITUTION_LABELS)}
        {picker('education', '文化程度', options?.education_levels || [], options?.education_labels || EDUCATION_LABELS)}
        </View>
        <FormInput compact id='renshe-edu-major' label='所学专业' required placeholder='按毕业证原文填写，不可自行认定相关专业' value={education.major || ''} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-edu-major')} onChange={value => setField('major', value)} maxlength={128} />
        <View className={styles.pickerField}><Text className={styles.label}>毕业日期 *</Text><Picker mode='date' start='1900-01-01' end={chinaDate()} disabled={locked || Boolean(busy)} value={education.graduation_date || ''} onChange={event => setField('graduation_date', event.detail.value)}><View className={styles.readonlyValue}>{education.graduation_date || '请选择毕业日期'} ›</View></Picker></View>
        {levelThree && branch?.id === 'technical_senior' && <View className={styles.pickerField}><Text className={styles.label}>技工院校培养层次 *</Text><Picker mode='selector' range={['高级工班', '预备技师班', '技师班']} disabled={locked || Boolean(busy)} onChange={event => setField('training_level', ['senior_worker', 'preparatory_technician', 'technician'][Number(event.detail.value)])}><View className={styles.readonlyValue}>{education.training_level ? { senior_worker: '高级工班', preparatory_technician: '预备技师班', technician: '技师班' }[education.training_level] : '请选择毕业证对应培养层次'} ›</View></Picker></View>}
        {levelThree && branch?.id === 'evaluated_college' && <FormInput compact id='renshe-edu-evaluation' label='院校评估论证依据' required value={education.evaluation_reference || ''} placeholder='填写备案等级认定评价机构相关依据，初审核验' disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-edu-evaluation')} onChange={value => setField('evaluation_reference', value)} maxlength={256} />}
        <FormInput compact id='renshe-edu-certificate' label='毕业证书编号' required placeholder='按毕业证填写' value={education.certificate_number || ''} disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-edu-certificate')} onChange={value => setField('certificate_number', value)} maxlength={128} />
      </View>}
      {!levelThree && workInfoCard}
      </>}
      {showPhotos && <>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>证件照</Text>
          <Text className={styles.sectionDesc}>身份证正反面照片、证件照均需在本批次重新上传，不复用实名认证照片；请按规格上传。</Text>
          <View className={styles.materialList}>
            {photoRequirements.map(item => {
              const extensions = rensheMaterialExtensions(item.kind, item.extensions)
              return <MaterialItem key={item.kind} id={`renshe-material-${item.kind}`} title={item.name} required={item.required}
                requirement={`${extensions.join(' / ')}，${item.kind === 'registration_portrait' ? '一寸白底近期照，≤500 KB' : '按系统现有上传规格'}`}
                file={materials[item.kind] ? { name: materials[item.kind].original_filename, size: materials[item.kind].size_bytes } : undefined}
                uploading={busy === item.kind} disabled={locked || Boolean(busy) || !identityReady || !options}
                error={materialErrors[item.kind]}
                onUpload={() => void upload(item.kind, extensions)} />
            })}
          </View>
        </View>
      </>}
      {showDeclaration && <>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>申报信息</Text>
          <View className={styles.row}><Text className={styles.label}>报考工种</Text><Text className={styles.value}>{plan.occupation_name || '-'}</Text></View>
          <View className={styles.row}><Text className={styles.label}>报考等级</Text><Text className={styles.value}>{plan.skill_level || '-'}</Text></View>
          <View className={styles.row}><Text className={styles.label}>申报类型</Text><Text className={styles.value}>{plan.application_type || '待核实'}（系统自动判定）</Text></View>
          <View className={styles.row}><Text className={styles.label}>具体申报条件</Text><Text className={styles.value}>{branch?.condition || `请在“${levelThree ? '基本信息' : '个人经历'}”步骤选择具体申报条件`}</Text></View>
          <Text className={styles.sectionDesc}>申报类型由所选具体申报条件自动判定；如需调整，请返回“{levelThree ? '基本信息' : '个人经历'}”步骤切换。</Text>
        </View>
        <View className={styles.card}>
          <Text className={styles.sectionTitle}>社保与鉴定信息</Text>
          <FormInput compact id='renshe-social-unit' required={requiresWorkInfo} label={requiresWorkInfo ? '社保参保单位' : '社保参保单位（选填）'} value={reporting.social_insurance_unit || ''} placeholder='按实际情况填写' disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-social-unit')} onChange={value => reportField('social_insurance_unit', value)} maxlength={128} />
          {reportPicker('social_security_type', '社保缴费类型', socialSecurityTypes)}
          {reportPicker('appraisal_type', '鉴定分类', appraisalTypes)}
        </View>
        {levelThree && <View className={styles.card}>
          <Text className={styles.sectionTitle}>已获得的职业（工种）及职称</Text>
          <Text className={styles.sectionDesc}>以下信息均为选填，没有相应证书或职称时可留空。</Text>
          <FormInput compact id='renshe-acquired-occupation-name' label='已获得职业（工种）的名称' value={reporting.acquired_occupation_name || ''} placeholder='选填，填写已取得的职业（工种）名称' disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-acquired-occupation-name')} onChange={value => reportField('acquired_occupation_name', value)} maxlength={128} />
          <View className={styles.pickerField}><Text className={styles.label}>已获得职业（工种）等级</Text><Picker mode='selector' disabled={locked || Boolean(busy)} range={['请选择（可不填）', ...(options?.acquired_occupation_levels || [])]} onChange={event => {
            const index = Number(event.detail.value)
            const values = options?.acquired_occupation_levels || []
            reportField('acquired_occupation_level', index === 0 ? null : values[index - 1] || null)
          }}><View className={styles.readonlyValue}>{reporting.acquired_occupation_level || '请选择（可不填）'} ›</View></Picker></View>
          <FormInput compact id='renshe-acquired-title-major' label='已获得职称专业名称' value={reporting.acquired_title_major || ''} placeholder='选填，填写已取得的职称专业名称' disabled={locked || Boolean(busy)} adjustPosition={false} onFocus={() => focusField('renshe-acquired-title-major')} onChange={value => reportField('acquired_title_major', value)} maxlength={128} />
          <View className={styles.pickerField}><Text className={styles.label}>已获得职称等级</Text><Picker mode='selector' disabled={locked || Boolean(busy)} range={['请选择（可不填）', ...(options?.acquired_title_levels || [])]} onChange={event => {
            const index = Number(event.detail.value)
            const values = options?.acquired_title_levels || []
            reportField('acquired_title_level', index === 0 ? null : values[index - 1] || null)
          }}><View className={styles.readonlyValue}>{reporting.acquired_title_level || '请选择（可不填）'} ›</View></Picker></View>
        </View>}
      </>}
      {showMaterials && <>
      <View className={styles.card}>
        <Text className={styles.sectionTitle}>佐证材料</Text>
        <Text className={styles.sectionDesc}>已上传 {uploadedCount}/{materialRequirements.length} 项（含证件照）；身份证材料按本人实名资料带入。材料种类及必交条件按所选申报等级/条件动态确定，格式与大小沿用系统现有上传规格。</Text>
        <RequirementDisclosure title='查看材料详细要求'><Text className={styles.sectionDesc}>{levelThree ? '材料按当前具体路径必交：技能或职称证书与网查截图合并JPEG；学历网查截图整理为PDF，证书加学历路径须有效学信网备案表（6个月）。仅涉及工作年限的路径要求工龄及社保证明。' : employment ? '工龄证明独立上传；社保证明须为PDF，参保单位和工作单位一致且验证码可验证。证书与完整网查截图须合并为同一张清晰JPEG图片上传，不改扩展名伪装格式。' : requirements.some(item => item.kind === 'registration_portrait') ? '本期仅接受已取得毕业证的申请人。一寸白底近期证件照≤500 KB；毕业证、对应学信网学历备案表及本人签字按手印承诺书必传，学历报告验证有效期设置为6个月。不能提供既定材料请联系管理员。' : '历史批次继续使用原材料清单及格式要求；无法提供材料请联系管理员。'}</Text></RequirementDisclosure>
        <View className={styles.materialList}>
          {uploadRequirements.map(item => {
            const file = materials[item.kind]
            const extensions = rensheMaterialExtensions(item.kind, item.extensions)
            return <MaterialItem key={item.kind} id={`renshe-material-${item.kind}`} title={item.name} required={item.required}
              requirement={item.kind === 'commitment_letter'
                // 模板源文件是 Word；签署后可直接回传 DOCX，也可上传扫描件或照片。
                ? `签署后回传：${extensions.join(' / ')}（图片≤10 MB、PDF／DOCX≤20 MB）`
                : `${extensions.join(' / ')}，${item.kind === 'registration_portrait' ? '一寸白底近期照，≤500 KB' : extensions.every(ext => ext === '.pdf') ? 'PDF≤20 MB' : extensions.every(ext => ['.jpg', '.jpeg', '.png'].includes(ext)) ? '图片≤10 MB' : extensions.includes('.docx') ? '图片≤10 MB，PDF／DOCX≤20 MB' : '图片≤10 MB，PDF≤20 MB'}`}
              file={file ? { name: file.original_filename, size: file.size_bytes } : undefined} uploading={busy === item.kind}
              disabled={locked || Boolean(busy) || !identityReady || !options} error={materialErrors[item.kind]} onUpload={() => void upload(item.kind, extensions)} uploadLabel={item.kind === 'commitment_letter' ? '上传已签署承诺书' : undefined}>
              {item.kind === 'commitment_letter' && <>
                <Text className={styles.sectionDesc}>打印后由本人亲笔签名并按手印，可上传签署后的 DOCX、PDF，或清晰扫描件、照片。</Text>
                <DocumentActions scene='renshe-commitment' title='承诺书模板' controller={commitmentActions} disabled={Boolean(busy) || !options} />
              </>}
            </MaterialItem>
          })}
        </View>
      </View>
      <View className={styles.card} id='renshe-submit-error'>
        <Text className={styles.sectionTitle}>协议与提交</Text>
        <Text className={styles.sectionDesc}>提交前需签署<Text className={styles.agreementLink} onClick={() => setAgreementOpen(true)}>《认证报名信息处理授权协议》</Text>。请核对资料后提交；填写内容会在本机自动暂存，退出后再次进入可恢复，提交成功后清除。</Text>
        <Text className={styles.sectionDesc}>个人申报表沿用现有模式：报名后由系统生成，下载盖章签字后按现有流程提交。</Text>
        {error && <Text className={styles.submissionError}>{error}</Text>}
      </View>
      </>}
      </View>
    </ScrollView>
    {step < formSteps.length - 1 ? <View className={styles.stepBar}>
      {step > 0 && <Button variant='secondary' className={styles.stepBackButton} disabled={Boolean(busy)} onClick={goBack}>上一步</Button>}
      <Button variant='gradient' className={styles.stepNextButton} disabled={Boolean(busy)} onClick={goNext}>下一步</Button>
    </View> : <RegistrationSubmitBar priceCents={plan.price_cents} priceLabel={correcting ? '本次补正' : '报名费'} priceText={correcting ? '无需重复支付' : undefined}
      disabled={Boolean(submitBlockedReason)} disabledReason={submitBlockedReason} loading={busy === 'submit'} onSubmit={() => void submit()}
      label={newRegistrationBlocked ? '报考项目已下架' : correcting ? '提交补正' : !availability.canApply ? availability.action : batchChecking || batchCheckError ? '请先核验批次状态' : application && application.status !== 'draft' ? '报名已提交' : plan.price_cents === 0 ? '提交报名' : '提交报名，前往付款'} />}
  </View>
  <AgreementDrawer
    open={agreementOpen}
    type='cert_registration'
    onClose={() => setAgreementOpen(false)}
    onSigned={() => { setAgreementOpen(false); Taro.nextTick(() => { void submit() }) }}
  />
  </AuthGuard>
}
