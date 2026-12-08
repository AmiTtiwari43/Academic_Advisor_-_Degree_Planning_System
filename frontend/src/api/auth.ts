import { apiClient } from './client';
import {
  AdvisorAssignmentItem,
  GovernanceCreateUserPayload,
  GovernanceUpdateUserPayload,
  GovernanceUserDetailResponse,
  GovernanceUserItem,
  GovernanceUsersResponse,
  InstitutionSummary,
  Role,
  SignUpPayload,
  SignUpRequestItem,
  SignUpResponse,
  UserMe,
  UserProfileData,
} from '../types';

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface PasswordResetConfirmData {
  uid: string;
  token: string;
  new_password: string;
}

export const authApi = {
  login: (credentials: LoginCredentials) =>
    apiClient.post<UserMe>('/api/auth/login/', credentials),

  register: (payload: SignUpPayload) =>
    apiClient.post<SignUpResponse>('/api/auth/register/', payload),

  refreshToken: (refresh: string) =>
    apiClient.post<{ access: string; refresh: string }>('/api/auth/token/refresh/', { refresh }),

  logout: () =>
    apiClient.post<{ detail: string }>('/api/auth/logout/'),

  getMe: () =>
    apiClient.get<UserMe>('/api/auth/me/'),

  getProfile: () =>
    apiClient.get<UserProfileData>('/api/auth/profile/'),

  updateProfile: (data: Partial<UserProfileData>) =>
    apiClient.patch<UserProfileData>('/api/auth/profile/', data),

  requestPasswordReset: (email: string) =>
    apiClient.post<{ detail: string }>('/api/auth/password-reset/', { email }),

  confirmPasswordReset: (data: PasswordResetConfirmData) =>
    apiClient.post<{ detail: string }>('/api/auth/password-reset/confirm/', data),

  getInstitutions: () =>
    apiClient.get<InstitutionSummary[]>('/api/institutions/'),

  getSignUpRequests: (statusFilter = 'ALL') =>
    apiClient.get<SignUpRequestItem[]>('/api/auth/signup-requests/', {
      params: { status: statusFilter },
    }),

  approveSignUpRequest: (id: string, reviewNotes = '', assignRole?: Role) =>
    apiClient.post<SignUpRequestItem>(`/api/auth/signup-requests/${id}/approve/`, {
      review_notes: reviewNotes,
      ...(assignRole ? { assign_role: assignRole } : {}),
    }),

  rejectSignUpRequest: (id: string, reviewNotes = '') =>
    apiClient.post<SignUpRequestItem>(`/api/auth/signup-requests/${id}/reject/`, {
      review_notes: reviewNotes,
    }),

  getGovernanceUsers: () =>
    apiClient.get<GovernanceUsersResponse>('/api/auth/admin/users/'),

  getGovernanceUserDetail: (membershipId: string) =>
    apiClient.get<GovernanceUserDetailResponse>(`/api/auth/admin/users/${membershipId}/`),

  createGovernanceUser: (payload: GovernanceCreateUserPayload) =>
    apiClient.post<GovernanceUserItem>('/api/auth/admin/users/', payload),

  updateGovernanceUser: (membershipId: string, payload: GovernanceUpdateUserPayload) =>
    apiClient.patch<GovernanceUserItem>(`/api/auth/admin/users/${membershipId}/`, payload),

  deleteGovernanceUser: (membershipId: string) =>
    apiClient.delete<void>(`/api/auth/admin/users/${membershipId}/`),

  getHodMentors: () =>
    apiClient.get<GovernanceUserItem[]>('/api/auth/hod/mentors/'),

  createHodMentor: (payload: GovernanceCreateUserPayload) =>
    apiClient.post<GovernanceUserItem>('/api/auth/hod/mentors/', payload),

  updateHodMentor: (membershipId: string, payload: GovernanceUpdateUserPayload) =>
    apiClient.patch<GovernanceUserItem>(`/api/auth/hod/mentors/${membershipId}/`, payload),

  deleteHodMentor: (membershipId: string) =>
    apiClient.delete<void>(`/api/auth/hod/mentors/${membershipId}/`),

  getAdvisorAssignments: () =>
    apiClient.get<AdvisorAssignmentItem[]>('/api/advising/assignments/'),

  createAdvisorAssignment: (payload: {
    institution?: string;
    advisor: string;
    student?: string;
    student_record?: string;
    replace_existing?: boolean;
  }) => apiClient.post<AdvisorAssignmentItem>('/api/advising/assignments/', payload),

  deleteAdvisorAssignment: (id: string) =>
    apiClient.delete<void>(`/api/advising/assignments/${id}/`),
};
