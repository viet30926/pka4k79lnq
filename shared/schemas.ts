import { z } from 'zod';
import { COMPONENTS, PAYMENT_METHODS, PERIOD_STATUSES, REQUEST_ACTIONS, ROLES } from './constants';
import { parseScore } from './score';

const trimmed = (max: number, label: string) =>
  z.string({ error: `${label} không hợp lệ.` }).trim().min(1, `Vui lòng nhập ${label}.`).max(max, `${label} quá dài.`);

export const usernameSchema = z
  .string({ error: 'Tên đăng nhập không hợp lệ.' })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Tên đăng nhập gồm 3–32 ký tự chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang.');

export const passwordSchema = z
  .string({ error: 'Mật khẩu không hợp lệ.' })
  .min(8, 'Mật khẩu phải có ít nhất 8 ký tự.')
  .max(128, 'Mật khẩu quá dài.')
  .regex(/[A-Za-z]/, 'Mật khẩu phải có ít nhất một chữ cái.')
  .regex(/\d/, 'Mật khẩu phải có ít nhất một chữ số.');

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập tên đăng nhập.').max(64),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.').max(128),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp.',
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  });

export const setupSchema = z.object({
  setupToken: z.string().min(1, 'Vui lòng nhập mã thiết lập.').max(256),
  username: usernameSchema,
  fullName: trimmed(100, 'họ và tên'),
  password: passwordSchema,
});

/** Exam numbers (SBD) change with every exam, so they are entered by students per registration. */
export const examNumberSchema = z
  .string({ error: 'Vui lòng nhập SBD.' })
  .trim()
  .regex(/^[A-Za-z0-9]{3,20}$/, 'SBD gồm 3–20 ký tự chữ hoặc số (không dấu, không khoảng trắng).');

export const studentInputSchema = z.object({
  fullName: trimmed(100, 'họ và tên'),
  className: z.string().trim().min(1, 'Vui lòng nhập lớp.').max(20).default('12A4'),
});
export type StudentInput = z.infer<typeof studentInputSchema>;

export const studentCreateSchema = studentInputSchema.extend({ allowDuplicateName: z.boolean().optional() });

export const studentUpdateSchema = z.object({
  fullName: trimmed(100, 'họ và tên').optional(),
  className: z.string().trim().min(1).max(20).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});

export const bulkStudentsSchema = z.object({
  students: z.array(studentInputSchema).min(1, 'Danh sách trống.').max(100, 'Tối đa 100 học sinh mỗi lần.'),
});

export const userCreateSchema = z.object({
  username: usernameSchema,
  fullName: trimmed(100, 'họ và tên'),
  role: z.enum(['ADMIN', 'TEACHER']),
});

export const userUpdateSchema = z.object({
  fullName: trimmed(100, 'họ và tên').optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  role: z.enum(['ADMIN', 'TEACHER']).optional(),
});

export const subjectSchema = z.object({
  name: trimmed(60, 'tên môn'),
  isActive: z.boolean().optional(),
});

const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Thời gian không hợp lệ.');

export const periodSchema = z.object({
  name: trimmed(80, 'tên đợt'),
  academicYear: z
    .string()
    .trim()
    .regex(/^\d{4}\s*-\s*\d{4}$/, 'Năm học theo dạng 2026-2027.')
    .transform((v) => v.replace(/\s+/g, '')),
  description: z.string().trim().max(1000).default(''),
  startsAt: isoDate.nullable().optional(),
  registrationDeadline: isoDate,
  subjectIds: z.array(z.string().min(1)).min(1, 'Hãy chọn ít nhất một môn.').max(40),
  feeAmount: z.number({ error: 'Lệ phí không hợp lệ.' }).int().min(0).max(100_000_000).default(0),
  paymentInstructions: z.string().trim().max(2000).default(''),
  bankName: z.string().trim().max(100).default(''),
  accountHolder: z.string().trim().max(100).default(''),
  accountNumber: z.string().trim().max(40).default(''),
  transferDescription: z.string().trim().max(200).default(''),
});
export type PeriodInput = z.infer<typeof periodSchema>;

export const periodStatusSchema = z.object({ status: z.enum(PERIOD_STATUSES) });

export const requestItemSchema = z.object({
  subjectId: z.string().min(1, 'Vui lòng chọn môn thi.'),
  publishedScore: z.string().superRefine((v, ctx) => {
    const r = parseScore(v);
    if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error });
  }),
  component: z.enum(COMPONENTS, { error: 'Vui lòng chọn phần thi phúc khảo.' }),
});

export const submitRequestsSchema = z.object({
  periodId: z.string().min(1, 'Vui lòng chọn đợt phúc khảo.'),
  examNumber: examNumberSchema,
  paymentMethod: z.enum(PAYMENT_METHODS, { error: 'Vui lòng chọn hình thức thanh toán.' }),
  items: z.array(requestItemSchema).min(1, 'Hãy thêm ít nhất một môn.').max(20),
});
export type SubmitRequestsInput = z.infer<typeof submitRequestsSchema>;

export const resubmitRequestSchema = z.object({
  examNumber: examNumberSchema,
  publishedScore: requestItemSchema.shape.publishedScore,
  component: requestItemSchema.shape.component,
  paymentMethod: z.enum(PAYMENT_METHODS),
});

export const requestActionSchema = z.object({
  action: z.enum(REQUEST_ACTIONS),
  message: z.string().trim().max(500).default(''),
  exportNote: z.string().trim().max(200).optional(),
});

export const roleSchema = z.enum(ROLES);
