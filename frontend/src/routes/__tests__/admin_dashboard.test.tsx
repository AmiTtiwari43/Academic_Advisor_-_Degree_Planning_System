import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { AdminDashboardPage } from '../AdminDashboardPage';
import { authApi } from '../../api/auth';
import * as authContext from '../../context/AuthContext';

describe('AdminDashboardPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockGovernanceResponse = {
    institution: {
      id: 'inst-aust',
      name: 'Aurelia University of Science & Technology',
      code: 'AUST',
      domain: 'aust.edu',
    },
    coordinators: [
      {
        membership_id: 'mem-coord-1',
        user_id: '10',
        username: 'coordinator_cora',
        email: 'cora@aust.edu',
        first_name: 'Cora',
        last_name: 'Vance',
        preferred_name: 'Dr. Vance',
        phone_number: '+1 (555) 019-4820',
        registration_number: 'ADM-2026-0002',
        role: 'COORDINATOR' as const,
        is_active: true,
        is_staff: true,
        is_superuser: false,
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        assigned_students_count: 0,
        mentor_capacity_max: 10,
        assigned_students: [],
        assigned_mentor: null,
        student_record_id: null,
        programme_name: null,
        programme_code: null,
        cgpa: null,
        earned_credits: null,
        reviewed_plans_count: 0,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    faculty: [
      {
        membership_id: 'mem-mentor-1',
        user_id: '11',
        username: 'mentor_rachel',
        email: 'rachel@aust.edu',
        first_name: 'Rachel',
        last_name: 'Kim',
        preferred_name: 'Dr. Kim',
        phone_number: '+1 (555) 019-5501',
        registration_number: 'MNT-2026-0006',
        role: 'MENTOR' as const,
        is_active: true,
        is_staff: true,
        is_superuser: false,
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        assigned_students_count: 2,
        mentor_capacity_max: 10,
        assigned_students: [],
        assigned_mentor: null,
        student_record_id: null,
        programme_name: null,
        programme_code: null,
        cgpa: null,
        earned_credits: null,
        reviewed_plans_count: 3,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    students: [
      {
        membership_id: 'mem-stu-1',
        user_id: '12',
        username: 'student_alex',
        email: 'alex@aust.edu',
        first_name: 'Alex',
        last_name: 'Rivera',
        preferred_name: 'Alex',
        phone_number: '+1 (555) 019-7002',
        registration_number: 'STU-2026-0002',
        role: 'STUDENT' as const,
        is_active: true,
        is_staff: false,
        is_superuser: false,
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        assigned_students_count: 0,
        mentor_capacity_max: 10,
        assigned_students: [],
        assigned_mentor: {
          assignment_id: 'aa-1',
          mentor_membership_id: 'mem-mentor-1',
          mentor_username: 'mentor_rachel',
          mentor_name: 'Rachel Kim',
        },
        student_record_id: 'rec-alex',
        programme_name: 'B.S. Computer Science',
        programme_code: 'CS-BS',
        cgpa: 9.2,
        earned_credits: 62,
        reviewed_plans_count: 0,
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    all_users: [],
  };

  it('displays pending sign-ups, coordinators, faculty, and students tabs for Admin with HOD promotion', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: '1',
        username: 'admin_super',
        email: 'registrar@aust.edu',
        first_name: 'Arthur',
        last_name: 'Pendelton',
        preferred_name: 'Arthur',
        phone_number: '+1 (555) 019-2831',
        memberships: [],
        is_staff: true,
        is_superuser: true,
      },
      activeMembership: {
        id: 'm-admin',
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        role: 'ADMIN',
        is_active: true,
      },
      activeRole: 'ADMIN',
      unifiedRole: 'MODERATOR',
      isModerator: true,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      switchMembership: vi.fn(),
      hasRole: vi.fn(),
      refreshUser: vi.fn(),
    });

    const pendingMentor = {
      id: 'req-m-1',
      institution: 'inst-aust',
      institution_name: 'Aurelia University of Science & Technology',
      institution_code: 'AUST',
      user: '55',
      username: 'pending_mentor_sam',
      email: 'sam@aust.edu',
      first_name: 'Sam',
      last_name: 'Patel',
      requested_role: 'MENTOR' as const,
      status: 'PENDING' as const,
      registration_number: 'MNT-2026-0101',
      notes: 'Faculty mentor application',
      review_notes: '',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };

    vi.spyOn(authApi, 'getGovernanceUsers').mockResolvedValue(mockGovernanceResponse);
    vi.spyOn(authApi, 'getSignUpRequests').mockResolvedValue([pendingMentor]);
    vi.spyOn(authApi, 'approveSignUpRequest').mockResolvedValue({
      ...pendingMentor,
      status: 'APPROVED',
    });

    render(
      <BrowserRouter>
        <AdminDashboardPage />
      </BrowserRouter>
    );

    expect(await screen.findByText(/University Administration & User Directory/i)).toBeInTheDocument();
    expect(screen.getByText('pending_mentor_sam')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Make HOD/i }));
    await waitFor(() => {
      expect(authApi.approveSignUpRequest).toHaveBeenCalledWith(
        'req-m-1',
        'Verified & appointed as HOD',
        'HOD'
      );
    });

    // Switch to Coordinators tab -> Admin sees Edit/Remove buttons
    fireEvent.click(screen.getByRole('tab', { name: /Coordinators \(1\)/i }));
    expect(await screen.findByText('coordinator_cora')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remove/i })).toBeInTheDocument();

    // Switch to Faculty tab & Students tab
    fireEvent.click(screen.getByRole('tab', { name: /Faculty & HODs \(1\)/i }));
    expect(await screen.findByText('mentor_rachel')).toBeInTheDocument();

    // Switch to Students tab -> renders Registration ID, Student Name, Email, Programme, Mentor
    fireEvent.click(screen.getByRole('tab', { name: /Students \(1\)/i }));
    expect(await screen.findByText('STU-2026-0002')).toBeInTheDocument();
    expect(screen.getByText('Alex Rivera')).toBeInTheDocument();
    expect(screen.getByText('alex@aust.edu')).toBeInTheDocument();
  });

  it('prevents Coordinator UI from showing Remove button on Coordinators', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: '10',
        username: 'coordinator_cora',
        email: 'cora@aust.edu',
        first_name: 'Cora',
        last_name: 'Vance',
        preferred_name: 'Dr. Vance',
        phone_number: '',
        memberships: [],
        is_staff: true,
        is_superuser: false,
      },
      activeMembership: {
        id: 'mem-coord-1',
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        role: 'COORDINATOR',
        is_active: true,
      },
      activeRole: 'COORDINATOR',
      unifiedRole: 'MODERATOR',
      isModerator: true,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      switchMembership: vi.fn(),
      hasRole: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.spyOn(authApi, 'getGovernanceUsers').mockResolvedValue(mockGovernanceResponse);
    vi.spyOn(authApi, 'getSignUpRequests').mockResolvedValue([]);

    render(
      <BrowserRouter>
        <AdminDashboardPage />
      </BrowserRouter>
    );

    expect(await screen.findByText(/University Administration & User Directory/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Coordinators \(1\)/i }));
    expect(await screen.findByText('coordinator_cora')).toBeInTheDocument();
    expect(screen.getByText('Admin Only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/i })).not.toBeInTheDocument();
  });
});
