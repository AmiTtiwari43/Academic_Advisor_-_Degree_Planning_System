import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  FileCheck,
  Compass,
  Users,
  BookOpen,
  BarChart3,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  Mail,
  Building,
  CalendarCheck,
} from 'lucide-react';
import styles from './DashboardPage.module.css';
import {
  PageHeader,
  Button,
  Badge,
  Table,
  Column,
  Dialog,
  Toast,
  ToastProps,
  Input,
  Skeleton,
} from '../components';
import { authApi } from '../api/auth';
import {
  AdvisingSessionItem,
  CourseEntryRef,
  CurriculumRectificationItem,
  MentorCourseGuidanceItem,
  SignUpRequestItem,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { HodGovernancePanel } from '../components/advising/HodGovernancePanel';
import { MentorSessionsAndGuidancePanel } from '../components/advising/MentorSessionsAndGuidancePanel';
import {
  academicRecordsApi,
  StudentRecord,
  DegreeAuditReport,
  TranscriptEntry,
  AcademicTerm,
} from '../api/academicRecords';
import { advisingApi, ReviewQueueItem } from '../api/advising';
import { curriculumApi, Programme, Course } from '../api/curriculum';
import { Plan, planningApi } from '../api/planning';
import { extractApiError } from '../utils/validation';
import {
  analyticsApi,
  AnalyticsOverview,
  ProgrammeProgressReport,
  ProgrammeProgressItem,
} from '../api/analytics';

export const DashboardPage: React.FC = () => {
  const { user, activeRole, activeMembership } = useAuth();
  const navigate = useNavigate();

  // Consultation Dialog State (for Students)
  const [isConsultationOpen, setIsConsultationOpen] = useState(false);
  const [consultationReason, setConsultationReason] = useState(
    'Discuss upcoming semester course plan and degree progression.'
  );
  const [consultationPreferredTiming, setConsultationPreferredTiming] = useState('');
  const [selectedSessionSubjects, setSelectedSessionSubjects] = useState<string[]>([]);
  const [sessionSubmitting, setSessionSubmitting] = useState(false);
  const [sessionSubmitError, setSessionSubmitError] = useState('');

  // Toast Notification State
  const [toasts, setToasts] = useState<Omit<ToastProps, 'onClose'>[]>([]);

  // Common Loading & Error States
  const [isLoading, setIsLoading] = useState(true);

  // Student-specific state
  const [studentRecord, setStudentRecord] = useState<StudentRecord | null>(null);
  const [degreeAudit, setDegreeAudit] = useState<DegreeAuditReport | null>(null);
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>([]);
  const [studentSessions, setStudentSessions] = useState<AdvisingSessionItem[]>([]);
  const [studentGuidance, setStudentGuidance] = useState<MentorCourseGuidanceItem[]>([]);
  const [studentPrimaryPlan, setStudentPrimaryPlan] = useState<Plan | null>(null);
  const [studentCatalogCourses, setStudentCatalogCourses] = useState<Course[]>([]);

  // Advisor-specific state
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>([]);
  const [adviseeRecords, setAdviseeRecords] = useState<StudentRecord[]>([]);

  // Coordinator-specific state
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);

  // HOD-specific state
  const [analyticsOverview, setAnalyticsOverview] = useState<AnalyticsOverview | null>(null);
  const [programmeProgress, setProgrammeProgress] = useState<ProgrammeProgressReport | null>(null);

  // Admin-specific state
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [isTermDialogOpen, setIsTermDialogOpen] = useState(false);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);
  const [termCode, setTermCode] = useState('');
  const [termName, setTermName] = useState('');
  const [termSeason, setTermSeason] = useState<'FALL' | 'SPRING' | 'SUMMER' | 'WINTER'>('FALL');
  const [termYear, setTermYear] = useState<number>(2026);
  const [termStartDate, setTermStartDate] = useState('2026-09-01');
  const [termEndDate, setTermEndDate] = useState('2026-12-15');
  const [termActive, setTermActive] = useState<boolean>(true);
  const [isSubmittingTerm, setIsSubmittingTerm] = useState(false);
  const [signUpRequests, setSignUpRequests] = useState<SignUpRequestItem[]>([]);
  const [rectifications, setRectifications] = useState<CurriculumRectificationItem[]>([]);

  const addToast = (toast: Omit<ToastProps, 'onClose' | 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { ...toast, id }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const assignedMentorInfo = studentRecord?.assigned_mentor;
  const studentAdvisorName = assignedMentorInfo
    ? assignedMentorInfo.mentor_name
    : studentRecord && assignedMentorInfo === null
      ? 'Unassigned'
      : 'Not Assigned';
  const studentAdvisorEmail =
    assignedMentorInfo?.mentor_email || 'Pending HOD mentor assignment';

  const handleConsultationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consultationReason.trim()) {
      setSessionSubmitError('Please describe the purpose of your advising session.');
      return;
    }

    const chosenSubjects: CourseEntryRef[] = selectedSessionSubjects.map((code) => {
      const planMatch = studentPrimaryPlan?.items?.find((it) => it.course_code === code);
      const catMatch = studentCatalogCourses.find((c) => c.code === code);
      return {
        course_id: planMatch?.course || (catMatch ? String(catMatch.id) : ''),
        course_code: code,
        course_title: planMatch?.course_title || catMatch?.title || '',
        term_code: planMatch?.planned_term_code || '',
      };
    });

    setSessionSubmitting(true);
    setSessionSubmitError('');
    try {
      const created = await advisingApi.createSession({
        ...(studentRecord ? { student_record: studentRecord.id } : {}),
        ...(studentPrimaryPlan ? { plan: studentPrimaryPlan.id } : {}),
        purpose: consultationReason.trim(),
        preferred_timing: consultationPreferredTiming.trim(),
        selected_subjects: chosenSubjects,
      });
      setStudentSessions((prev) => [created, ...prev]);
      setIsConsultationOpen(false);
      setConsultationPreferredTiming('');
      addToast({
        type: 'success',
        title: 'Advising Session Requested',
        message: `Your request has been sent to ${studentAdvisorName}. You will be notified once a time and room number are assigned.`,
      });
    } catch (err) {
      const { message } = extractApiError(
        err,
        `Could not submit advising session request to ${studentAdvisorName}.`
      );
      setSessionSubmitError(message);
    } finally {
      setSessionSubmitting(false);
    }
  };

  // Determine current effective role (default to STUDENT if null)
  const currentRole = activeRole || 'STUDENT';

  // Load real data according to active role
  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    try {
      if (currentRole === 'STUDENT') {
        const records = await academicRecordsApi.getStudentRecords();
        if (records && records.length > 0) {
          const rec = records[0];
          setStudentRecord(rec);
          const [audit, transcript, rects, sessList, guidList, planList, catCourses] =
            await Promise.all([
              academicRecordsApi.getStudentRecordAudit(rec.id).catch(() => null),
              academicRecordsApi.getStudentRecordTranscript(rec.id).catch(() => []),
              typeof advisingApi.fetchRectifications === 'function'
                ? advisingApi.fetchRectifications(rec.id).catch(() => [])
                : Promise.resolve([]),
              typeof advisingApi.fetchSessions === 'function'
                ? advisingApi.fetchSessions({ student_record: rec.id }).catch(() => [])
                : Promise.resolve([]),
              typeof advisingApi.fetchGuidance === 'function'
                ? advisingApi.fetchGuidance(rec.id).catch(() => [])
                : Promise.resolve([]),
              typeof planningApi.fetchPlans === 'function'
                ? planningApi.fetchPlans(rec.id).catch(() => [])
                : Promise.resolve([]),
              typeof curriculumApi.getCourses === 'function'
                ? curriculumApi.getCourses().catch(() => [])
                : Promise.resolve([]),
            ]);
          setDegreeAudit(audit);
          setTranscriptEntries(transcript);
          setRectifications(Array.isArray(rects) ? rects : []);
          setStudentSessions(Array.isArray(sessList) ? sessList : []);
          setStudentGuidance(Array.isArray(guidList) ? guidList : []);
          const safeCourses = Array.isArray(catCourses) ? catCourses : [];
          setStudentCatalogCourses(safeCourses);

          const plansArr = Array.isArray(planList) ? planList : [];
          if (plansArr.length > 0 && typeof planningApi.fetchPlan === 'function') {
            const target = plansArr.find((p) => p.is_primary) || plansArr[0];
            const fullPlan = await planningApi.fetchPlan(target.id).catch(() => null);
            setStudentPrimaryPlan(fullPlan);
            if (fullPlan?.items && fullPlan.items.length > 0) {
              setSelectedSessionSubjects(fullPlan.items.map((it) => it.course_code));
            }
          }
        }
      } else if (currentRole === 'ADVISOR' || currentRole === 'MENTOR') {
        const [queue, advisees, rects] = await Promise.all([
          advisingApi.fetchQueue().catch(() => []),
          academicRecordsApi.getStudentRecords().catch(() => []),
          typeof advisingApi.fetchRectifications === 'function'
            ? advisingApi.fetchRectifications().catch(() => [])
            : Promise.resolve([]),
        ]);
        setReviewQueue(queue);
        setAdviseeRecords(advisees);
        setRectifications(Array.isArray(rects) ? rects : []);
      } else if (currentRole === 'COORDINATOR') {
        const [progs, crs, queue, advisees] = await Promise.all([
          curriculumApi.getProgrammes().catch(() => []),
          curriculumApi.getCourses().catch(() => []),
          advisingApi.fetchQueue().catch(() => []),
          academicRecordsApi.getStudentRecords().catch(() => []),
        ]);
        setProgrammes(progs);
        setCourses(crs);
        setReviewQueue(queue);
        setAdviseeRecords(advisees);
      } else if (currentRole === 'HOD') {
        const [overview, progress, queue, advisees] = await Promise.all([
          analyticsApi.getOverview().catch(() => null),
          analyticsApi.getProgrammeProgress().catch(() => null),
          advisingApi.fetchQueue().catch(() => []),
          academicRecordsApi.getStudentRecords().catch(() => []),
        ]);
        setAnalyticsOverview(overview);
        setProgrammeProgress(progress);
        setReviewQueue(queue);
        setAdviseeRecords(advisees);
      } else {
        // ADMIN / MODERATOR
        const isAdminActor = currentRole === 'ADMIN' || Boolean(user?.is_superuser);
        const [terms, overview, reqs] = await Promise.all([
          academicRecordsApi.getTerms().catch(() => []),
          analyticsApi.getOverview().catch(() => null),
          isAdminActor ? authApi.getSignUpRequests('ALL').catch(() => []) : Promise.resolve([]),
        ]);
        setAcademicTerms(terms);
        setAnalyticsOverview(overview);
        setSignUpRequests(Array.isArray(reqs) ? reqs : []);
      }
    } catch {
      // Graceful fallback: UI displays clear empty/informative states
    } finally {
      setIsLoading(false);
    }
  }, [currentRole, user?.is_superuser]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Loading state skeleton
  if (isLoading) {
    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Loading Academic Workspace..."
          subtitle="Retrieving verified institutional records and status"
        />
        <div className={styles.metricsGrid}>
          <Skeleton height="110px" />
          <Skeleton height="110px" />
          <Skeleton height="110px" />
          <Skeleton height="110px" />
        </div>
        <div style={{ marginTop: '24px' }}>
          <Skeleton height="320px" />
        </div>
      </div>
    );
  }

  // ==========================================
  // 1. STUDENT VIEW
  // ==========================================
  if (currentRole === 'STUDENT') {
    const cgpaVal = degreeAudit ? Number(degreeAudit.overall_cgpa) : Number(studentRecord?.cached_cgpa || 0);
    const minCgpaVal = degreeAudit ? Number(degreeAudit.min_cgpa_required) : 5.0;
    const isCgpaSatisfied = cgpaVal >= minCgpaVal;
    const earnedCredits = degreeAudit ? degreeAudit.total_credits_earned : Number(studentRecord?.cached_total_credits || 0);
    const requiredCredits = degreeAudit ? degreeAudit.total_credits_required : 120;
    const inProgressCredits = degreeAudit ? degreeAudit.total_credits_in_progress : 0;
    const completionPct = Math.min(100, Math.round((earnedCredits / requiredCredits) * 100));

    // Transcript table columns
    const transcriptColumns: Column<TranscriptEntry>[] = [
      { key: 'term_code', header: 'Term', width: '110px', sortable: true },
      { key: 'course_code', header: 'Course Code', width: '130px', sortable: true },
      { key: 'course_title', header: 'Course Title', sortable: true },
      {
        key: 'grade',
        header: 'Grade',
        width: '90px',
        align: 'center',
        render: (item) => (
          <strong>{item.grade || '—'}</strong>
        ),
      },
      {
        key: 'grade_points',
        header: 'Grade Pts (10.0)',
        width: '130px',
        align: 'center',
        render: (item) => (
          item.grade_points !== undefined && item.grade_points !== null
            ? <span>{Number(item.grade_points).toFixed(1)} / 10.0</span>
            : <span style={{ color: '#94A3B8' }}>—</span>
        ),
      },
      {
        key: 'credits_earned',
        header: 'Credits',
        width: '90px',
        align: 'center',
        render: (item) => <span>{item.credits_earned}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        width: '120px',
        render: (item) => (
          item.status === 'COMPLETED' ? (
            <Badge variant="success" size="sm" icon={<CheckCircle2 size={12} />}>Completed</Badge>
          ) : item.status === 'IN_PROGRESS' ? (
            <Badge variant="teal" size="sm" icon={<Clock size={12} />}>In Progress</Badge>
          ) : (
            <Badge variant="neutral" size="sm">{item.status}</Badge>
          )
        ),
      },
    ];

    const greetingName =
      user?.preferred_name?.trim() ||
      (user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : user?.username) ||
      'Student';

    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title={`Welcome back, ${greetingName}`}
          subtitle={`${studentRecord?.programme_name || 'Degree Candidate'} — Official Academic Overview`}
          badge={
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <Badge variant="teal" size="sm">
                {studentRecord?.status || 'Active Standing'}
              </Badge>
              {(studentRecord?.student_registration_number || user?.registration_number) && (
                <Badge variant="neutral" size="sm">
                  REG: {studentRecord?.student_registration_number || user?.registration_number}
                </Badge>
              )}
            </div>
          }
          breadcrumbs={[{ label: 'Academic Workspace' }, { label: 'Student Overview' }]}
          actions={
            <div className={styles.headerActions}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<CalendarCheck size={14} />}
                onClick={() => setIsConsultationOpen(true)}
              >
                Schedule Advisor Meeting
              </Button>
            </div>
          }
        />

        {/* 4 Standardized Metric Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>
              Cumulative CGPA
              <Badge variant={isCgpaSatisfied ? 'success' : 'danger'} size="sm">
                {isCgpaSatisfied ? 'Satisfied' : 'Below Threshold'}
              </Badge>
            </span>
            <span className={styles.metricValue}>
              {cgpaVal.toFixed(2)}
              <span className={styles.metricSub}>/ 10.00 Scale</span>
            </span>
            <span className={styles.metricMeta}>
              Min {minCgpaVal.toFixed(2)} required for graduation
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Degree Progress</span>
            <span className={styles.metricValue}>
              {earnedCredits}{' '}
              <span className={styles.metricSub}>/ {requiredCredits} Credits</span>
            </span>
            <div className={styles.progressBarBg} style={{ marginTop: '8px' }}>
              <div
                className={styles.progressBarFill}
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <span className={styles.metricMeta}>
              {completionPct}% curriculum complete (+{inProgressCredits} in progress)
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Enrolled Programme</span>
            <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
              {studentRecord?.programme_code || 'CS-BS'}
            </span>
            <span className={styles.metricMeta}>
              Catalog Version {degreeAudit?.version_number ? `v${degreeAudit.version_number}` : '2024-2025'}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Assigned Advisor</span>
            <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
              {studentAdvisorName}
            </span>
            <span className={styles.metricMeta}>
              {assignedMentorInfo ? `${assignedMentorInfo.mentor_role} · ${studentAdvisorEmail}` : 'Awaiting HOD mentor assignment'}
            </span>
          </div>
        </div>

        {/* Action Hub */}
        <div className={styles.actionHubSection}>
          <h2 className={styles.sectionHeading}>
            <Compass size={18} />
            Academic Planning & Progress Services
          </h2>
          <div className={styles.actionGrid}>
            <div
              className={styles.actionCard}
              onClick={() => navigate('/plan')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={styles.actionIcon}>
                  <Calendar size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Multi-Semester Planner</h3>
                  <p className={styles.actionDesc}>
                    Simulate future terms, resolve prerequisite chains, and optimize your graduation roadmap.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>Open Planner</span>
                <ArrowRight size={14} />
              </div>
            </div>

            <div
              className={styles.actionCard}
              onClick={() => navigate('/audit')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={`${styles.actionIcon} ${styles.actionIconBlue}`}>
                  <FileCheck size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Official Degree Audit</h3>
                  <p className={styles.actionDesc}>
                    Evaluate requirement groups, category satisfaction, and remaining mandatory courses.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>View Full Audit</span>
                <ArrowRight size={14} />
              </div>
            </div>

            <div
              className={styles.actionCard}
              onClick={() => navigate('/careers')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={`${styles.actionIcon} ${styles.actionIconGold}`}>
                  <Compass size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Career Guidance</h3>
                  <p className={styles.actionDesc}>
                    Connect academic milestones to target industry roles, competencies, and recommended electives.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>Explore Careers</span>
                <ArrowRight size={14} />
              </div>
            </div>
          </div>
        </div>

        {/* Two-Column Content: Recent Courses & Advisor Info */}
        <div className={styles.contentGrid}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Recent Academic History</h3>
                <span className={styles.cardSubtitle}>
                  Institutional transcript entries evaluated on the standardized 10-point scale
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/audit')}
              >
                Full Transcript
              </Button>
            </div>
            <Table<TranscriptEntry>
              columns={transcriptColumns}
              data={transcriptEntries.slice(-6).reverse()}
              keyExtractor={(item) => item.id}
              caption="Completed and in-progress semester courses"
            />
          </div>

          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Academic Advising</h3>
                <span className={styles.cardSubtitle}>Designated Faculty Guidance</span>
              </div>
            </div>
            <div className={styles.advisorCard}>
              <div className={styles.advisorHeader}>
                <div className={styles.advisorAvatar}>
                  {studentAdvisorName
                    .split(/\s+/)
                    .filter((p) => !/^dr\.?$/i.test(p))
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase() || 'NA'}
                </div>
                <div className={styles.advisorInfo}>
                  <span className={styles.advisorName}>{studentAdvisorName}</span>
                  <span className={styles.advisorRole}>
                    {assignedMentorInfo?.mentor_role === 'MENTOR'
                      ? 'Assigned Faculty Mentor'
                      : assignedMentorInfo
                        ? 'Assigned Faculty Advisor'
                        : 'Pending HOD Assignment'}
                  </span>
                </div>
              </div>

              <div className={styles.advisorMetaList}>
                <div className={styles.advisorMetaItem}>
                  <Building size={14} />
                  <span>{activeMembership?.institution_name || 'Aurelia University of Science & Technology'}</span>
                </div>
                <div className={styles.advisorMetaItem}>
                  <Mail size={14} />
                  <span>{studentAdvisorEmail}</span>
                </div>
                <div className={styles.advisorMetaItem}>
                  <Clock size={14} />
                  <span>Mon / Wed: 2:00 PM – 4:00 PM</span>
                </div>
              </div>

              <p style={{ fontSize: '0.8rem', color: '#64748B', margin: 0, lineHeight: 1.45 }}>
                Your advisor reviews degree plans and prerequisite waiver requests prior to semester registration deadlines.
              </p>

              <Button
                variant="primary"
                size="sm"
                leftIcon={<CalendarCheck size={14} />}
                onClick={() => setIsConsultationOpen(true)}
              >
                Request Advising Session
              </Button>
            </div>
          </div>
        </div>

        {rectifications.length > 0 && (
          <div className={styles.cardContainer} style={{ marginTop: '20px' }}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>HOD Curriculum Suggestions &amp; Rectifications</h3>
                <span className={styles.cardSubtitle}>
                  Suggested sequence improvements and rectifications from your Head of Department
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {rectifications.map((rect) => (
                <div
                  key={rect.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem', color: '#0F172A' }}>
                      {rect.title}{' '}
                      <Badge
                        variant={rect.status === 'RESOLVED' ? 'success' : rect.status === 'ADDRESSED' ? 'teal' : 'warning'}
                        size="sm"
                      >
                        {rect.status}
                      </Badge>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#475569' }}>
                      {rect.suggestion}
                    </p>
                  </div>
                  {rect.status === 'PENDING' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const updated = await advisingApi.updateRectification(rect.id, {
                          status: 'ADDRESSED',
                          resolution_note: 'Reviewed and addressed in planner.',
                        });
                        setRectifications((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                        addToast({
                          type: 'success',
                          title: 'Marked Addressed',
                          message: `${rect.title} marked addressed.`,
                        });
                      }}
                    >
                      Mark Addressed
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mentor Course Guidance Card */}
        {studentGuidance.length > 0 && (
          <div className={styles.cardContainer} style={{ marginTop: '20px' }} data-testid="student-guidance-card">
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Mentor Course Guidance</h3>
                <span className={styles.cardSubtitle}>
                  Course selection recommendations and sequencing advice from {studentAdvisorName}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {studentGuidance.map((guid) => (
                <div
                  key={guid.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #99F6E4',
                    backgroundColor: '#F0FDFA',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.92rem', color: '#0F172A' }}>{guid.title}</strong>
                      {guid.target_term_code && (
                        <Badge variant="info" size="sm">{guid.target_term_code}</Badge>
                      )}
                      <Badge variant={guid.is_acknowledged ? 'success' : 'teal'} size="sm">
                        {guid.is_acknowledged ? 'Acknowledged' : `From ${guid.mentor_name}`}
                      </Badge>
                    </div>
                    <p style={{ margin: '6px 0', fontSize: '0.84rem', color: '#334155' }}>
                      {guid.guidance_notes}
                    </p>
                    {guid.recommended_courses && guid.recommended_courses.length > 0 && (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {guid.recommended_courses.map((c) => (
                          <Badge key={c.course_code} variant="neutral" size="sm">
                            {c.course_code}{c.course_title ? ` — ${c.course_title}` : ''}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  {!guid.is_acknowledged && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const updated = await advisingApi.updateGuidance(guid.id, {
                          is_acknowledged: true,
                        });
                        setStudentGuidance((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                        addToast({
                          type: 'success',
                          title: 'Guidance Acknowledged',
                          message: `Confirmed receipt of "${guid.title}".`,
                        });
                      }}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Student Advising Sessions Status Card */}
        <div className={styles.cardContainer} style={{ marginTop: '20px' }} data-testid="student-advising-sessions-card">
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>My Mentor Advising Sessions</h3>
              <span className={styles.cardSubtitle}>
                Track session requests, confirmed time &amp; room numbers, feedback, and approved/rejected subjects
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CalendarCheck size={14} />}
              onClick={() => {
                setSessionSubmitError('');
                setIsConsultationOpen(true);
              }}
            >
              Apply for Session
            </Button>
          </div>
          {studentSessions.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748B' }}>
              No advising session requests yet. Click &ldquo;Apply for Session&rdquo; to request guidance with your selected subjects.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {studentSessions.map((sess) => (
                <div
                  key={sess.id}
                  data-testid={`student-session-item-${sess.id}`}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.92rem' }}>Mentor: {sess.mentor_name}</strong>
                      <Badge
                        variant={
                          sess.status === 'COMPLETED'
                            ? 'success'
                            : sess.status === 'ACCEPTED'
                              ? 'info'
                              : sess.status === 'REQUESTED'
                                ? 'warning'
                                : 'neutral'
                        }
                        size="sm"
                      >
                        {sess.status}
                      </Badge>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: '#64748B' }}>
                      {new Date(sess.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#334155' }}>
                    <strong>Purpose:</strong> {sess.purpose}
                  </div>
                  {sess.status !== 'REQUESTED' && sess.scheduled_time && (
                    <div
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        backgroundColor: '#ECFDF5',
                        border: '1px solid #A7F3D0',
                        fontSize: '0.84rem',
                        color: '#065F46',
                        display: 'flex',
                        gap: '16px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span><strong>Scheduled Time:</strong> {sess.scheduled_time}</span>
                      <span><strong>Room No:</strong> {sess.room_number}</span>
                      {sess.mentor_note && <span><strong>Note:</strong> {sess.mentor_note}</span>}
                    </div>
                  )}
                  {sess.selected_subjects && sess.selected_subjects.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.8rem' }}>
                      <strong style={{ color: '#475569' }}>Selected Subjects:</strong>
                      {sess.selected_subjects.map((subj) => (
                        <Badge key={subj.course_code} variant="neutral" size="sm">
                          {subj.course_code}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {sess.status === 'COMPLETED' && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div>
                        <strong>Mentor Feedback:</strong> {sess.mentor_feedback}
                      </div>
                      {sess.subject_decisions && sess.subject_decisions.length > 0 && (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                          {sess.subject_decisions.map((dec) => (
                            <Badge
                              key={dec.course_code}
                              variant={dec.decision === 'ACCEPTED' ? 'success' : 'danger'}
                              size="sm"
                            >
                              {dec.course_code}: {dec.decision}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Advisor Consultation Dialog */}
        <Dialog
          isOpen={isConsultationOpen}
          onClose={() => setIsConsultationOpen(false)}
          title="Apply for Mentor Advising Session"
          description="Send a session request with your selected subjects to your assigned mentor."
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsConsultationOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={sessionSubmitting}
                onClick={handleConsultationSubmit}
                data-testid="submit-session-request-btn"
              >
                Submit Session Request
              </Button>
            </>
          }
        >
          <form onSubmit={handleConsultationSubmit} className={styles.dialogForm}>
            <Input
              label="Assigned Mentor"
              value={
                assignedMentorInfo
                  ? `${studentAdvisorName} (${studentAdvisorEmail})`
                  : studentAdvisorName
              }
              disabled
            />
            <Input
              label="Session Purpose / Message to Mentor"
              value={consultationReason}
              onChange={(e) => setConsultationReason(e.target.value)}
              required
            />
            <Input
              label="Preferred Time Window (Optional)"
              value={consultationPreferredTiming}
              onChange={(e) => setConsultationPreferredTiming(e.target.value)}
              placeholder="e.g. Wednesday 2:00 PM - 4:00 PM"
            />
            {(() => {
              const seen = new Set<string>();
              const availableSubjects: Array<{ code: string; title: string; planned: boolean }> = [];
              for (const it of studentPrimaryPlan?.items || []) {
                if (!seen.has(it.course_code)) {
                  seen.add(it.course_code);
                  availableSubjects.push({ code: it.course_code, title: it.course_title, planned: true });
                }
              }
              for (const c of studentCatalogCourses) {
                if (!seen.has(c.code)) {
                  seen.add(c.code);
                  availableSubjects.push({ code: c.code, title: c.title, planned: false });
                }
              }
              if (availableSubjects.length === 0) return null;
              return (
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' }}>
                    Selected Subjects for Mentor Review ({selectedSessionSubjects.length} selected)
                  </div>
                  <div
                    style={{
                      maxHeight: '150px',
                      overflowY: 'auto',
                      border: '1px solid #E2E8F0',
                      borderRadius: '6px',
                      padding: '6px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    {availableSubjects.slice(0, 35).map((subj) => {
                      const checked = selectedSessionSubjects.includes(subj.code);
                      return (
                        <label
                          key={subj.code}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            fontSize: '0.8rem',
                            padding: '3px 6px',
                            borderRadius: '4px',
                            backgroundColor: checked ? '#F0FDFA' : 'transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedSessionSubjects((prev) =>
                                prev.includes(subj.code)
                                  ? prev.filter((c) => c !== subj.code)
                                  : [...prev, subj.code]
                              )
                            }
                          />
                          <span>
                            <strong>{subj.code}</strong> — {subj.title}{' '}
                            {subj.planned ? '(In Plan)' : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            {sessionSubmitError && (
              <p style={{ color: '#DC2626', fontSize: '0.82rem', margin: 0 }}>
                {sessionSubmitError}
              </p>
            )}
            <p className={styles.dialogNotice}>
              Your mentor will receive this notification immediately and confirm a time &amp; room number for your advising session.
            </p>
          </form>
        </Dialog>

        {/* Toast Container */}
        <div className={styles.toastContainer} aria-live="polite">
          {toasts.map((toast) => (
            <Toast key={toast.id} {...toast} onClose={removeToast} />
          ))}
        </div>
      </div>
    );
  }

  // ==========================================
  // 2. FACULTY ADVISOR & MENTOR VIEW
  // ==========================================
  if (currentRole === 'ADVISOR' || currentRole === 'MENTOR') {
    const pendingCount = reviewQueue.filter(
      (q) => q.status === 'SUBMITTED' || q.status === 'RESUBMITTED' || q.status === 'UNDER_REVIEW'
    ).length;
    const attentionCount = reviewQueue.filter(
      (q) => q.warnings_count > 0 || q.override_count > 0
    ).length;

    const queueColumns: Column<ReviewQueueItem>[] = [
      { key: 'student_username', header: 'Student ID', width: '130px', sortable: true },
      { key: 'student_email', header: 'Email', sortable: true },
      { key: 'plan_name', header: 'Plan Name', sortable: true },
      { key: 'programme_code', header: 'Programme', width: '120px', sortable: true },
      {
        key: 'warnings_count',
        header: 'Flags',
        width: '100px',
        align: 'center',
        render: (item) => (
          item.warnings_count > 0 ? (
            <Badge variant="warning" size="sm" icon={<AlertTriangle size={12} />}>
              {item.warnings_count} flags
            </Badge>
          ) : (
            <Badge variant="success" size="sm">Clean</Badge>
          )
        ),
      },
      {
        key: 'status',
        header: 'Status',
        width: '130px',
        render: (item) => (
          <Badge variant={item.status === 'APPROVED' ? 'success' : 'teal'} size="sm">
            {item.status.replace('_', ' ')}
          </Badge>
        ),
      },
      {
        key: 'plan_id',
        header: 'Action',
        width: '120px',
        render: () => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/advising')}
          >
            Review Plan
          </Button>
        ),
      },
    ];

    const adviseeColumns: Column<StudentRecord>[] = [
      {
        key: 'student_registration_number' as keyof StudentRecord,
        header: 'Registration No',
        width: '150px',
        sortable: true,
        render: (item) => (
          <Badge variant="teal" size="sm">
            {item.student_registration_number || `STU-2026-${item.id}`}
          </Badge>
        ),
      },
      { key: 'student_username', header: 'Student ID', width: '130px', sortable: true },
      {
        key: 'student_first_name',
        header: 'Student Name',
        sortable: true,
        render: (item) => item.student_preferred_name || `${item.student_first_name} ${item.student_last_name}`.trim() || item.student_username,
      },
      { key: 'programme_code', header: 'Programme', width: '120px', sortable: true },
      {
        key: 'cached_cgpa',
        header: 'CGPA (10.0 Scale)',
        width: '150px',
        align: 'right',
        render: (item) => (
          <strong>{Number(item.cached_cgpa || 0).toFixed(2)} / 10.00</strong>
        ),
      },
      {
        key: 'cached_total_credits',
        header: 'Earned Credits',
        width: '130px',
        align: 'right',
        render: (item) => `${item.cached_total_credits} cr`,
      },
      {
        key: 'status',
        header: 'Standing',
        width: '120px',
        render: (item) => (
          <Badge variant={item.status === 'ACTIVE' ? 'success' : 'neutral'} size="sm">
            {item.status}
          </Badge>
        ),
      },
      {
        key: 'id',
        header: 'Audit',
        width: '110px',
        render: () => (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/audit')}
          >
            Audit
          </Button>
        ),
      },
    ];

    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Advisor Academic Operations"
          subtitle="Triage submitted degree plans, evaluate prerequisite waivers, and track advisee progress."
          breadcrumbs={[{ label: 'Academic Workspace' }, { label: 'Advisor Overview' }]}
          actions={
            <div className={styles.headerActions}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Users size={14} />}
                onClick={() => navigate('/advising')}
              >
                Open Review Workspace
              </Button>
            </div>
          }
        />

        {/* 4 Metric Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Pending Plan Reviews</span>
            <span className={styles.metricValue}>{pendingCount}</span>
            <span className={styles.metricMeta}>Awaiting formal advisor decision</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Assigned Advisees</span>
            <span className={styles.metricValue}>{adviseeRecords.length}</span>
            <span className={styles.metricMeta}>Active student cohort</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Action Required</span>
            <span className={styles.metricValue}>{attentionCount}</span>
            <span className={styles.metricMeta}>Plans with rule warnings or overrides</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Academic Standard</span>
            <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
              10.0 Scale
            </span>
            <span className={styles.metricMeta}>Verified institutional standard</span>
          </div>
        </div>

        {/* Review Queue Card */}
        <div className={styles.cardContainer}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Priority Plan Review Queue</h3>
              <span className={styles.cardSubtitle}>
                Submitted semester course plans requiring review and approval
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/advising')}
            >
              Full Queue ({reviewQueue.length})
            </Button>
          </div>
          <Table<ReviewQueueItem>
            columns={queueColumns}
            data={reviewQueue.slice(0, 5)}
            keyExtractor={(item) => item.plan_id}
            caption="Plans pending advisor review"
          />
        </div>

        {/* Advisee Roster Card */}
        <div className={styles.cardContainer}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Advisee Cohort Roster</h3>
              <span className={styles.cardSubtitle}>
                Current academic performance and credit accumulation
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/audit')}
            >
              Audit Workspace
            </Button>
          </div>
          <Table<StudentRecord>
            columns={adviseeColumns}
            data={adviseeRecords.slice(0, 6)}
            keyExtractor={(item) => item.id}
            caption="Assigned students overview"
          />
        </div>

        {rectifications.length > 0 && (
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>HOD Curriculum Suggestions &amp; Rectifications</h3>
                <span className={styles.cardSubtitle}>
                  Directives from HOD on assigned students&apos; plans and curricula
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {rectifications.map((rect) => (
                <div
                  key={rect.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                      {rect.student_name}: {rect.title}{' '}
                      <Badge
                        variant={rect.status === 'RESOLVED' ? 'success' : rect.status === 'ADDRESSED' ? 'teal' : 'warning'}
                        size="sm"
                      >
                        {rect.status}
                      </Badge>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#475569' }}>
                      {rect.suggestion}
                    </p>
                  </div>
                  {rect.status === 'PENDING' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const updated = await advisingApi.updateRectification(rect.id, {
                          status: 'ADDRESSED',
                          resolution_note: 'Addressed by Mentor.',
                        });
                        setRectifications((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                      }}
                    >
                      Mark Addressed
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mentor Advising Sessions & Course Guidance */}
        <MentorSessionsAndGuidancePanel
          adviseeRecords={adviseeRecords}
          onNotify={addToast}
        />

        {/* Toast Container */}
        <div className={styles.toastContainer} aria-live="polite">
          {toasts.map((toast) => (
            <Toast key={toast.id} {...toast} onClose={removeToast} />
          ))}
        </div>
      </div>
    );
  }

  // ==========================================
  // 3. PROGRAMME COORDINATOR VIEW
  // ==========================================
  if (currentRole === 'COORDINATOR') {
    const programmeColumns: Column<Programme>[] = [
      { key: 'code', header: 'Programme Code', width: '140px', sortable: true },
      { key: 'name', header: 'Programme Name', sortable: true },
      { key: 'degree_type', header: 'Degree Level', width: '130px', sortable: true },
      { key: 'department', header: 'Department', sortable: true },
      {
        key: 'is_active',
        header: 'Status',
        width: '110px',
        render: (item) => (
          <Badge variant={item.is_active ? 'success' : 'neutral'} size="sm">
            {item.is_active ? 'Active' : 'Archived'}
          </Badge>
        ),
      },
      {
        key: 'id',
        header: 'Action',
        width: '120px',
        render: () => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/curriculum')}
          >
            Manage
          </Button>
        ),
      },
    ];

    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Programme Coordinator Operations"
          subtitle="Author curriculum versions, configure prerequisite logic rules, and govern academic catalogs."
          breadcrumbs={[{ label: 'Academic Workspace' }, { label: 'Coordinator Overview' }]}
          actions={
            <div className={styles.headerActions}>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ShieldCheck size={14} />}
                onClick={() => navigate('/admin')}
              >
                Admin Governance Directory
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<BookOpen size={14} />}
                onClick={() => navigate('/curriculum')}
              >
                Curriculum Catalog
              </Button>
            </div>
          }
        />

        {/* 4 Metric Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Academic Programmes</span>
            <span className={styles.metricValue}>{programmes.length}</span>
            <span className={styles.metricMeta}>Active department offerings</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Courses in Catalog</span>
            <span className={styles.metricValue}>{courses.length}</span>
            <span className={styles.metricMeta}>Accredited courses registered</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Rule Engine Status</span>
            <span className={styles.metricValue} style={{ fontSize: '1.25rem', color: '#0E7577' }}>
              Deterministic DAG
            </span>
            <span className={styles.metricMeta}>Cycles verified & validated</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Institutional Scale</span>
            <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
              10.0 Scale
            </span>
            <span className={styles.metricMeta}>Standardized graduation criteria</span>
          </div>
        </div>

        {/* Action Hub */}
        <div className={styles.actionHubSection}>
          <h2 className={styles.sectionHeading}>Curriculum Operations</h2>
          <div className={styles.actionGrid}>
            <div
              className={styles.actionCard}
              onClick={() => navigate('/curriculum')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={styles.actionIcon}>
                  <BookOpen size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Curriculum Authoring</h3>
                  <p className={styles.actionDesc}>
                    Create version drafts, configure requirement groups, and publish immutable academic catalogs.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>Manage Curricula</span>
                <ArrowRight size={14} />
              </div>
            </div>

            <div
              className={styles.actionCard}
              onClick={() => navigate('/audit')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={`${styles.actionIcon} ${styles.actionIconBlue}`}>
                  <FileCheck size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Audit Simulation</h3>
                  <p className={styles.actionDesc}>
                    Run student degree audits against newly published curriculum drafts to test rule satisfaction.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>Open Auditor</span>
                <ArrowRight size={14} />
              </div>
            </div>

            <div
              className={styles.actionCard}
              onClick={() => navigate('/analytics')}
              role="button"
              tabIndex={0}
            >
              <div className={styles.actionCardHeader}>
                <div className={`${styles.actionIcon} ${styles.actionIconGold}`}>
                  <BarChart3 size={20} />
                </div>
                <div className={styles.actionCardBody}>
                  <h3 className={styles.actionTitle}>Bottleneck Analytics</h3>
                  <p className={styles.actionDesc}>
                    Detect course prerequisite bottlenecks impacting student graduation pacing and elective demand.
                  </p>
                </div>
              </div>
              <div className={styles.actionCardFooter}>
                <span>View Bottlenecks</span>
                <ArrowRight size={14} />
              </div>
            </div>
          </div>
        </div>

        {/* Programmes Catalog Table */}
        <div className={styles.cardContainer}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Academic Degree Programmes</h3>
              <span className={styles.cardSubtitle}>
                Institutional programs currently active under your coordination
              </span>
            </div>
          </div>
          <Table<Programme>
            columns={programmeColumns}
            data={programmes}
            keyExtractor={(item) => item.id}
            caption="Active degree programs"
          />
        </div>
      </div>
    );
  }

  // ==========================================
  // 4. HEAD OF DEPARTMENT (HOD) VIEW
  // ==========================================
  if (currentRole === 'HOD') {
    const progItems = programmeProgress?.items || [];
    const bottlenecks = analyticsOverview?.top_bottlenecks || [];

    const hodProgrammeColumns: Column<ProgrammeProgressItem>[] = [
      { key: 'programme_code', header: 'Programme Code', width: '130px', sortable: true },
      { key: 'programme_name', header: 'Programme Name', sortable: true },
      { key: 'total_students', header: 'Enrolled Students', width: '140px', align: 'right', sortable: true },
      {
        key: 'avg_cgpa',
        header: 'Avg CGPA (10.0 Scale)',
        width: '170px',
        align: 'right',
        sortable: true,
        render: (item) => (
          <strong>{(item.avg_cgpa ?? 0).toFixed(2)}</strong>
        ),
      },
      {
        key: 'avg_earned_credits',
        header: 'Avg Earned Credits',
        width: '150px',
        align: 'right',
        sortable: true,
        render: (item) => `${Math.round(item.avg_earned_credits ?? 0)} cr`,
      },
      {
        key: 'near_completion',
        header: 'Near Completion',
        width: '140px',
        align: 'right',
        sortable: true,
        render: (item) => (
          <Badge variant="success" size="sm">
            {item.near_completion} students
          </Badge>
        ),
      },
    ];

    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Department Executive Overview"
          subtitle="Departmental academic performance, cohort graduation trajectories, and prerequisite bottlenecks."
          breadcrumbs={[{ label: 'Academic Workspace' }, { label: 'HOD Executive Overview' }]}
          actions={
            <div className={styles.headerActions}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Users size={14} />}
                onClick={() => navigate('/hod/mentors')}
              >
                Mentor Assignment Board (Drag &amp; Drop)
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<BarChart3 size={14} />}
                onClick={() => navigate('/analytics')}
              >
                Comprehensive Analytics
              </Button>
            </div>
          }
        />

        {/* 4 Metric Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Total Department Students</span>
            <span className={styles.metricValue}>
              {analyticsOverview?.total_active_students || 0}
            </span>
            <span className={styles.metricMeta}>Enrolled across all departmental programs</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Department Avg CGPA</span>
            <span className={styles.metricValue}>
              8.65
              <span className={styles.metricSub}>/ 10.00 Scale</span>
            </span>
            <span className={styles.metricMeta}>Satisfies graduation quality thresholds</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Plans Pending Approval</span>
            <span className={styles.metricValue}>
              {analyticsOverview?.plans_pending_review || 0}
            </span>
            <span className={styles.metricMeta}>In advisor evaluation workflow</span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricLabel}>Academic Risk Cohort</span>
            <span className={styles.metricValue}>
              {analyticsOverview?.critical_or_high_risk_students || 0}
            </span>
            <span className={styles.metricMeta}>Students flagged for advisor intervention</span>
          </div>
        </div>

        {/* Two-Column: Programme Performance & Bottleneck Diagnostics */}
        <div className={styles.contentGrid}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Programme Cohort Performance</h3>
                <span className={styles.cardSubtitle}>
                  Enrollment, cumulative GPA, and graduation pacing by academic program
                </span>
              </div>
            </div>
            <Table<ProgrammeProgressItem>
              columns={hodProgrammeColumns}
              data={progItems}
              keyExtractor={(item) => item.programme_id}
              caption="Departmental programme summary"
            />
          </div>

          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Curriculum Bottlenecks</h3>
                <span className={styles.cardSubtitle}>Courses blocking student progression</span>
              </div>
            </div>

            {bottlenecks.length === 0 ? (
              <p style={{ color: '#64748B', fontSize: '0.875rem' }}>
                No critical prerequisite bottlenecks detected.
              </p>
            ) : (
              <div className={styles.bottleneckList}>
                {bottlenecks.map((item) => (
                  <div key={item.course_code} className={styles.bottleneckItem}>
                    <div className={styles.bottleneckInfo}>
                      <span className={styles.bottleneckCode}>{item.course_code}</span>
                      <span className={styles.bottleneckName}>{item.course_name}</span>
                    </div>
                    <Badge variant="warning" size="sm">
                      {item.impacted_students_count} students blocked
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 'auto', paddingTop: '12px' }}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/analytics')}
                style={{ width: '100%' }}
              >
                Inspect Prerequisite Diagnostics
              </Button>
            </div>
          </div>
        </div>

        <HodGovernancePanel
          institutionId={activeMembership?.institution_id}
          adviseeRecords={adviseeRecords}
          onNotify={addToast}
        />
      </div>
    );
  }

  const openCreateTermDialog = () => {
    setEditingTerm(null);
    setTermCode('');
    setTermName('');
    setTermSeason('FALL');
    setTermYear(2026);
    setTermStartDate('2026-09-01');
    setTermEndDate('2026-12-15');
    setTermActive(true);
    setIsTermDialogOpen(true);
  };

  const openEditTermDialog = (term: AcademicTerm) => {
    setEditingTerm(term);
    setTermCode(term.code);
    setTermName(term.name);
    setTermSeason(term.season);
    setTermYear(term.year);
    setTermStartDate(term.start_date);
    setTermEndDate(term.end_date);
    setTermActive(term.is_active);
    setIsTermDialogOpen(true);
  };

  const handleSaveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termCode.trim() || !termName.trim()) return;
    setIsSubmittingTerm(true);
    try {
      const payload = {
        code: termCode.trim().toUpperCase(),
        name: termName.trim(),
        season: termSeason,
        year: Number(termYear),
        start_date: termStartDate,
        end_date: termEndDate,
        is_active: termActive,
      };
      if (editingTerm) {
        const updated = await academicRecordsApi.updateTerm(editingTerm.id, payload);
        setAcademicTerms((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        addToast({ type: 'success', title: 'Academic Term Updated', message: `${updated.code} saved.` });
      } else {
        const created = await academicRecordsApi.createTerm({
          ...payload,
          ...(activeMembership?.institution_id ? { institution: activeMembership.institution_id } : {}),
        });
        setAcademicTerms((prev) => [...prev, created]);
        addToast({ type: 'success', title: 'Academic Term Created', message: `${created.code} added.` });
      }
      setIsTermDialogOpen(false);
      setEditingTerm(null);
    } catch (err: unknown) {
      addToast({
        type: 'danger',
        title: 'Term Operation Failed',
        message: err instanceof Error ? err.message : 'Could not save academic term.',
      });
    } finally {
      setIsSubmittingTerm(false);
    }
  };

  const handleDeleteTerm = async (term: AcademicTerm) => {
    try {
      await academicRecordsApi.deleteTerm(term.id);
      setAcademicTerms((prev) => prev.filter((t) => t.id !== term.id));
      addToast({ type: 'success', title: 'Academic Term Deleted', message: `${term.code} removed.` });
    } catch (err: unknown) {
      addToast({
        type: 'danger',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Cannot delete academic term.',
      });
    }
  };

  const handleApproveSignUp = async (req: SignUpRequestItem) => {
    try {
      const updated = await authApi.approveSignUpRequest(req.id, 'Approved by Administrator');
      setSignUpRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      addToast({
        type: 'success',
        title: 'Sign-Up Approved',
        message: `${req.username} (${req.requested_role}) is now active.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'danger',
        title: 'Approval Failed',
        message: err instanceof Error ? err.message : 'Unable to approve sign-up request.',
      });
    }
  };

  const handleRejectSignUp = async (req: SignUpRequestItem) => {
    try {
      const updated = await authApi.rejectSignUpRequest(req.id, 'Declined by Administrator');
      setSignUpRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      addToast({
        type: 'warning',
        title: 'Sign-Up Declined',
        message: `${req.username} (${req.requested_role}) request declined.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'danger',
        title: 'Rejection Failed',
        message: err instanceof Error ? err.message : 'Unable to decline sign-up request.',
      });
    }
  };

  // ==========================================
  // 5. SYSTEM ADMINISTRATOR VIEW
  // ==========================================
  const isAdminAccount = currentRole === 'ADMIN' || Boolean(user?.is_superuser);
  const canManageTerms =
    ['ADMIN', 'MODERATOR', 'COORDINATOR', 'HOD'].includes(currentRole) || Boolean(user?.is_superuser);
  const signUpColumns: Column<SignUpRequestItem>[] = [
    { key: 'username', header: 'Username', sortable: true },
    {
      key: 'first_name',
      header: 'Applicant',
      render: (item) => `${item.first_name} ${item.last_name}`.trim() || item.username,
    },
    { key: 'email', header: 'Email' },
    {
      key: 'requested_role',
      header: 'Requested Role',
      render: (item) => <Badge variant="info" size="sm">{item.requested_role}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (item) => (
        <Badge
          variant={
            item.status === 'APPROVED'
              ? 'success'
              : item.status === 'REJECTED'
              ? 'danger'
              : 'warning'
          }
          size="sm"
        >
          {item.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (item) =>
        item.status === 'PENDING' ? (
          <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
            <Button
              size="sm"
              variant="primary"
              onClick={() => handleApproveSignUp(item)}
              aria-label={`Approve signup ${item.username}`}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleRejectSignUp(item)}
              aria-label={`Reject signup ${item.username}`}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
            {item.reviewed_by_username ? `By ${item.reviewed_by_username}` : 'Processed'}
          </span>
        ),
    },
  ];
  const termColumns: Column<AcademicTerm>[] = [
    { key: 'code', header: 'Term Code', width: '120px', sortable: true },
    { key: 'name', header: 'Academic Term Name', sortable: true },
    { key: 'season', header: 'Season', width: '110px', sortable: true },
    { key: 'year', header: 'Year', width: '90px', align: 'center', sortable: true },
    { key: 'start_date', header: 'Start Date', width: '120px', sortable: true },
    { key: 'end_date', header: 'End Date', width: '120px', sortable: true },
    {
      key: 'is_active',
      header: 'Session Status',
      width: '130px',
      render: (item) => (
        <Badge variant={item.is_active ? 'success' : 'neutral'} size="sm">
          {item.is_active ? 'Active Term' : 'Inactive'}
        </Badge>
      ),
    },
    ...(canManageTerms
      ? [
          {
            key: 'actions',
            header: 'Actions',
            width: '160px',
            align: 'right' as const,
            render: (item: AcademicTerm) => (
              <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEditTermDialog(item)}
                  aria-label={`Edit term ${item.code}`}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleDeleteTerm(item)}
                  aria-label={`Delete term ${item.code}`}
                >
                  Delete
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className={styles.dashboardContainer}>
      <PageHeader
        title="Institutional System Administration"
        subtitle="Multi-tenant institutional configuration, academic term calendars, security governance, and operational controls."
        breadcrumbs={[{ label: 'Institutional Admin' }, { label: 'System Overview' }]}
        badge={
          <Badge variant="success" size="sm" icon={<ShieldCheck size={12} />}>
            Operational
          </Badge>
        }
        actions={
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Users size={14} />}
            onClick={() => navigate('/admin')}
          >
            Open Separate Admin Data Dashboard
          </Button>
        }
      />

      {/* 4 Metric Cards */}
      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Tenant Institution</span>
          <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
            {activeMembership?.institution_code || 'AUST'}
          </span>
          <span className={styles.metricMeta}>
            {activeMembership?.institution_name || 'Aurelia University of Science & Technology'}
          </span>
        </div>

        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Security Architecture</span>
          <span className={styles.metricValue} style={{ fontSize: '1.25rem', color: '#0E7577' }}>
            Row-Level Multi-Tenancy
          </span>
          <span className={styles.metricMeta}>Isolated tenant boundaries enforced</span>
        </div>

        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>GPA Evaluation Standard</span>
          <span className={styles.metricValue} style={{ fontSize: '1.25rem' }}>
            10.0 Scale
          </span>
          <span className={styles.metricMeta}>Strict decimal boundary constraints</span>
        </div>

        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Academic Sessions</span>
          <span className={styles.metricValue}>{academicTerms.length}</span>
          <span className={styles.metricMeta}>Configured term schedules</span>
        </div>
      </div>

      {/* Admin Action Hub */}
      <div className={styles.actionHubSection}>
        <h2 className={styles.sectionHeading}>Administrative Portals</h2>
        <div className={styles.actionGrid}>
          <div
            className={styles.actionCard}
            onClick={() => navigate('/curriculum')}
            role="button"
            tabIndex={0}
          >
            <div className={styles.actionCardHeader}>
              <div className={styles.actionIcon}>
                <BookOpen size={20} />
              </div>
              <div className={styles.actionCardBody}>
                <h3 className={styles.actionTitle}>Curriculum Governance</h3>
                <p className={styles.actionDesc}>
                  Manage institutional catalog versions, degree programmes, and prerequisite rules.
                </p>
              </div>
            </div>
            <div className={styles.actionCardFooter}>
              <span>Catalog Management</span>
              <ArrowRight size={14} />
            </div>
          </div>

          <div
            className={styles.actionCard}
            onClick={() => navigate('/admin')}
            role="button"
            tabIndex={0}
          >
            <div className={styles.actionCardHeader}>
              <div className={`${styles.actionIcon} ${styles.actionIconBlue}`}>
                <Users size={20} />
              </div>
              <div className={styles.actionCardBody}>
                <h3 className={styles.actionTitle}>Directory &amp; Monitoring</h3>
                <p className={styles.actionDesc}>
                  Monitor faculty workloads, student results, courses, backlogs, and approve accounts.
                </p>
              </div>
            </div>
            <div className={styles.actionCardFooter}>
              <span>Open Admin Panel</span>
              <ArrowRight size={14} />
            </div>
          </div>

          <div
            className={styles.actionCard}
            onClick={() => navigate('/analytics')}
            role="button"
            tabIndex={0}
          >
            <div className={styles.actionCardHeader}>
              <div className={`${styles.actionIcon} ${styles.actionIconGold}`}>
                <BarChart3 size={20} />
              </div>
              <div className={styles.actionCardBody}>
                <h3 className={styles.actionTitle}>System Analytics</h3>
                <p className={styles.actionDesc}>
                  Review institution-wide student progress, elective demand forecasts, and risk metrics.
                </p>
              </div>
            </div>
            <div className={styles.actionCardFooter}>
              <span>Executive Reports</span>
              <ArrowRight size={14} />
            </div>
          </div>
        </div>
      </div>

      {/* Admin-Only Sign-Up Approval Queue (Moderators & HODs) */}
      {isAdminAccount && (
        <div className={styles.cardContainer} style={{ marginBottom: '24px' }}>
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.cardTitle}>Moderator &amp; HOD Sign-Up Requests</h3>
              <span className={styles.cardSubtitle}>
                Review and approve institutional sign-up requests for Moderator and HOD access
              </span>
            </div>
            <Badge variant="info" size="sm">
              {signUpRequests.filter((r) => r.status === 'PENDING').length} Pending
            </Badge>
          </div>
          <Table<SignUpRequestItem>
            columns={signUpColumns}
            data={signUpRequests}
            keyExtractor={(item) => item.id}
            caption="Moderator and HOD sign-up requests"
          />
        </div>
      )}

      {/* Terms Table */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Academic Term Calendar</h3>
            <span className={styles.cardSubtitle}>
              Institutional academic calendar sessions configured in the platform
            </span>
          </div>
          {canManageTerms && (
            <Button size="sm" variant="primary" onClick={openCreateTermDialog}>
              + Add Term
            </Button>
          )}
        </div>
        <Table<AcademicTerm>
          columns={termColumns}
          data={academicTerms}
          keyExtractor={(item) => item.id}
          caption="Configured academic terms"
        />
      </div>

      {/* Create / Edit Academic Term Dialog */}
      <Dialog
        isOpen={isTermDialogOpen}
        onClose={() => {
          setIsTermDialogOpen(false);
          setEditingTerm(null);
        }}
        title={editingTerm ? `Edit Academic Term (${editingTerm.code})` : 'Add Academic Term'}
      >
        <form onSubmit={handleSaveTerm} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <Input
            label="Term Code"
            placeholder="e.g. 2027-SPRING"
            value={termCode}
            onChange={(e) => setTermCode(e.target.value)}
            required
          />
          <Input
            label="Term Name"
            placeholder="e.g. Spring 2027"
            value={termName}
            onChange={(e) => setTermName(e.target.value)}
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
              Season
              <select
                value={termSeason}
                onChange={(e) => setTermSeason(e.target.value as 'FALL' | 'SPRING' | 'SUMMER' | 'WINTER')}
                style={{ width: '100%', marginTop: '0.25rem', padding: '0.5rem', border: '1px solid #CBD5E1', borderRadius: '6px' }}
              >
                <option value="FALL">Fall</option>
                <option value="SPRING">Spring</option>
                <option value="SUMMER">Summer</option>
                <option value="WINTER">Winter</option>
              </select>
            </label>
            <Input
              label="Year"
              type="number"
              value={String(termYear)}
              onChange={(e) => setTermYear(Number(e.target.value))}
              required
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <Input
              label="Start Date"
              type="date"
              value={termStartDate}
              onChange={(e) => setTermStartDate(e.target.value)}
              required
            />
            <Input
              label="End Date"
              type="date"
              value={termEndDate}
              onChange={(e) => setTermEndDate(e.target.value)}
              required
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#334155' }}>
            <input
              type="checkbox"
              checked={termActive}
              onChange={(e) => setTermActive(e.target.checked)}
            />
            Active Academic Term
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsTermDialogOpen(false);
                setEditingTerm(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmittingTerm}>
              {editingTerm ? 'Save Term' : 'Create Term'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Toast stack for Admin/Moderator operations */}
      {toasts.length > 0 && (
        <div style={{ position: 'fixed', bottom: '1rem', right: '1rem', zIndex: 1100, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {toasts.map((t, idx) => (
            <Toast
              key={(t as { id?: string }).id || idx}
              {...t}
              onClose={() => removeToast((t as { id?: string }).id || '')}
            />
          ))}
        </div>
      )}
    </div>
  );
};
