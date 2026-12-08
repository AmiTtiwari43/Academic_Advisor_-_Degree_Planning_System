import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { HodMentorAssignmentPage } from '../HodMentorAssignmentPage';
import { Sidebar } from '../../components/Sidebar/Sidebar';
import { authApi } from '../../api/auth';
import { academicRecordsApi, StudentRecord } from '../../api/academicRecords';
import { advisingApi } from '../../api/advising';
import * as authContext from '../../context/AuthContext';

describe('HodMentorAssignmentPage Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'u-hod',
        username: 'hod_alan',
        email: 'alan@aust.edu',
        first_name: 'Alan',
        last_name: 'Sterling',
        preferred_name: 'Dr. Sterling',
        phone_number: '+1 (555) 010-2000',
        memberships: [],
        is_staff: true,
        is_superuser: false,
      },
      activeMembership: {
        id: 'm-hod',
        institution_id: 'inst-aust',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        role: 'HOD',
        is_active: true,
      },
      activeRole: 'HOD',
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
  });

  const mockMentors = [
    {
      membership_id: 'mem-rachel',
      user_id: '21',
      username: 'mentor_rachel',
      email: 'rachel@aust.edu',
      first_name: 'Rachel',
      last_name: 'Kim',
      preferred_name: 'Rachel Kim',
      phone_number: '+1 (555) 222-3300',
      registration_number: 'MNT-2026-0006',
      role: 'MENTOR' as const,
      is_active: true,
      is_staff: true,
      is_superuser: false,
      institution_id: 'inst-aust',
      institution_name: 'Aurelia University of Science & Technology',
      institution_code: 'AUST',
      assigned_students_count: 1,
      mentor_capacity_max: 10,
      assigned_students: [],
      assigned_mentor: null,
      student_record_id: null,
      programme_name: null,
      programme_code: null,
      cgpa: null,
      earned_credits: null,
      reviewed_plans_count: 2,
      created_at: '2026-12-01T00:00:00Z',
    },
    {
      membership_id: 'mem-full',
      user_id: '22',
      username: 'advisor_full',
      email: 'full@aust.edu',
      first_name: 'Robert',
      last_name: 'Full',
      preferred_name: 'Dr. Full',
      phone_number: '+1 (555) 222-3399',
      registration_number: 'FAC-2026-0010',
      role: 'ADVISOR' as const,
      is_active: true,
      is_staff: true,
      is_superuser: false,
      institution_id: 'inst-aust',
      institution_name: 'Aurelia University of Science & Technology',
      institution_code: 'AUST',
      assigned_students_count: 10,
      mentor_capacity_max: 10,
      assigned_students: [],
      assigned_mentor: null,
      student_record_id: null,
      programme_name: null,
      programme_code: null,
      cgpa: null,
      earned_credits: null,
      reviewed_plans_count: 5,
      created_at: '2026-12-01T00:00:00Z',
    },
  ];

  const mockStudents: StudentRecord[] = [
    {
      id: 'rec-marcus',
      institution: 'inst-aust',
      student: '31',
      student_username: 'student_marcus',
      student_first_name: 'Marcus',
      student_last_name: 'Vance',
      student_registration_number: 'STU-2026-0003',
      student_email: 'marcus.vance@aust.edu',
      programme: 'prog-se',
      programme_code: 'SE-BS',
      programme_name: 'B.S. Software Engineering',
      pinned_curriculum: 'cv-1',
      curriculum_version_number: 1,
      enrollment_term: 't-1',
      enrollment_term_code: 'FA2025',
      repeated_course_policy: 'BEST_GRADE',
      status: 'ACTIVE',
      cached_cgpa: '5.91',
      cached_total_credits: '29.00',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'rec-alex',
      institution: 'inst-aust',
      student: '32',
      student_username: 'student_alex',
      student_first_name: 'Alex',
      student_last_name: 'Rivera',
      student_registration_number: 'STU-2026-0002',
      student_email: 'alex.rivera@aust.edu',
      programme: 'prog-cs',
      programme_code: 'CS-BS',
      programme_name: 'B.S. Computer Science',
      pinned_curriculum: 'cv-1',
      curriculum_version_number: 1,
      enrollment_term: 't-1',
      enrollment_term_code: 'FA2024',
      repeated_course_policy: 'BEST_GRADE',
      status: 'ACTIVE',
      cached_cgpa: '8.44',
      cached_total_credits: '62.00',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];

  const makeAssignments = () => [
    {
      id: 'aa-alex',
      institution: 'inst-aust',
      advisor: 'mem-rachel',
      advisor_name: 'Rachel Kim',
      advisor_registration_number: 'MNT-2026-0006',
      student: 'mem-alex',
      student_name: 'Alex Rivera',
      student_registration_number: 'STU-2026-0002',
      is_active: true,
      assigned_at: '2026-12-01T00:00:00Z',
    },
    ...Array.from({ length: 10 }, (_, idx) => ({
      id: `aa-full-${idx}`,
      institution: 'inst-aust',
      advisor: 'mem-full',
      advisor_name: 'Robert Full',
      advisor_registration_number: 'FAC-2026-0010',
      student: `mem-f-${idx}`,
      student_name: `Cap Student ${idx}`,
      student_registration_number: `STU-2026-90${idx}`,
      is_active: true,
      assigned_at: '2026-12-01T00:00:00Z',
    })),
  ];

  it('allows HOD to search students/mentors, drag-and-drop assign, block 10/10 full mentors, and unassign', async () => {
    vi.spyOn(authApi, 'getHodMentors').mockResolvedValue(mockMentors);
    vi.spyOn(academicRecordsApi, 'getStudentRecords').mockResolvedValue(mockStudents);
    vi.spyOn(authApi, 'getAdvisorAssignments').mockResolvedValue(makeAssignments());
    vi.spyOn(advisingApi, 'fetchRectifications').mockResolvedValue([]);
    const createAssignSpy = vi.spyOn(authApi, 'createAdvisorAssignment').mockResolvedValue({
      id: 'aa-marcus',
      institution: 'inst-aust',
      advisor: 'mem-rachel',
      advisor_name: 'Rachel Kim',
      advisor_registration_number: 'MNT-2026-0006',
      student: 'mem-marcus',
      student_name: 'Marcus Vance',
      student_registration_number: 'STU-2026-0003',
      is_active: true,
      assigned_at: '2026-12-01T00:00:00Z',
    });
    const deleteAssignSpy = vi.spyOn(authApi, 'deleteAdvisorAssignment').mockResolvedValue(undefined);

    render(
      <BrowserRouter>
        <HodMentorAssignmentPage />
      </BrowserRouter>
    );

    expect(await screen.findByText(/HOD Mentor Assignment & Drag-and-Drop Board/i)).toBeInTheDocument();

    // Filter students via search bar to Marcus Vance
    const stuSearch = screen.getByLabelText(/Search students to assign/i);
    fireEvent.change(stuSearch, { target: { value: 'Marcus' } });
    expect(screen.getByTestId('student-drag-card-student_marcus')).toBeInTheDocument();
    expect(screen.queryByTestId('student-drag-card-student_alex')).not.toBeInTheDocument();

    // Filter mentors via search bar to Rachel Kim
    const mentorSearch = screen.getByLabelText(/Search mentors/i);
    fireEvent.change(mentorSearch, { target: { value: 'Rachel' } });
    expect(screen.getByTestId('mentor-dropzone-mentor_rachel')).toBeInTheDocument();
    expect(screen.queryByTestId('mentor-dropzone-advisor_full')).not.toBeInTheDocument();

    // Drag Marcus card & drop onto Rachel's mentor bucket
    const store: Record<string, string> = {};
    const mockDataTransfer = {
      setData: (type: string, val: string) => {
        store[type] = val;
      },
      getData: (type: string) => store[type] || '',
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    const marcusCard = screen.getByTestId('student-drag-card-student_marcus');
    const rachelZone = screen.getByTestId('mentor-dropzone-mentor_rachel');
    fireEvent.dragStart(marcusCard, { dataTransfer: mockDataTransfer });
    fireEvent.dragOver(rachelZone, { dataTransfer: mockDataTransfer });
    fireEvent.drop(rachelZone, { dataTransfer: mockDataTransfer });

    await waitFor(() => {
      expect(createAssignSpy).toHaveBeenCalledWith({
        institution: 'inst-aust',
        advisor: 'mem-rachel',
        student_record: 'rec-marcus',
        replace_existing: true,
      });
    });

    // Clear mentor search -> verify full 10/10 mentor rejects drop cleanly without API call
    fireEvent.change(mentorSearch, { target: { value: '' } });
    createAssignSpy.mockClear();
    const fullZone = await screen.findByTestId('mentor-dropzone-advisor_full');
    fireEvent.dragStart(marcusCard, { dataTransfer: mockDataTransfer });
    fireEvent.drop(fullZone, { dataTransfer: mockDataTransfer });
    expect(await screen.findByText(/Mentor Limit Reached \(Max 10\)/i)).toBeInTheDocument();
    expect(createAssignSpy).not.toHaveBeenCalled();

    // Click Unassign on Alex Rivera inside Rachel's bucket
    fireEvent.click(screen.getByRole('button', { name: /Unassign Alex Rivera/i }));
    await waitFor(() => {
      expect(deleteAssignSpy).toHaveBeenCalledWith('aa-alex');
    });
  });

  it('shows Mentor Assignments link in HOD Sidebar without Student-only routes', () => {
    render(
      <BrowserRouter>
        <Sidebar
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          isMobileOpen={false}
          onMobileClose={vi.fn()}
        />
      </BrowserRouter>
    );

    expect(screen.getByText('HOD Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Mentor Assignments')).toBeInTheDocument();
    expect(screen.getByText('Advising Oversight')).toBeInTheDocument();
    expect(screen.queryByText('Degree Planner')).not.toBeInTheDocument();
    expect(screen.queryByText('Degree Audit')).not.toBeInTheDocument();
    expect(screen.queryByText('Career Guidance')).not.toBeInTheDocument();
  });
});
