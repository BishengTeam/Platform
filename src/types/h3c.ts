export type H3cRegistrationType = 'coupon' | 'student' | 'full'
export type H3cRegistrationStatus =
  | 'pending_payment'
  | 'pending_review'
  | 'rejected_awaiting_resubmission'
  | 'pending_refund_confirmation'
  | 'refund_processing'
  | 'approved'
  | 'final_approved'
  | 'refunded_closed'
  | 'cancelled'

export interface H3cProfileDefaults {
  identity_status: string | null
  candidate_name: string | null
  gender: string | null
  candidate_idcard: string | null
  school: string | null
  address: string | null
  phone: string | null
  email: string | null
  education: string | null
  first_name_en: string | null
  last_name_en: string | null
}

export interface H3cPriceOption {
  registration_type: H3cRegistrationType
  price_cents: number
}

export interface H3cExamBatchProduct {
  id: number
  product_id: number
  product_code: string
  product_name: string
  coupon_price_cents: number | null
  student_price_cents: number | null
  full_price_cents: number | null
}

export interface H3cExamBatch {
  id: number
  plan_id: number
  certification_code: string
  name: string
  status: string
  apply_start: string
  apply_end: string
  exam_date: string
  remaining_count: number
  exam_location: string | null
  description: string | null
  prices: H3cPriceOption[]
  payment_timeout_minutes: number
  max_material_bytes: number
  /** v2 多产品：批次包含的科目列表 */
  products?: H3cExamBatchProduct[]
}

export interface H3cMaterialUploadResult {
  material_type: string
  storage_key: string
  size_bytes: number
  sha256: string
}

export interface H3cExamScheduleOption {
  id: number
  name: string
  open_date_start: string
  open_date_end: string
  exam_location?: string | null
}

export interface H3cExamTimeSlot {
  slot_id: number
  label: string
  start_time: string
  remaining: number
}

export interface H3cRegistrationExamDate {
  date: string
  slots: H3cExamTimeSlot[]
}

export interface H3cRegistrationExamSchedule {
  id: number
  name: string
  exam_location?: string | null
  open_date_start: string
  open_date_end: string
  dates: H3cRegistrationExamDate[]
}

export interface H3cRegistrationExamOptions {
  schedules: H3cRegistrationExamSchedule[]
}

export interface H3cExamAttachment {
  id: number
  title: string
  file_url: string
  file_size: number | null
}

export interface H3cExamBooking {
  id: number
  registration_id: number
  schedule_id?: number
  schedule_name: string
  exam_location?: string | null
  subject_name: string
  slot_label: string
  slot_time: string
  exam_date: string
  status: 'booked' | 'cancelled' | 'completed' | 'no_show'
  change_count?: number
}

export interface H3cMaterial {
  id: number
  material_type: string
  version_no: number
  preview_url: string | null
  original_filename: string
  size_bytes: number
  sha256: string
  is_current: boolean
  uploaded_at: string
}

export interface H3cRegistration {
  id: number
  registration_no: string
  batch_id: number
  plan_id: number
  order_id: number
  registration_type: H3cRegistrationType
  status: H3cRegistrationStatus
  candidate_snapshot: Record<string, unknown>
  order_status: string
  price_cents: number
  out_trade_no: string | null
  paid_at: string | null
  resubmission_count: number
  rejection_count: number
  resubmission_due_at: string | null
  exam_date: string | null
  exam_location: string | null
  materials: H3cMaterial[]
  pending_correction?: {
    allowed_fields: string[]
    allowed_material_types: string[] | null
    reason_detail: string | null
    due_at: string
    status: string
  } | null
  versions?: Array<{ version_no: number; is_current: boolean; submitted_at: string }>
  latest_review: {
    decision: string
    reason_code: string | null
    reason_detail: string | null
    rejected_material_types: string[] | null
  } | null
  consultation_group?: {
    qrcode_url: string
    join_instructions?: string | null
    expires_at?: string | null
    contact_name?: string | null
    contact_phone?: string | null
  } | null
  created_at: string
  updated_at: string
}

export interface H3cOrderCreatePayload {
  notice_hash?: string
  batch_id: number
  batch_product_id?: number
  registration_type: H3cRegistrationType
  candidate_name: string
  gender: string
  candidate_idcard: string
  school: string
  address: string
  phone: string
  email: string
  education: string
  first_name_en: string
  last_name_en: string
  coupon_code?: string | null
  verify_code?: string | null
  coupon_proof_key?: string | null
  student_proof_key?: string | null
  student_verification_method?: import('../utils/h3cStudent').H3cStudentVerificationMethod | null
  exam_schedule_id?: number
  exam_slot_id?: number
  exam_date?: string
}
