export interface OrderItem {
  icon: string
  label: string
  badge: number
}

export interface ProfileFunction {
  icon: string
  label: string
  value: string
}

export interface ProfileMenuItem {
  icon: string
  label: string
  route?: string
  /** 图标底座背景色（个人中心宫格/列表色彩系统） */
  iconBg?: string
  /** 图标前景色 */
  iconColor?: string
  /** 功能尚未上线：点击只弹提示，不跳转 */
  comingSoon?: boolean
}

/** 对应后端 GET /api/user/profile 返回值 (UserProfileDetail schema) */
export interface UserProfileDetail {
  id: number
  openid: string
  phone: string | null
  email: string | null
  real_name: string | null
  id_card: string | null
  user_type: string | null
  gender: string | null
  education: string | null
  school: string | null
  major: string | null
  organization: string | null
  identity_status: string | null
  created_at: string
  /** 明文手机号（仅已实名时返回） */
  phone_raw: string | null
  /** 明文身份证号（仅已实名时返回） */
  id_card_raw: string | null
  /** 姓名拼音 */
  pinyin: string | null
  /** 名（拼音） */
  first_name: string | null
  /** 姓（拼音） */
  last_name: string | null
  /** 年龄（从身份证号推算） */
  age: number | null
  /** 国家 */
  country: string
  /** 语言 */
  language: string
}

/** 对应后端 PUT /api/user/profile 请求体 (UserProfileUpdate schema) */
export interface UserProfileUpdatePayload {
  nickname?: string
  email?: string
  province?: string
  city?: string
  address?: string
  /** 用户自填姓名：练习/考试成绩统计归属用（非实名） */
  declared_name?: string
}

// ================================================================
// 重构后类型：GET /api/user/profile 聚合返回结构
// ================================================================

/** Level 1 — 用户可自由编辑，无需审核 */
export interface UserProfileL1 {
  nickname: string | null
  email: string | null
  phone: string | null
  /** 明文手机号（仅已实名本人返回；脱敏 phone 不可用于表单回填/提交） */
  phone_raw: string | null
  province: string | null
  city: string | null
  address: string | null
  /** 自填姓名：练习/考试成绩统计归属用（非实名） */
  declared_name?: string | null
}

/** Level 2 — 实名信息（需审核） */
export interface UserRealnameL2 {
  user_type: 'student' | 'enterprise' | 'social' | null
  real_name: string | null
  /** 脱敏身份证号，如 5101****1237 */
  id_card: string | null
  /** 身份证正面 OSS key */
  id_card_front_oss: string | null
  /** 身份证反面 OSS key */
  id_card_back_oss: string | null
  gender: string | null
  age: number | null
  /** 户籍地（后端根据身份证号自动推导） */
  census_register: string | null
  identity_status: string | null
  reject_reason: string | null
  verified_at: string | null
  /** 明文身份证号 — 已实名本人或管理端返回 */
  id_card_raw: string | null
  /** 中文姓 */
  last_name_zh: string | null
  /** 中文名 */
  first_name_zh: string | null
  /** 英文姓（拼音） */
  last_name_en: string | null
  /** 英文名（拼音） */
  first_name_en: string | null
  /** 二寸免冠照 OSS key */
  avatar_oss: string | null
  /** 出生日期（后端自动计算） */
  birth_date: string | null
  /** 邮编（后端自动计算） */
  zip_code: string | null
  /** 政治面貌 */
  political_status: string | null
  /** 民族 */
  ethnicity: string | null
}

/** Level 2 — 学生信息（需审核，仅 user_type=student） */
export interface UserStudentL2 {
  education: string | null
  school: string | null
  major: string | null
  student_card_oss: string | null
  student_status: string | null
  reject_reason: string | null
  verified_at: string | null
  /** 学籍报告 PDF OSS key */
  enrollment_pdf_oss: string | null
  /** 学位证书图片 OSS key */
  degree_cert_oss: string | null
}

/** Level 2 — 企业信息（需审核，仅 user_type=enterprise） */
export interface UserEnterpriseL2 {
  organization: string | null
  enterprise_status: string | null
  reject_reason: string | null
  verified_at: string | null
}

/** GET /api/user/profile 聚合返回值（前端组装） */
export interface UserProfileAggregated {
  /** 微信 openid */
  openid: string | null
  /** 注册时间 */
  created_at: string | null
  profile: UserProfileL1
  realname?: UserRealnameL2
  student?: UserStudentL2
  enterprise?: UserEnterpriseL2
  level2_edit_count: number
  level2_edit_reset: string | null
  /** 编辑次数上限（后端下发） */
  edit_count_limit: number
  /** 距离下次重置的小时数，null 时不展示重置时间 */
  edit_count_reset_hours: number | null
}

// ================================================================
// 新增 Service 函数的请求 / 响应类型
// ================================================================

/** POST /api/user/identity — 提交/修改实名信息（触发审核） */
export interface UpdateIdentityPayload {
  user_type: 'student' | 'enterprise' | 'social'
  real_name: string
  id_card_number: string
  id_card_front_oss: string
  id_card_back_oss: string
  last_name_zh?: string
  first_name_zh?: string
  last_name_en?: string
  first_name_en?: string
  avatar_oss: string
  political_status: string
  ethnicity: string
}

/** POST /api/user/student — 首次提交学生信息（触发审核） */
export interface SubmitStudentPayload {
  education: string
  school: string
  major: string
  student_card_oss: string
  enrollment_pdf_oss?: string
  degree_cert_oss?: string
}

/** POST /api/user/student — 修改学生信息（触发审核，字段通过服务端 GET 后合并补全） */
export interface UpdateStudentPayload {
  education?: string
  school?: string
  major?: string
  student_card_oss?: string
  enrollment_pdf_oss?: string
  degree_cert_oss?: string
}

/** POST /api/user/enterprise — 首次提交企业信息（触发审核） */
export interface SubmitEnterprisePayload {
  organization: string
}

/** POST /api/user/enterprise — 修改企业信息（触发审核，字段通过服务端 GET 后合并补全） */
export interface UpdateEnterprisePayload {
  organization?: string
}
