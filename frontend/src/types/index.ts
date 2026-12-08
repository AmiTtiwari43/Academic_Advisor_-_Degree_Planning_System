export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  timestamp: string;
}

export interface ApiErrorPayload {
  message?: string;
  detail?: string;
  code?: string;
  field_errors?: Record<string, string[]>;
}

export type Role =
  | 'STUDENT'
  | 'ADVISOR'
  | 'COORDINATOR'
  | 'HOD'
  | 'ADMIN'
  | 'MENTOR'
  | 'MODERATOR';

export interface InstitutionSummary {
  id: string;
  name: string;
  code: string;
  domain?: string;
}

export interface InstitutionMembershipSummary {
  id: string;
  institution_id: string;
  institution_name: string;
  institution_code: string;
  role: Role;
  is_active: boolean;
}

export interface UserMe {
  id: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  preferred_name: string;
  phone_number: string;
  registration_number?: string;
  memberships: InstitutionMembershipSummary[];
  is_staff: boolean;
  is_superuser: boolean;
  access?: string;
  refresh?: string;
}

export interface SignUpPayload {
  username: string;
  email: string;
  password: string;
  confirm_password: string;
  first_name: string;
  last_name: string;
  institution_id: string;
  role: Exclude<Role, 'ADMIN'>;
  registration_number?: string;
  phone_number?: string;
  notes?: string;
}

export interface SignUpRequestItem {
  id: string;
  institution: string;
  institution_name: string;
  institution_code: string;
  user: string | number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  requested_role: Role;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  registration_number: string;
  notes: string;
  reviewed_by?: string | number | null;
  reviewed_by_username?: string | null;
  reviewed_at?: string | null;
  review_notes: string;
  created_at: string;
  updated_at: string;
}

export interface SignUpResponse extends Partial<UserMe> {
  requires_approval: boolean;
  request_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  detail?: string;
  signup_request?: SignUpRequestItem;
}

export interface UserProfileData {
  username?: string;
  registration_number?: string;
  first_name?: string;
  last_name?: string;
  preferred_name: string;
  email?: string;
  phone_number: string;
  role?: string;
  institution_name?: string;
  academic_summary?: {
    programme?: string;
    programme_code?: string;
    cgpa?: string;
    credits_earned?: number;
    status?: string;
    enrollment_term?: string;
    advisor?: string;
  };
}

export interface DemoAcademicSummary {
  programName: string;
  catalogYear: string;
  totalCreditsRequired: number;
  creditsEarned: number;
  creditsInProgress: number;
  cumulativeGpa: string;
  advisorName: string;
  advisorEmail: string;
  auditStatus: 'ON_TRACK' | 'AT_RISK' | 'ACTION_REQUIRED';
}
