import type { Component, PaymentMethod, PeriodStatus, RequestStatus, Role } from '../../shared/constants';

export interface User {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
}
export interface Subject { id: string; name: string; isActive?: boolean }
export interface Period {
  id: string;
  name: string;
  academicYear: string;
  description: string;
  startsAt: string | null;
  registrationDeadline: string;
  status: PeriodStatus;
  feeAmount: number;
  paymentInstructions: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  transferDescription: string;
  hasQr: boolean;
  subjects: Subject[];
  isAccepting: boolean;
  requestCount?: number;
}
export interface ReviewRequest {
  id: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  className: string;
  periodId: string;
  periodName: string;
  academicYear: string;
  subjectId: string;
  subjectName: string;
  publishedScore: string;
  component: Component;
  paymentMethod: PaymentMethod;
  hasProof: boolean;
  status: RequestStatus;
  teacherMessage: string;
  exportNote: string;
  verifiedByName: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  canResubmit: boolean;
  events?: { id: string; action: string; fromStatus: string | null; toStatus: string; message: string; createdAt: string; actorName: string | null; actorRole: string | null }[];
}
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Summary {
  total: number; pending: number; verified: number; needsUpdate: number; rejected: number; totalStudents?: number;
}
export interface StudentRow {
  id: string; studentNumber: string; fullName: string; className: string; username: string;
  status: 'ACTIVE' | 'DISABLED'; mustChangePassword: boolean; lastLoginAt: string | null;
}
