export const ROLES = ['ADMIN', 'TEACHER', 'STUDENT'] as const;
export type Role = (typeof ROLES)[number];

export const PERIOD_STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'COMPLETED'] as const;
export type PeriodStatus = (typeof PERIOD_STATUSES)[number];

export const REQUEST_STATUSES = ['PENDING_VERIFICATION', 'VERIFIED', 'NEEDS_UPDATE', 'REJECTED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const COMPONENTS = ['MULTIPLE_CHOICE', 'ESSAY', 'BOTH'] as const;
export type Component = (typeof COMPONENTS)[number];

export const PAYMENT_METHODS = ['BANK_TRANSFER', 'CASH'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const REQUEST_ACTIONS = ['VERIFY', 'REQUEST_UPDATE', 'REJECT', 'REOPEN'] as const;
export type RequestAction = (typeof REQUEST_ACTIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Quản trị viên',
  TEACHER: 'Giáo viên',
  STUDENT: 'Học sinh',
};

export const PERIOD_STATUS_LABELS: Record<PeriodStatus, string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang mở',
  CLOSED: 'Đã đóng',
  COMPLETED: 'Đã hoàn tất',
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  PENDING_VERIFICATION: 'Chờ xác minh',
  VERIFIED: 'Đã xác minh',
  NEEDS_UPDATE: 'Cần bổ sung',
  REJECTED: 'Bị từ chối',
};

export const COMPONENT_LABELS: Record<Component, string> = {
  MULTIPLE_CHOICE: 'Trắc nghiệm',
  ESSAY: 'Tự luận',
  BOTH: 'Cả hai',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  BANK_TRANSFER: 'Chuyển khoản',
  CASH: 'Tiền mặt',
};

export const ACTION_LABELS: Record<string, string> = {
  SUBMIT: 'Học sinh nộp đăng ký',
  RESUBMIT: 'Học sinh gửi lại',
  VERIFY: 'Xác nhận thanh toán',
  REQUEST_UPDATE: 'Yêu cầu bổ sung',
  REJECT: 'Từ chối',
  REOPEN: 'Mở lại để chỉnh sửa',
};

export const DEFAULT_PERIOD_NAMES = ['Giữa kì I', 'Cuối kì I', 'Giữa kì II', 'Cuối kì II'] as const;

export const BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUCCESS_MESSAGE = 'Đăng ký phúc khảo thành công! Yêu cầu của bạn đang chờ giáo viên xác minh.';
