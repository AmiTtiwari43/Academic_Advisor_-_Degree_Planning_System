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
    advisor_email?: string;
    mentor_role?: string;
    assigned_students_count?: number;
    mentor_capacity_max?: number;
    reviewed_plans_count?: number;
    assigned_students?: {
      username: string;
      name: string;
    }[];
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

export interface GovernanceAssignedStudent {
  assignment_id: string;
  student_membership_id: string;
  student_user_id?: string;
  student_username: string;
  student_name: string;
  registration_number?: string;
  email?: string;
  phone_number?: string;
  programme_code?: string | null;
  programme_name?: string | null;
  cgpa?: number | null;
  earned_credits?: number | null;
  backlogs_count?: number;
  overall_risk_level?: string | null;
}

export interface GovernanceUserItem {
  membership_id: string;
  user_id: string;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  preferred_name: string;
  phone_number: string;
  registration_number: string;
  role: Role;
  is_active: boolean;
  is_staff: boolean;
  is_superuser: boolean;
  institution_id: string;
  institution_name: string;
  institution_code: string;
  assigned_students_count: number;
  mentor_capacity_max: number;
  assigned_students: GovernanceAssignedStudent[];
  assigned_mentor: {
    assignment_id: string;
    mentor_membership_id: string;
    mentor_username: string;
    mentor_name: string;
  } | null;
  student_record_id: string | null;
  programme_name: string | null;
  programme_code: string | null;
  cgpa: number | null;
  earned_credits: number | null;
  backlogs_count?: number;
  overall_risk_level?: string | null;
  reviewed_plans_count: number;
  created_at: string;
}

export interface GovernanceStudentResultSummary {
  student_record_id: string;
  status: string;
  programme_name: string | null;
  programme_code: string | null;
  curriculum_version: string | null;
  enrollment_term: string | null;
  expected_graduation_term: string | null;
  cgpa: number;
  min_cgpa_required: number;
  earned_credits: number;
  in_progress_credits: number;
  required_credits: number;
  remaining_credits: number;
  completion_percentage: number;
  is_degree_satisfied: boolean;
  overall_risk_level: string | null;
  risk_summary: string;
  completed_courses_count: number;
  in_progress_courses_count: number;
  planned_courses_count: number;
  backlogs_count: number;
}

export interface GovernanceStudentCourseEntry {
  id: string;
  course_code: string;
  course_title: string;
  term_code: string;
  term_name: string;
  credits_attempted: number;
  credits_earned: number;
  grade: string;
  status: string;
  verification_status: string;
  attempt_number: number;
}

export interface GovernancePlannedCourseItem {
  id: string;
  course_code: string;
  course_title: string;
  credits: number;
  term_code: string;
  term_index: number;
}

export interface GovernanceStudentBacklogItem {
  id: string;
  course_id: string;
  course_code: string;
  course_title: string;
  term_code: string;
  grade: string;
  credits: number;
  status: string;
  attempt_number: number;
  reason: string;
  retaking_term: string | null;
  retake_status: string;
  is_cleared: boolean;
}

export interface GovernanceStudentDetail {
  result: GovernanceStudentResultSummary;
  courses: {
    transcript: GovernanceStudentCourseEntry[];
    planned: GovernancePlannedCourseItem[];
    transfer_credits: {
      id: string;
      course_code: string;
      course_title: string;
      source_institution: string;
      credits: number;
      grade: string;
      is_verified: boolean;
    }[];
    exemptions: {
      id: string;
      course_code: string;
      course_title: string;
      reason: string;
    }[];
    active_plan_name: string | null;
    active_plan_status: string | null;
  };
  backlogs: GovernanceStudentBacklogItem[];
  cleared_backlogs: GovernanceStudentBacklogItem[];
}

export interface GovernanceFacultyDetail {
  assigned_students_count: number;
  mentor_capacity_max: number;
  assigned_students: GovernanceAssignedStudent[];
  reviewed_plans_count: number;
  recent_reviews: {
    id: string;
    plan_name: string;
    version_number: number;
    student_username: string;
    student_name: string;
    action: string;
    to_status: string;
    comments: string;
    created_at: string;
  }[];
  rectifications: {
    id: string;
    title: string;
    suggestion: string;
    status: string;
    student_username: string;
    student_name: string;
    created_at: string;
  }[];
}

export interface GovernanceUserDetailResponse extends GovernanceUserItem {
  student_detail: GovernanceStudentDetail | null;
  faculty_detail: GovernanceFacultyDetail | null;
}

export interface GovernanceUsersResponse {
  institution: InstitutionSummary;
  coordinators: GovernanceUserItem[];
  faculty: GovernanceUserItem[];
  students: GovernanceUserItem[];
  all_users: GovernanceUserItem[];
}

export interface GovernanceCreateUserPayload {
  username: string;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  preferred_name?: string;
  phone_number?: string;
  registration_number?: string;
  role: Exclude<Role, 'ADMIN'>;
  is_active?: boolean;
}

export interface GovernanceUpdateUserPayload {
  first_name?: string;
  last_name?: string;
  preferred_name?: string;
  email?: string;
  phone_number?: string;
  registration_number?: string;
  role?: Exclude<Role, 'ADMIN'>;
  is_active?: boolean;
}

export interface AdvisorAssignmentItem {
  id: string;
  institution: string;
  advisor: string;
  student: string;
  advisor_name: string;
  student_name: string;
  advisor_registration_number: string;
  student_registration_number: string;
  is_active: boolean;
  assigned_at: string;
  end_date?: string | null;
}

export type CurriculumRectificationStatus =
  | 'PENDING'
  | 'ADDRESSED'
  | 'RESOLVED'
  | 'DISMISSED';

export interface CurriculumRectificationItem {
  id: string;
  institution: string;
  student_record: string;
  student_username: string;
  student_name: string;
  student_registration_number: string;
  programme_code: string;
  plan?: string | null;
  curriculum_version?: string | null;
  created_by: string | number;
  created_by_username: string;
  title: string;
  suggestion: string;
  status: CurriculumRectificationStatus;
  resolution_note: string;
  resolved_by?: string | number | null;
  resolved_by_username?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CourseEntryRef {
  course_id?: string;
  course_code: string;
  course_title: string;
  term_code?: string;
  reason?: string;
  credits?: number;
}

export interface MentorCourseGuidanceItem {
  id: string;
  institution: string;
  student_record: string;
  student_username: string;
  student_name: string;
  student_registration_number: string;
  programme_code: string;
  mentor: string | number;
  mentor_username: string;
  mentor_name: string;
  plan?: string | null;
  target_term?: string | number | null;
  target_term_code?: string | null;
  title: string;
  recommended_courses: CourseEntryRef[];
  guidance_notes: string;
  is_acknowledged: boolean;
  created_at: string;
  updated_at: string;
}

export type AdvisingSessionStatus = 'REQUESTED' | 'ACCEPTED' | 'COMPLETED' | 'CANCELLED';

export interface SessionSubjectDecision {
  course_id?: string;
  course_code: string;
  course_title?: string;
  term_code?: string;
  decision: 'ACCEPTED' | 'REJECTED';
  comment?: string;
}

export interface AdvisingSessionItem {
  id: string;
  institution: string;
  student_record: string;
  student_username: string;
  student_name: string;
  student_registration_number: string;
  programme_code: string;
  mentor: string | number;
  mentor_username: string;
  mentor_name: string;
  mentor_email: string;
  plan?: string | null;
  plan_name?: string | null;
  purpose: string;
  preferred_timing: string;
  selected_subjects: CourseEntryRef[];
  status: AdvisingSessionStatus;
  scheduled_time: string;
  room_number: string;
  mentor_note: string;
  accepted_at?: string | null;
  mentor_feedback: string;
  subject_decisions: SessionSubjectDecision[];
  overall_subjects_decision: string;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}
