import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { DashboardPage } from '../DashboardPage';
import { MentorSessionsAndGuidancePanel } from '../../components/advising/MentorSessionsAndGuidancePanel';
import { academicRecordsApi, StudentRecord } from '../../api/academicRecords';
import { advisingApi } from '../../api/advising';
import { curriculumApi } from '../../api/curriculum';
import { planningApi } from '../../api/planning';
import * as authContext from '../../context/AuthContext';

const mockStudentRec: StudentRecord = {
  id: 'rec-stu-1',
  institution: 'inst-1',
  student: 'u-stu-1',
  student_username: 'student_alex',
  student_first_name: 'Alex',
  student_last_name: 'Rivera',
  student_preferred_name: 'Alex Rivera',
  student_registration_number: 'STU-2026-0002',
  assigned_mentor: {
    assignment_id: 'aa-1',
    mentor_membership_id: 'm-mentor-1',
    mentor_name: 'Dr. Elena Vance',
    mentor_username: 'mentor_elena',
    mentor_email: 'elena.vance@aust.edu',
    mentor_role: 'MENTOR',
  },
  student_email: 'alex@aust.edu',
  programme: 'p-1',
  programme_code: 'CS-BS',
  programme_name: 'B.S. Computer Science',
  pinned_curriculum: 'cv-1',
  curriculum_version_number: 1,
  enrollment_term: 't-1',
  enrollment_term_code: 'FA2024',
  status: 'ACTIVE',
  repeated_course_policy: 'BEST_GRADE',
  cached_cgpa: '8.75',
  cached_total_credits: '60.00',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('Mentor Course Guidance & Advising Session Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows student to apply for an advising session with selected subjects and view guidance', async () => {
    vi.spyOn(authContext, 'useAuth').mockReturnValue({
      user: {
        id: 'u-stu-1',
        username: 'student_alex',
        email: 'alex@aust.edu',
        first_name: 'Alex',
        last_name: 'Rivera',
        preferred_name: 'Alex',
        phone_number: '',
        memberships: [],
        is_staff: false,
        is_superuser: false,
      },
      activeMembership: {
        id: 'm-1',
        institution_id: 'inst-1',
        institution_name: 'Aurelia University',
        institution_code: 'AUST',
        role: 'STUDENT',
        is_active: true,
      },
      activeRole: 'STUDENT',
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      switchMembership: vi.fn(),
      hasRole: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.spyOn(academicRecordsApi, 'getStudentRecords').mockResolvedValue([mockStudentRec]);
    vi.spyOn(academicRecordsApi, 'getStudentRecordAudit').mockResolvedValue(null as never);
    vi.spyOn(academicRecordsApi, 'getStudentRecordTranscript').mockResolvedValue([]);
    vi.spyOn(advisingApi, 'fetchRectifications').mockResolvedValue([]);
    vi.spyOn(planningApi, 'fetchPlans').mockResolvedValue([]);
    vi.spyOn(curriculumApi, 'getCourses').mockResolvedValue([
      {
        id: 'c-301',
        code: 'CS301',
        title: 'Algorithms',
        description: '',
        credits: 4,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    ]);
    vi.spyOn(advisingApi, 'fetchSessions').mockResolvedValue([]);
    vi.spyOn(advisingApi, 'fetchGuidance').mockResolvedValue([
      {
        id: 'guid-1',
        institution: 'inst-1',
        student_record: 'rec-stu-1',
        student_username: 'student_alex',
        student_name: 'Alex Rivera',
        student_registration_number: 'STU-2026-0002',
        programme_code: 'CS-BS',
        mentor: 'u-m1',
        mentor_username: 'mentor_elena',
        mentor_name: 'Dr. Elena Vance',
        title: 'Take CS301 Early',
        recommended_courses: [{ course_code: 'CS301', course_title: 'Algorithms' }],
        guidance_notes: 'Complete Algorithms before senior capstones.',
        is_acknowledged: false,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ]);
    const createSessSpy = vi.spyOn(advisingApi, 'createSession').mockResolvedValue({
      id: 'sess-new-1',
      institution: 'inst-1',
      student_record: 'rec-stu-1',
      student_username: 'student_alex',
      student_name: 'Alex Rivera',
      student_registration_number: 'STU-2026-0002',
      programme_code: 'CS-BS',
      mentor: 'u-m1',
      mentor_username: 'mentor_elena',
      mentor_name: 'Dr. Elena Vance',
      mentor_email: 'elena.vance@aust.edu',
      purpose: 'Discuss Spring 2027 schedule',
      preferred_timing: 'Fri 2:00 PM',
      selected_subjects: [{ course_id: 'c-301', course_code: 'CS301', course_title: 'Algorithms' }],
      status: 'REQUESTED',
      scheduled_time: '',
      room_number: '',
      mentor_note: '',
      mentor_feedback: '',
      subject_decisions: [],
      overall_subjects_decision: '',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    });

    render(
      <BrowserRouter>
        <DashboardPage />
      </BrowserRouter>
    );

    expect(await screen.findByTestId('student-guidance-card')).toBeInTheDocument();
    expect(screen.getByText(/Take CS301 Early/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Schedule Advisor Meeting/i }));

    fireEvent.change(screen.getByLabelText(/Session Purpose/i), {
      target: { value: 'Discuss Spring 2027 schedule' },
    });
    fireEvent.change(screen.getByLabelText(/Preferred Time Window/i), {
      target: { value: 'Fri 2:00 PM' },
    });
    fireEvent.click(screen.getByLabelText(/CS301/i));

    fireEvent.click(screen.getByTestId('submit-session-request-btn'));

    await waitFor(() => {
      expect(createSessSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          student_record: 'rec-stu-1',
          purpose: 'Discuss Spring 2027 schedule',
          preferred_timing: 'Fri 2:00 PM',
          selected_subjects: [
            expect.objectContaining({ course_code: 'CS301' }),
          ],
        })
      );
    });

    expect(await screen.findByTestId('student-session-item-sess-new-1')).toBeInTheDocument();
  });

  it('allows mentor to accept session with time & room, complete with feedback & subject decisions, and give guidance', async () => {
    vi.spyOn(academicRecordsApi, 'getStudentRecords').mockResolvedValue([mockStudentRec]);
    vi.spyOn(academicRecordsApi, 'getTerms').mockResolvedValue([]);
    vi.spyOn(curriculumApi, 'getCourses').mockResolvedValue([
      {
        id: 'c-301',
        code: 'CS301',
        title: 'Algorithms',
        description: '',
        credits: 4,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'c-305',
        code: 'CS305',
        title: 'Operating Systems',
        description: '',
        credits: 4,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    ]);
    vi.spyOn(advisingApi, 'fetchGuidance').mockResolvedValue([]);
    vi.spyOn(advisingApi, 'fetchSessions').mockResolvedValue([
      {
        id: 'sess-req-1',
        institution: 'inst-1',
        student_record: 'rec-stu-1',
        student_username: 'student_alex',
        student_name: 'Alex Rivera',
        student_registration_number: 'STU-2026-0002',
        programme_code: 'CS-BS',
        mentor: 'u-m1',
        mentor_username: 'mentor_elena',
        mentor_name: 'Dr. Elena Vance',
        mentor_email: 'elena.vance@aust.edu',
        purpose: 'Review Spring subjects',
        preferred_timing: 'Wed 2:30 PM',
        selected_subjects: [
          { course_id: 'c-301', course_code: 'CS301', course_title: 'Algorithms' },
          { course_id: 'c-305', course_code: 'CS305', course_title: 'Operating Systems' },
        ],
        status: 'REQUESTED',
        scheduled_time: '',
        room_number: '',
        mentor_note: '',
        mentor_feedback: '',
        subject_decisions: [],
        overall_subjects_decision: '',
        created_at: '2026-12-09T00:00:00Z',
        updated_at: '2026-12-09T00:00:00Z',
      },
    ]);

    const acceptSpy = vi.spyOn(advisingApi, 'acceptSession').mockResolvedValue({
      id: 'sess-req-1',
      institution: 'inst-1',
      student_record: 'rec-stu-1',
      student_username: 'student_alex',
      student_name: 'Alex Rivera',
      student_registration_number: 'STU-2026-0002',
      programme_code: 'CS-BS',
      mentor: 'u-m1',
      mentor_username: 'mentor_elena',
      mentor_name: 'Dr. Elena Vance',
      mentor_email: 'elena.vance@aust.edu',
      purpose: 'Review Spring subjects',
      preferred_timing: 'Wed 2:30 PM',
      selected_subjects: [
        { course_id: 'c-301', course_code: 'CS301', course_title: 'Algorithms' },
        { course_id: 'c-305', course_code: 'CS305', course_title: 'Operating Systems' },
      ],
      status: 'ACCEPTED',
      scheduled_time: '2026-12-10 14:30',
      room_number: 'Room 304B',
      mentor_note: 'On time',
      mentor_feedback: '',
      subject_decisions: [],
      overall_subjects_decision: '',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T01:00:00Z',
    });

    const completeSpy = vi.spyOn(advisingApi, 'completeSession').mockResolvedValue({
      id: 'sess-req-1',
      institution: 'inst-1',
      student_record: 'rec-stu-1',
      student_username: 'student_alex',
      student_name: 'Alex Rivera',
      student_registration_number: 'STU-2026-0002',
      programme_code: 'CS-BS',
      mentor: 'u-m1',
      mentor_username: 'mentor_elena',
      mentor_name: 'Dr. Elena Vance',
      mentor_email: 'elena.vance@aust.edu',
      purpose: 'Review Spring subjects',
      preferred_timing: 'Wed 2:30 PM',
      selected_subjects: [
        { course_id: 'c-301', course_code: 'CS301', course_title: 'Algorithms' },
        { course_id: 'c-305', course_code: 'CS305', course_title: 'Operating Systems' },
      ],
      status: 'COMPLETED',
      scheduled_time: '2026-12-10 14:30',
      room_number: 'Room 304B',
      mentor_note: 'On time',
      mentor_feedback: 'Keep CS301 and defer CS305.',
      subject_decisions: [
        { course_code: 'CS301', decision: 'ACCEPTED' },
        { course_code: 'CS305', decision: 'REJECTED' },
      ],
      overall_subjects_decision: 'PARTIAL',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T02:00:00Z',
    });

    render(<MentorSessionsAndGuidancePanel adviseeRecords={[mockStudentRec]} />);

    // 1. Accept & set time/room
    const acceptBtn = await screen.findByTestId('accept-session-btn-sess-req-1');
    fireEvent.click(acceptBtn);

    fireEvent.change(screen.getByLabelText(/Session Date & Time/i), {
      target: { value: '2026-12-10 14:30' },
    });
    fireEvent.change(screen.getByLabelText(/Room Number/i), {
      target: { value: 'Room 304B' },
    });
    fireEvent.click(screen.getByTestId('confirm-accept-session-btn'));

    await waitFor(() => {
      expect(acceptSpy).toHaveBeenCalledWith('sess-req-1', {
        scheduled_time: '2026-12-10 14:30',
        room_number: 'Room 304B',
        mentor_note: '',
      });
    });

    // 2. Complete & review subjects (Accept CS301, Reject CS305)
    const completeBtn = await screen.findByTestId('complete-session-btn-sess-req-1');
    fireEvent.click(completeBtn);

    fireEvent.change(screen.getByLabelText(/Session Feedback/i), {
      target: { value: 'Keep CS301 and defer CS305.' },
    });
    fireEvent.click(screen.getByTestId('decision-reject-CS305'));
    fireEvent.click(screen.getByTestId('confirm-complete-session-btn'));

    await waitFor(() => {
      expect(completeSpy).toHaveBeenCalledWith('sess-req-1', {
        mentor_feedback: 'Keep CS301 and defer CS305.',
        subject_decisions: [
          expect.objectContaining({ course_code: 'CS301', decision: 'ACCEPTED' }),
          expect.objectContaining({ course_code: 'CS305', decision: 'REJECTED' }),
        ],
      });
    });
  });
});
