import { useCallback, useEffect, useRef, useState } from 'react'
import { ScrollView, Text, View } from '@tarojs/components'
import Taro, { useLoad } from '@tarojs/taro'
import { AuthGuard } from '@/components/AuthGuard'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/Button'
import { PhoneAuthButton } from '@/components/PhoneAuthButton'
import { FormInput } from '@/components/FormInput'
import { RegistrationSubmitBar } from '@/components/RegistrationParts'
import { PriceRow } from '@/components/PriceRow'
import { useIdentityCheck } from '@/hooks/useIdentityCheck'
import { usePhoneDecrypt } from '@/hooks/usePhoneDecrypt'
import { useCertificationBatchClock } from '@/hooks/useCertificationBatchClock'
import { assertCertificationBatchOpen, certificationBatchState, formatCertificationApplyRange } from '@/utils/certificationBatch'
import { ROUTES } from '@/constants/routes'
import { getUserProfile } from '@/services/dataService'
import {
  rensheService,
  type RensheApplicationDetail,
  type RenshePlan,
  type RensheReportingInfo,
  type RensheReportingOptions,
} from '@/services/rensheService'
import type { UserProfileAggregated } from '@/types/profile'
import { ensureAgreementSigned } from '@/utils/agreementGate'
import { formatDateTime } from '@/utils/format'
import { validateEmail, validatePhone, validateRequired } from '@/utils/validator'
import type { ValidationResult } from '@/utils/validator'
import styles from './renshe.module.scss'
import GraduatedForm from './graduated-form'
import { ConfirmationSummary } from '@/components/CertificationEnrollment/ConfirmationSummary'
import { useEnrollmentConfirmation } from '@/hooks/useEnrollmentConfirmation'
import { enrollmentContactDraft, enrollmentPhone } from '@/utils/enrollment'
import { clearEnrollmentDraft, loadEnrollmentDraft, saveEnrollmentDraft } from '@/utils/enrollmentFormDraft'
import ReportingFields from './reporting-fields'
import { correctionAvailable, validateReportingInfo, isSelfReportedRule, rensheBatchWindow } from '@/utils/rensheGraduated'

/** 多项目批次的 Plan 不带项目属性；每次拿到原始 Plan 后都必须重新合并所选项目。 */
function applyProjectPlan(plan: RenshePlan, projectId: number): RenshePlan {
  const project = projectId
    ? plan.projects?.find(item => item.id === projectId)
    : undefined
  if (!project) return plan
  const config = project.config ?? plan.renshe_config
  return {
    ...plan,
    product_type: project.product_code,
    occupation_name: config?.occupation_name || plan.occupation_name,
    occupation_code: config?.occupation_code || plan.occupation_code,
    skill_level: project.skill_level || config?.skill_level || plan.skill_level,
    application_type: config?.application_types?.[0] || plan.application_type,
    price_cents: project.price_cents,
    renshe_config: config,
  }
}

export default function RensheFormPage() {
  const { decrypting, handleGetPhoneNumber } = usePhoneDecrypt()
  const [planId, setPlanId] = useState(0)
  const [batchProjectId, setBatchProjectId] = useState(0)
  const [initialAdmissionPath, setInitialAdmissionPath] = useState('')
  const [applicationId, setApplicationId] = useState<number | null>(null)
  const [plan, setPlan] = useState<RenshePlan | null>(null)
  const [application, setApplication] = useState<RensheApplicationDetail | null>(null)
  const [profile, setProfile] = useState<UserProfileAggregated | null>(null)
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [reporting, setReporting] = useState<Partial<RensheReportingInfo>>({})
  const [reportingOptions, setReportingOptions] = useState<RensheReportingOptions | null>(null)
  const [reportingError, setReportingError] = useState('')
  const [errors, setErrors] = useState<Record<string, ValidationResult>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const identity = useIdentityCheck()
  const switchProject = useCallback((projectId: number, admissionPath: string) => {
    setBatchProjectId(projectId)
    setInitialAdmissionPath(admissionPath)
  }, [])
  const [batchChecking, setBatchChecking] = useState(false)
  const [batchCheckError, setBatchCheckError] = useState('')
  const [scrollTarget, setScrollTarget] = useState('')
  // 键盘弹出时不交给系统上推整页，改为滚动内部 ScrollView 聚焦当前输入框（与深信服表单一致）
  const focusField = useCallback((id: string) => {
    setScrollTarget('')
    Taro.nextTick(() => setScrollTarget(id))
  }, [])
  const statusRequest = useRef(0)
  const draftReady = useRef(false)
  const loadRequest = useRef(0)
  const resolvedProjectRef = useRef(0)
  const activeProjectId = batchProjectId || application?.batch_project_id || 0
  const confirmation = useEnrollmentConfirmation('renshe', planId, undefined, activeProjectId || undefined)

  useLoad((options) => {
    setPlanId(Number(options?.plan_id || 0))
    setBatchProjectId(Number(options?.batch_project_id || 0))
    setInitialAdmissionPath(options?.admission_path ? decodeURIComponent(options.admission_path) : '')
    setApplicationId(Number(options?.application_id || 0) || null)
  })

  const load = useCallback(async () => {
    if (!planId) return
    const request = ++loadRequest.current
    setLoading(true)
    setLoadError('')
    try {
      const [planDetail, profileDetail, applicationDetail] = await Promise.all([
        rensheService.getBatch(planId),
        getUserProfile(),
        applicationId
          ? rensheService.getApplication(applicationId)
          : rensheService.findActiveApplication(planId, activeProjectId || undefined),
      ])
      if (request !== loadRequest.current) return
      if (applicationDetail && applicationDetail.plan_id !== planDetail.id) throw new Error('报名与批次不一致，请从我的报名重新进入')
      const resolvedProjectId = activeProjectId || applicationDetail?.batch_project_id || 0
      resolvedProjectRef.current = resolvedProjectId
      if (!batchProjectId && applicationDetail?.batch_project_id) setBatchProjectId(applicationDetail.batch_project_id)
      const effectivePlan = applyProjectPlan(planDetail, resolvedProjectId)
      const resolvedConfig = effectivePlan.renshe_config
      setPlan(effectivePlan)
      setProfile(profileDetail)
      setApplication(applicationDetail)
      const draft = applicationDetail?.draft_data
      setPhone(enrollmentPhone(draft?.contact_phone, enrollmentContactDraft().phone, profileDetail?.profile.phone_raw))
      setEmail(draft?.email || enrollmentContactDraft().email || profileDetail?.profile.email || '')
      setAddress(draft?.mailing_address || enrollmentContactDraft().address || profileDetail?.profile.address || '')
      if (!isSelfReportedRule(resolvedConfig?.qualification_rule)) {
        if (planDetail.product_type === null && !resolvedProjectId) {
          throw new Error('多项目批次缺少报考项目，请从报名须知重新进入')
        }
        const options = await rensheService.getReportingOptions(planDetail.id, resolvedProjectId || undefined)
        if (request !== loadRequest.current) return
        setReportingOptions(options)
        setReporting(draft?.reporting_info || { ethnicity: profileDetail?.realname?.ethnicity || '', political_status: profileDetail?.realname?.political_status || '' })
      }
      // 本地暂存最后覆盖：考生明确填过的内容不被服务端/资料带出覆盖
      const local = loadEnrollmentDraft<{ phone?: string; email?: string; address?: string; reporting?: Partial<RensheReportingInfo> }>(`renshe:${planDetail.id}:${resolvedProjectId}`)
      if (local) {
        setPhone(old => local.phone || old)
        setEmail(old => local.email || old)
        setAddress(old => local.address || old)
        if (local.reporting && !isSelfReportedRule(resolvedConfig?.qualification_rule)) setReporting(old => ({ ...old, ...local.reporting }))
      }
    } catch (error) {
      if (request === loadRequest.current) {
        setPlan(null)
        setLoadError(error instanceof Error ? error.message : '报名信息加载失败，请重试')
      }
    } finally {
      if (request === loadRequest.current) {
        setLoading(false)
        draftReady.current = true
      }
    }
  }, [applicationId, batchProjectId, planId, activeProjectId])

  useEffect(() => { void load(); return () => { loadRequest.current++ } }, [load])

  // 本地暂存：初始恢复完成前不写入，避免空表单覆盖已存草稿
  useEffect(() => {
    if (!planId || !draftReady.current) return
    saveEnrollmentDraft(`renshe:${planId}:${activeProjectId || 0}`, { phone, email, address, reporting })
  }, [planId, activeProjectId, phone, email, address, reporting])
  const refreshAvailability = useCallback(async () => {
    if (!planId) return
    const request = ++statusRequest.current
    setBatchChecking(true); setBatchCheckError('')
    try {
      const [latestPlan, latestApplication] = await Promise.all([
        rensheService.getBatch(planId),
        application?.id ? rensheService.getApplication(application.id) : Promise.resolve(null),
      ])
      if (request !== statusRequest.current) return
      // 已发布/多项目刷新时也必须重新合并项目配置，不能把有效 Plan 覆盖成空的原始 Plan。
      setPlan(applyProjectPlan(latestPlan, activeProjectId || application?.batch_project_id || resolvedProjectRef.current || 0))
      if (latestApplication) {
        // 版本变化（例如上一次提交/补正已经生效）要直接采纳服务端最新状态。
        // 旧逻辑在这里只 setBatchCheckError 后 return，而「刷新批次状态」永远清不掉该错误，
        // 用户改完资料也提交不了，只能退出页面重新进入。
        if (latestApplication.current_version_id !== application?.current_version_id) {
          Taro.showToast({ title: '报名版本已更新，已载入最新状态', icon: 'none', duration: 2500 })
        }
        setApplication(latestApplication)
      }
    } catch (error) { if (request === statusRequest.current) setBatchCheckError(error instanceof Error ? error.message : '批次状态核验失败，请重试') }
    finally { if (request === statusRequest.current) setBatchChecking(false) }
  }, [planId, activeProjectId, application?.id, application?.batch_project_id, application?.current_version_id])
  useEffect(() => () => { statusRequest.current++ }, [])
  const now = useCertificationBatchClock(plan ? [plan] : [], refreshAvailability, Boolean(plan), [application?.correction_due_at])
  const availability = certificationBatchState(plan ? rensheBatchWindow(plan) : null, now)
  const correcting = Boolean(application && ['initial_rejected', 'external_rejected'].includes(application.status))
  const activeProject = activeProjectId ? plan?.projects?.find(item => item.id === activeProjectId) : undefined
  const newRegistrationBlocked = Boolean(activeProject && !activeProject.is_active && !application)
  const applicationEditable = (correcting ? Boolean(plan && application && correctionAvailable(application, plan, now)) : (!application || application.status === 'draft') && availability.canApply) && !newRegistrationBlocked
  const assertAvailable = () => {
    if (correcting) {
      if (!plan || !application || !correctionAvailable(application, plan, Date.now())) throw new Error('当前报名不在有效补正期内')
    } else assertCertificationBatchOpen(plan ? rensheBatchWindow(plan) : null)
  }

  const realname = profile?.realname
  const student = profile?.student
  const legacyMaterialChecks = [
    { label: '身份证正面', value: realname?.id_card_front_oss },
    { label: '身份证反面', value: realname?.id_card_back_oss },
    { label: '二寸免冠照', value: realname?.avatar_oss },
    { label: '学生证', value: student?.student_card_oss },
    { label: '学信网电子注册备案表', value: student?.enrollment_pdf_oss },
    { label: '学历证明', value: student?.degree_cert_oss },
  ]
  const sources: Record<string, string | null | undefined> = {
    id_card_front: realname?.id_card_front_oss, id_card_back: realname?.id_card_back_oss, portrait: realname?.avatar_oss,
    student_card: student?.student_card_oss, xuexin_registration: student?.enrollment_pdf_oss, education_proof: student?.degree_cert_oss,
  }
  const materialChecks = plan?.renshe_config?.materials.map(item => ({ label: item.name, value: sources[item.kind], required: item.required }))
    ?? legacyMaterialChecks.map(item => ({ ...item, required: true }))
  const identityReady = identity.phase === 'verified'
    && realname?.identity_status === 'verified'
    && student?.student_status === 'verified'
  const materialsReady = materialChecks.every(item => !item.required || Boolean(item.value))
  const canSubmit = identityReady && materialsReady && applicationEditable && !batchChecking && !batchCheckError && !submitting
  const submitBlockedReason = submitting ? '' :
    newRegistrationBlocked ? '当前报考项目已下架，不能新建报名；已有报名仍可继续办理' :
      batchChecking ? '正在核验批次状态，请稍候' :
        batchCheckError ? batchCheckError :
          !applicationEditable ? (correcting ? '当前报名不在有效补正期内' : availability.message || '当前批次暂不可提交报名') :
            !identityReady ? '请先完成本人实名认证及学生信息核验' :
              !materialsReady ? '请先补齐本批次必填材料' : ''

  const handleValidate = useCallback(() => {
    const next: Record<string, ValidationResult> = {
      phone: validatePhone(phone),
      email: validateEmail(email),
      address: validateRequired(address, '通讯地址'),
    }
    setErrors(next)
    const reportingMessage = reportingOptions ? validateReportingInfo(reporting, reportingOptions) : '报送信息尚未加载，请重试'
    setReportingError(reportingMessage || '')
    // 固定底栏可在任意滚动位置点击；校验失败必须给可见反馈，否则表现为「点了没反应」。
    const invalid = (['phone', 'email', 'address'] as const).find(key => !next[key].valid)
    const firstError = invalid ? next[invalid].message : reportingMessage
    if (firstError) {
      Taro.showToast({ title: firstError, icon: 'none', duration: 3000 })
      focusField(invalid ? `renshe-form-${invalid}` : 'renshe-submit-error')
    }
    return Object.values(next).every(item => item.valid) && !reportingMessage
  }, [address, email, phone, reporting, reportingOptions, focusField])

  const handleSubmit = async () => {
    if (!plan || submitting) return
    const blocked = batchChecking ? '正在核验批次状态，请稍候'
      : batchCheckError ? batchCheckError
        : !applicationEditable ? (newRegistrationBlocked ? '当前报考项目已下架，不能新建报名' : availability.message || '当前批次或报名状态不允许提交')
          : !identityReady ? '实名或学生信息尚未审核通过，请先前往「我的-编辑资料」补齐'
            : !materialsReady ? '本批次必填材料不完整，请先在「我的-编辑资料」补齐'
              : ''
    if (blocked) { Taro.showToast({ title: blocked, icon: 'none', duration: 3000 }); return }
    if (!handleValidate()) return
    try { assertAvailable() } catch (error) { Taro.showToast({ title: (error as Error).message, icon: 'none' }); return }
    if (!(await ensureAgreementSigned(
      'cert_registration',
      '认证报名信息处理授权协议',
      '提交职业技能等级认证报名前，请先阅读并同意授权协议',
    ))) return

    setSubmitting(true)
    try {
      assertAvailable()
      const saved = await rensheService.saveDraft({
        plan_id: plan.id,
        batch_project_id: activeProjectId || undefined,
        contact_phone: phone.trim(),
        mailing_address: address.trim(),
        email: email.trim(),
        reporting_info: { ...reporting, occupation_years: reporting.occupation_years === '' ? null : reporting.occupation_years } as RensheReportingInfo,
      })
      assertAvailable()
      const submitted = await rensheService.submit(saved.id, correcting ? undefined : await confirmation.requireConfirmation())
      clearEnrollmentDraft(`renshe:${plan.id}:${activeProjectId || 0}`)
      Taro.showToast({ title: '报名信息已提交', icon: 'success' })
      if (submitted.payment_required) {
        Taro.navigateTo({
          url: `/${ROUTES.REGISTRATION_CONFIRM}?order_id=${submitted.order_id}`,
        })
        return
      }
      if (!correcting) {
        Taro.redirectTo({ url: `/${ROUTES.PAYMENT_RESULT}?order_id=${submitted.order_id}` })
        return
      }
      Taro.redirectTo({
        url: `/${ROUTES.MINE_REGISTRATION_DETAIL}?type=renshe&id=${saved.id}`,
      })
    } catch (error) {
      Taro.showToast({
        title: error instanceof Error ? error.message : '提交失败，请稍后重试',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      setSubmitting(false)
    }
  }

  if (identity.phase === 'checking' || loading) {
    return (
      <AuthGuard>
        <View className={styles.page}>
          <PageHeader title='职业技能等级认证报名' shouldShowBack />
          <View className={styles.loading}>加载中...</View>
        </View>
      </AuthGuard>
    )
  }

  if (!plan) {
    return (
      <AuthGuard>
        <View className={styles.page}>
          <PageHeader title='职业技能等级认证报名' shouldShowBack />
          <View className={styles.empty}><Text>{loadError || '批次不存在或已关闭'}</Text><Button onClick={() => void load()}>重新加载</Button></View>
        </View>
      </AuthGuard>
    )
  }

  if (isSelfReportedRule(plan.renshe_config?.qualification_rule)) {
    return <GraduatedForm key={`${plan.id}-${activeProjectId || 0}-${application?.id || 0}`} plan={plan} profile={profile} application={application} now={now} batchChecking={batchChecking} batchCheckError={batchCheckError} onRefreshBatch={refreshAvailability} batchProjectId={activeProjectId || undefined} initialAdmissionPath={initialAdmissionPath} onSwitchProject={switchProject} />
  }

  if (identity.phase !== 'verified') {
    return (
      <AuthGuard>
        <View className={styles.page}>
          <PageHeader title='实名认证检查' shouldShowBack />
          <View className={styles.body}>
            <View className={styles.card}>
              <Text className={styles.sectionTitle}>请先完成本人实名认证</Text>
              <Text className={styles.sectionDesc}>
                职业技能等级认证报名必须由本人提交。系统将锁定已审核通过的实名身份，不能在报名页手工更换姓名或身份证号。
              </Text>
              <Button
                variant='gradient'
                size='lg'
                className={styles.primaryButton}
                onClick={() => Taro.navigateTo({ url: '/pages/mine/edit-profile' })}
              >
                去完善实名与学生信息
              </Button>
            </View>
          </View>
        </View>
      </AuthGuard>
    )
  }

  return (
    <AuthGuard>
      <View className={styles.page}>
        <PageHeader title='职业技能等级认证报名' shouldShowBack />
        <ScrollView className={styles.scrollView} scrollY scrollIntoView={scrollTarget} scrollWithAnimation>
          <View className={`${styles.scrollContent} ${styles.bodyWithFooter}`}>
          <ConfirmationSummary vendor='renshe' batchId={planId} batchProjectId={activeProjectId || undefined} notice={confirmation.notice} correcting={correcting} contact={{ phone, email, address }} disabled={submitting} onNoticeConfirmed={confirmation.acceptNotice} />
          {(batchCheckError || batchChecking || !applicationEditable) && <View className={styles.warning}><Text>{batchChecking ? '正在核验批次状态…' : newRegistrationBlocked ? '当前报考项目已下架，不能新建报名；已有报名仍可继续办理' : batchCheckError || (correcting ? '当前报名不在有效补正期内' : availability.message || '请在我的报名查看已提交的报名')}</Text><Button variant='secondary' onClick={() => void refreshAvailability()}>刷新批次状态</Button></View>}
          <View className={styles.card}>
            <View className={styles.cardHeader}>
              <Text className={styles.title}>{plan.name}</Text>
              <Text className={styles.badge}>{plan.occupation_name}</Text>
            </View>
            <View className={styles.row}><Text className={styles.label}>报考项目</Text><Text className={styles.value}>{plan.project_name || plan.occupation_name}</Text></View>
            <View className={styles.row}>
              <Text className={styles.label}>报名时间</Text>
              <Text className={styles.value}>
                {formatCertificationApplyRange(plan)}
              </Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>考试安排</Text>
              <Text className={styles.value}>
                {formatDateTime(plan.exam_date, '待定')} · {plan.exam_location || '以批次安排为准'}
              </Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>技能等级</Text>
              <Text className={styles.value}>{plan.skill_level || '待核实'}</Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>考试 / 申报</Text>
              <Text className={styles.value}>
                {plan.exam_type || '待核实'} · {plan.application_type || '待核实'}
              </Text>
            </View>
          </View>

          <View className={styles.card}>
            <Text className={styles.sectionTitle}>本人身份</Text>
            <View className={styles.row}>
              <Text className={styles.label}>姓名</Text>
              <Text className={styles.value}>{realname?.real_name || '-'}</Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>身份证号</Text>
            <Text className={styles.value}>{realname?.id_card_raw || realname?.id_card || '-'}</Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>学校</Text>
              <Text className={styles.value}>{student?.school || '-'}</Text>
            </View>
            <View className={styles.row}>
              <Text className={styles.label}>专业</Text>
              <Text className={styles.value}>{student?.major || '-'}</Text>
            </View>
          </View>

          <View className={styles.card}>
            <Text className={styles.sectionTitle}>申报前材料检查</Text>
            <View className={styles.requirementList}>
              {materialChecks.map(item => (
                <View className={styles.requirementItem} key={item.label}>
                  {item.label}（{item.required ? '必填' : '选填'}）：{item.value ? '已提交' : '待提交'}
                </View>
              ))}
            </View>
            {!identityReady && (
              <View className={styles.warning}>
                实名或学生信息尚未审核通过，请先前往「我的-编辑资料」完成审核后再报名。
              </View>
            )}
            {identityReady && !materialsReady && (
              <View className={styles.warning}>
                本批次必填材料不完整，请先在「我的-编辑资料」补齐。提交后将保留本次材料版本。
              </View>
            )}
          </View>

          {application?.latest_rejection_reason && (
            <View className={styles.card}>
              <Text className={styles.sectionTitle}>补正要求</Text>
              <View className={styles.warning}>
                {application.latest_rejection_stage === 'external' ? '外审退回' : '初审退回'}：
                {application.latest_rejection_reason}
              </View>
              {Boolean(application.required_changes?.length) && (
                <View className={styles.requirementList}>
                  {application.required_changes?.map(change => (
                    <View className={styles.requirementItem} key={change}>{change}</View>
                  ))}
                </View>
              )}
            </View>
          )}

          <ReportingFields value={reporting} onChange={setReporting} options={reportingOptions} disabled={submitting} fieldIdPrefix='renshe-form-reporting' onFieldFocus={focusField} />
          {reportingError && <View className={styles.warning} id='renshe-submit-error'>{reportingError}</View>}
          <View className={styles.card}>
            <Text className={styles.sectionTitle}>报名联系信息</Text>
            <FormInput compact
              id='renshe-form-phone'
              label='联系电话'
              required
              placeholder='请输入手机号'
              value={phone}
              type='number'
              maxlength={11}
              error={errors.phone}
              adjustPosition={false}
              onFocus={() => focusField('renshe-form-phone')}
              onChange={setPhone}
            />
            <PhoneAuthButton
              decrypting={decrypting}
              handleGetPhoneNumber={handleGetPhoneNumber}
              onPhone={value => {
                setPhone(value)
                setErrors(previous => {
                  const next = { ...previous }
                  delete next.phone
                  return next
                })
              }}
            />
            <FormInput compact
              id='renshe-form-email'
              label='电子邮箱'
              required
              placeholder='用于接收报名和证书信息'
              value={email}
              error={errors.email}
              adjustPosition={false}
              onFocus={() => focusField('renshe-form-email')}
              onChange={setEmail}
            />
            <FormInput compact
              id='renshe-form-address'
              label='通讯地址'
              required
              placeholder='请填写证书邮寄地址'
              value={address}
              maxlength={256}
              error={errors.address}
              adjustPosition={false}
              onFocus={() => focusField('renshe-form-address')}
              onChange={setAddress}
            />
          </View>

          <View className={styles.card}>
            <Text className={styles.sectionTitle}>费用</Text>
            <PriceRow label='报名费' value={plan.price_cents / 100} />
            <PriceRow label='合计' value={plan.price_cents / 100} isTotal />
          </View>
          </View>
        </ScrollView>

        <RegistrationSubmitBar priceCents={plan.price_cents} loading={submitting} disabled={!canSubmit} disabledReason={submitBlockedReason}
          onSubmit={() => { void handleSubmit() }} label={newRegistrationBlocked ? '报考项目已下架' : !correcting && !availability.canApply ? availability.action : applicationId ? '重新提交审核' : '提交报名'} />
      </View>
    </AuthGuard>
  )
}
