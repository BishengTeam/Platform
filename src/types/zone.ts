/**
 * Zone 聚合响应类型 — 对应后端 app/schemas/zone.py
 *
 * 后端 Zone 模块已按聚合端点设计实现，前端收敛为 7 个端点调用。
 * 2026-06-16 对齐后端 OpenAPI schema：
 *   - BannerBrief 移除 start_time/end_time/is_active（后端 BannerBrief 无此三字段）
 *   - TrainingBrief 补充 location/start_time/end_time/max_participants/cert_type/price
 */

// ============================================================
// 原子类型
// ============================================================

/** Banner 条目 */
export interface BannerBrief {
  id: number
  image_url: string
  jump_link: string | null
  /** 跳转资源类型: cert / course / activity / zone / url */
  target_type: string | null
  /** 跳转资源 ID */
  target_id: number | null
  sort: number
}

/** Zone 专区卡片 */
export interface ZoneBrief {
  id: number
  zone_type: string
  title: string
  cover_url: string | null
  description: string | null
  sort_order: number
}

/** 登录后弹窗海报（1280×1080，纯图片，jump_link 为站内路径） */
export interface PopupBrief {
  id: number
  image_url: string
  jump_link: string | null
  sort: number
}

/** 课程简要 */
export interface CourseBrief {
  id: number
  title: string
  category: string
  description: string | null
  cover_url: string
  price: number
  price_yuan: string
  teacher_name: string | null
}

/** 竞赛赛道（含余量） */
export interface CompetitionTrackBrief {
  id: number
  name: string
  max_participants: number
  enrolled: number
  remaining: number | null
  sort_order: number
}

/** 赛事 */
export interface CompetitionCustomField {
  key: string
  label: string
  type: string
  required: boolean
  placeholder?: string | null
  max_length?: number | null
  options?: string[] | null
  sort_order: number
}

/** 在线查阅附件（PDF 转页图，仅可见不可下载；详情接口返回） */
export interface CompetitionAttachment {
  title: string
  pages: string[]
}

export interface CompetitionBrief {
  id: number
  name: string
  description: string | null
  cover_url: string | null
  /** 详情页长图海报（完整展示不裁切）；仅详情接口返回，空则回退 cover_url */
  poster_url?: string | null
  /** 在线查阅附件；仅详情接口返回 */
  attachments?: CompetitionAttachment[] | null
  start_time: string | null
  end_time: string | null
  registration_deadline: string | null
  is_active: boolean
  /** 详情页展示开关；后端未返回（旧版本）时按展示处理 */
  show_schedule?: boolean
  show_signup?: boolean
  /** 「我要换证」入口开关：后台按赛事开启，未返回按关闭处理 */
  show_cert_exchange?: boolean
  /** 换证登记表链接：后台按赛事配置，空则回退内置默认链接 */
  cert_exchange_url?: string | null
  tracks: CompetitionTrackBrief[]
  custom_fields: CompetitionCustomField[] | null
  /** 绑定的练习题库；仅详情接口返回，后端未返回（旧版本）或未绑定时不显示入口 */
  quiz_library?: { id: number; name: string } | null
  created_at: string
}

/** 我的竞赛报名（GET /api/competition/my-registrations） */
export interface CompetitionMyRegistration {
  id: number
  competition_id: number | null
  competition_name: string
  track_id: number | null
  track: string | null
  school: string
  real_name: string | null
  phone: string | null
  custom_field_values: Record<string, string | string[]> | null
  registration_deadline: string | null
  end_time: string | null
  custom_fields: CompetitionCustomField[] | null
  /** 报名截止前为 true；截止/结束后仅可查看 */
  editable: boolean
  created_at: string | null
}

/** 活动简要 */
export interface ActivityBrief {
  id: number
  title: string
  description: string | null
  cover_url: string | null
  location: string | null
  start_time: string | null // ISO 8601
  end_time: string | null   // ISO 8601
  max_participants: number | null
  related_cert_id: number | null
  related_course_id: number | null
  live_url: string | null
  group_qrcode_url: string | null
  registration_deadline: string | null
}

/** 认证项目 */
export interface CertificationResponse {
  id: number
  name: string
  chinese_name: string
  code: string
  vendor: 'H3C' | '深信服' | 'NISP' | '人社'
  requires_xuexin: boolean
  pay_first: boolean
  /** 首页认证专区通栏大图（1404×640）；空则回退厂商渐变占位 */
  home_cover_url: string | null
}

/** 训练/培训简要 — 对齐后端 AdminTrainingListItem */
export interface TrainingBrief {
  id: number
  title: string
  description: string | null
  cover_url: string | null
  location: string | null
  start_time: string | null
  end_time: string | null
  max_participants: number
  cert_type: string | null
  price: number
}

/** 单个专区的聚合数据块 */
export interface ZoneSectionData {
  items: ZoneBrief[]
  courses?: CourseBrief[] | null
  activities?: ActivityBrief[] | null
  /** 英才计划专区活动（Activity category='yingcai'） */
  yingcai_activities?: ActivityBrief[] | null
  certifications?: CertificationResponse[] | null
  trainings?: TrainingBrief[] | null
  competitions?: CompetitionBrief[] | null
}

/** 公众号推文简要 — 首页资讯栏（后端定时同步公众号发布列表落库） */
export interface GzhArticleBrief {
  id: number
  title: string
  url: string
  thumb_url: string | null
  publish_time: string | null
}

// ============================================================
// 聚合响应体
// ============================================================

/** GET /api/zones 首页聚合 */
export interface HomeAggregationResponse {
  banners: BannerBrief[]
  zones: Record<string, ZoneSectionData> // key = "cert"|"study"|"competition"|"activity"|"yingcai"
  /** 登录后弹窗海报：后端取时间窗内 sort 最小的一条，无则缺省 */
  popup?: PopupBrief | null
  /** 公众号资讯：最新 10 条，无则缺省（首页 ticker 整条隐藏、新闻资讯 tab 不出现） */
  gzh_articles?: GzhArticleBrief[] | null
}

// ============================================================
// 扩展类型 — 带 pricing 等表单需要的前端展示字段
// ============================================================

export interface CertificationDetail extends CertificationResponse {
  price: number
  examCode: string
  examDuration: string
  questionCount: number
  passingScore: number
}
