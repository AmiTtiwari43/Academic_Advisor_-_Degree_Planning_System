import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Clock, BookOpen, Trash2, Plus } from 'lucide-react';
import {
  AcademicTerm,
  StudentRecord,
  academicRecordsApi,
} from '../../api/academicRecords';
import { advisingApi } from '../../api/advising';
import { Course, curriculumApi } from '../../api/curriculum';
import {
  AdvisingSessionItem,
  MentorCourseGuidanceItem,
  SessionSubjectDecision,
} from '../../types';
import { extractApiError } from '../../utils/validation';
import {
  Badge,
  Button,
  Dialog,
  Input,
  Select,
  ToastProps,
} from '../index';
import styles from '../../routes/DashboardPage.module.css';

export interface MentorSessionsAndGuidancePanelProps {
  adviseeRecords?: StudentRecord[];
  onNotify?: (toast: Omit<ToastProps, 'onClose' | 'id'>) => void;
}

export const MentorSessionsAndGuidancePanel: React.FC<MentorSessionsAndGuidancePanelProps> = ({
  adviseeRecords: initialAdvisees,
  onNotify,
}) => {
  const [sessions, setSessions] = useState<AdvisingSessionItem[]>([]);
  const [guidanceList, setGuidanceList] = useState<MentorCourseGuidanceItem[]>([]);
  const [advisees, setAdvisees] = useState<StudentRecord[]>(initialAdvisees || []);
  const [courses, setCourses] = useState<Course[]>([]);
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [sessionFilter, setSessionFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  // Accept / Schedule modal
  const [acceptTarget, setAcceptTarget] = useState<AdvisingSessionItem | null>(null);
  const [scheduledTime, setScheduledTime] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [mentorNote, setMentorNote] = useState('');
  const [acceptError, setAcceptError] = useState('');
  const [acceptSubmitting, setAcceptSubmitting] = useState(false);

  // Complete & Subject Review modal
  const [completeTarget, setCompleteTarget] = useState<AdvisingSessionItem | null>(null);
  const [mentorFeedback, setMentorFeedback] = useState('');
  const [subjectDecisionMap, setSubjectDecisionMap] = useState<
    Record<string, { decision: 'ACCEPTED' | 'REJECTED'; comment: string }>
  >({});
  const [overallDecisionFallback, setOverallDecisionFallback] = useState<'ACCEPTED' | 'REJECTED'>('ACCEPTED');
  const [completeError, setCompleteError] = useState('');
  const [completeSubmitting, setCompleteSubmitting] = useState(false);

  // Give Course Guidance modal
  const [isGuidanceOpen, setIsGuidanceOpen] = useState(false);
  const [gStudentRecordId, setGStudentRecordId] = useState('');
  const [gTitle, setGTitle] = useState('');
  const [gTargetTermId, setGTargetTermId] = useState('');
  const [gCourseSearch, setGCourseSearch] = useState('');
  const [gSelectedCourseCodes, setGSelectedCourseCodes] = useState<string[]>([]);
  const [gNotes, setGNotes] = useState('');
  const [gError, setGError] = useState('');
  const [gSubmitting, setGSubmitting] = useState(false);

  const notify = useCallback(
    (toast: Omit<ToastProps, 'onClose' | 'id'>) => {
      if (onNotify) {
        onNotify(toast);
      }
    },
    [onNotify]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, guidRes, recRes, crsRes, trmRes] = await Promise.all([
        typeof advisingApi.fetchSessions === 'function'
          ? advisingApi.fetchSessions().catch(() => [])
          : Promise.resolve([]),
        typeof advisingApi.fetchGuidance === 'function'
          ? advisingApi.fetchGuidance().catch(() => [])
          : Promise.resolve([]),
        initialAdvisees && initialAdvisees.length > 0
          ? Promise.resolve(initialAdvisees)
          : academicRecordsApi.getStudentRecords().catch(() => []),
        curriculumApi.getCourses().catch(() => []),
        academicRecordsApi.getTerms().catch(() => []),
      ]);
      const recList = Array.isArray(recRes) ? recRes : [];
      setSessions(Array.isArray(sessRes) ? sessRes : []);
      setGuidanceList(Array.isArray(guidRes) ? guidRes : []);
      setAdvisees(recList);
      setCourses(Array.isArray(crsRes) ? crsRes : []);
      setTerms(Array.isArray(trmRes) ? trmRes : []);
      if (recList.length > 0 && !gStudentRecordId) {
        setGStudentRecordId(String(recList[0].id));
      }
    } finally {
      setLoading(false);
    }
  }, [gStudentRecordId, initialAdvisees]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAcceptModal = (session: AdvisingSessionItem) => {
    setAcceptTarget(session);
    setScheduledTime(session.scheduled_time || session.preferred_timing || '2026-12-10 14:30');
    setRoomNumber(session.room_number || '');
    setMentorNote(session.mentor_note || '');
    setAcceptError('');
  };

  const handleConfirmAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptTarget) return;
    if (!scheduledTime.trim() || !roomNumber.trim()) {
      setAcceptError('Both session time and room number are required.');
      return;
    }
    setAcceptSubmitting(true);
    setAcceptError('');
    try {
      const updated = await advisingApi.acceptSession(acceptTarget.id, {
        scheduled_time: scheduledTime.trim(),
        room_number: roomNumber.trim(),
        mentor_note: mentorNote.trim(),
      });
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setAcceptTarget(null);
      notify({
        type: 'success',
        title: 'Session Scheduled',
        message: `${updated.student_name} notified: ${updated.scheduled_time} in Room ${updated.room_number}.`,
      });
    } catch (err) {
      const { message } = extractApiError(err, 'Could not accept session.');
      setAcceptError(message);
    } finally {
      setAcceptSubmitting(false);
    }
  };

  const openCompleteModal = (session: AdvisingSessionItem) => {
    setCompleteTarget(session);
    setMentorFeedback(session.mentor_feedback || '');
    const map: Record<string, { decision: 'ACCEPTED' | 'REJECTED'; comment: string }> = {};
    for (const s of session.selected_subjects || []) {
      const code = String(s.course_code || '').toUpperCase();
      if (code) {
        map[code] = { decision: 'ACCEPTED', comment: '' };
      }
    }
    setSubjectDecisionMap(map);
    setOverallDecisionFallback('ACCEPTED');
    setCompleteError('');
  };

  const setAllSubjectsDecision = (decision: 'ACCEPTED' | 'REJECTED') => {
    setSubjectDecisionMap((prev) => {
      const next: typeof prev = {};
      for (const key of Object.keys(prev)) {
        next[key] = { ...prev[key], decision };
      }
      return next;
    });
    setOverallDecisionFallback(decision);
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    if (mentorFeedback.trim().length < 5) {
      setCompleteError('Please enter detailed session feedback (at least 5 characters).');
      return;
    }

    const subjectDecisions: SessionSubjectDecision[] = (completeTarget.selected_subjects || []).map(
      (subj) => {
        const code = String(subj.course_code || '').toUpperCase();
        const entry = subjectDecisionMap[code] || { decision: 'ACCEPTED', comment: '' };
        return {
          course_id: subj.course_id || '',
          course_code: code,
          course_title: subj.course_title || '',
          term_code: subj.term_code || '',
          decision: entry.decision,
          comment: entry.comment,
        };
      }
    );

    setCompleteSubmitting(true);
    setCompleteError('');
    try {
      const updated = await advisingApi.completeSession(completeTarget.id, {
        mentor_feedback: mentorFeedback.trim(),
        subject_decisions: subjectDecisions,
        ...(subjectDecisions.length === 0 ? { overall_decision: overallDecisionFallback } : {}),
      });
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setCompleteTarget(null);
      notify({
        type: 'success',
        title: 'Session Completed & Reviewed',
        message: `Feedback and subject decisions delivered to ${updated.student_name}.`,
      });
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to complete advising session.');
      setCompleteError(message);
    } finally {
      setCompleteSubmitting(false);
    }
  };

  const openGuidanceDialog = () => {
    setGTitle('');
    setGNotes('');
    setGCourseSearch('');
    setGSelectedCourseCodes([]);
    setGTargetTermId('');
    setGError('');
    if (!gStudentRecordId && advisees.length > 0) {
      setGStudentRecordId(String(advisees[0].id));
    }
    setIsGuidanceOpen(true);
  };

  const toggleCourseCode = (code: string) => {
    setGSelectedCourseCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSaveGuidance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gStudentRecordId) {
      setGError('Select an assigned student.');
      return;
    }
    if (gTitle.trim().length < 3 || gNotes.trim().length < 5) {
      setGError('Enter both a title (3+ chars) and course guidance notes (5+ chars).');
      return;
    }

    const recommended = gSelectedCourseCodes.map((code) => {
      const found = courses.find((c) => c.code === code);
      return {
        course_id: found ? String(found.id) : '',
        course_code: code,
        course_title: found?.title || '',
      };
    });

    setGSubmitting(true);
    setGError('');
    try {
      const created = await advisingApi.createGuidance({
        student_record: gStudentRecordId,
        title: gTitle.trim(),
        guidance_notes: gNotes.trim(),
        recommended_courses: recommended,
        ...(gTargetTermId ? { target_term: gTargetTermId } : {}),
      });
      setGuidanceList((prev) => [created, ...prev]);
      setIsGuidanceOpen(false);
      notify({
        type: 'success',
        title: 'Course Guidance Sent',
        message: `${created.student_name} has been notified with your course recommendations.`,
      });
    } catch (err) {
      const { message } = extractApiError(err, 'Could not send course guidance.');
      setGError(message);
    } finally {
      setGSubmitting(false);
    }
  };

  const handleDeleteGuidance = async (item: MentorCourseGuidanceItem) => {
    try {
      await advisingApi.deleteGuidance(item.id);
      setGuidanceList((prev) => prev.filter((g) => g.id !== item.id));
      notify({
        type: 'info',
        title: 'Guidance Removed',
        message: `"${item.title}" deleted.`,
      });
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to delete guidance.');
      notify({ type: 'danger', title: 'Error', message });
    }
  };

  const visibleSessions = sessions.filter((s) =>
    sessionFilter === 'ALL' ? true : s.status === sessionFilter
  );

  const filteredCatalogCourses = courses.filter((c) => {
    const q = gCourseSearch.toLowerCase().trim();
    if (!q) return true;
    return c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }} data-testid="mentor-sessions-guidance-panel">
      {/* Advising Session Requests & Reviews */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>
              <CalendarCheck size={16} style={{ marginRight: '6px', verticalAlign: 'text-bottom' }} />
              Student Advising Session Requests &amp; Reviews
            </h3>
            <span className={styles.cardSubtitle}>
              Accept student requests with a time &amp; room number, then complete with feedback and subject approvals
            </span>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(['ALL', 'REQUESTED', 'ACCEPTED', 'COMPLETED'] as const).map((statusKey) => (
              <Button
                key={statusKey}
                size="sm"
                variant={sessionFilter === statusKey ? 'primary' : 'outline'}
                onClick={() => setSessionFilter(statusKey)}
              >
                {statusKey}
              </Button>
            ))}
          </div>
        </div>

        {loading ? (
          <p style={{ fontSize: '0.86rem', color: '#64748B' }}>Loading advising sessions...</p>
        ) : visibleSessions.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: '#64748B', margin: 0 }}>
            No advising sessions found for filter &ldquo;{sessionFilter}&rdquo;.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {visibleSessions.map((session) => (
              <div
                key={session.id}
                data-testid={`mentor-session-card-${session.id}`}
                style={{
                  padding: '14px 16px',
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#F8FAFC',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.96rem', color: '#0F172A' }}>{session.student_name}</strong>
                      <Badge variant="teal" size="sm">{session.student_registration_number}</Badge>
                      <Badge
                        variant={
                          session.status === 'COMPLETED'
                            ? 'success'
                            : session.status === 'ACCEPTED'
                              ? 'info'
                              : session.status === 'REQUESTED'
                                ? 'warning'
                                : 'neutral'
                        }
                        size="sm"
                      >
                        {session.status}
                      </Badge>
                    </div>
                    <p style={{ margin: '6px 0 0', fontSize: '0.86rem', color: '#334155' }}>
                      <strong>Purpose:</strong> {session.purpose}
                    </p>
                    {session.preferred_timing && (
                      <div style={{ fontSize: '0.8rem', color: '#64748B', marginTop: '3px' }}>
                        Preferred timing: {session.preferred_timing}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {session.status === 'REQUESTED' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => openAcceptModal(session)}
                        data-testid={`accept-session-btn-${session.id}`}
                      >
                        Accept &amp; Assign Time/Room
                      </Button>
                    )}
                    {session.status === 'ACCEPTED' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAcceptModal(session)}
                        >
                          Update Time/Room
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => openCompleteModal(session)}
                          data-testid={`complete-session-btn-${session.id}`}
                        >
                          Complete &amp; Review Subjects
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {session.selected_subjects && session.selected_subjects.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                    <strong style={{ color: '#475569' }}>Selected Subjects:</strong>
                    {session.selected_subjects.map((subj) => (
                      <Badge key={subj.course_code} variant="neutral" size="sm">
                        {subj.course_code}{subj.term_code ? ` (${subj.term_code})` : ''}
                      </Badge>
                    ))}
                  </div>
                )}

                {session.status !== 'REQUESTED' && session.scheduled_time && (
                  <div
                    style={{
                      display: 'flex',
                      gap: '16px',
                      flexWrap: 'wrap',
                      fontSize: '0.82rem',
                      color: '#0F766E',
                      backgroundColor: '#F0FDFA',
                      border: '1px solid #99F6E4',
                      borderRadius: '8px',
                      padding: '8px 12px',
                    }}
                  >
                    <span>
                      <Clock size={13} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                      <strong>Time:</strong> {session.scheduled_time}
                    </span>
                    <span>
                      <strong>Room No:</strong> {session.room_number}
                    </span>
                    {session.mentor_note && (
                      <span>
                        <strong>Note:</strong> {session.mentor_note}
                      </span>
                    )}
                  </div>
                )}

                {session.status === 'COMPLETED' && (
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
                      <strong>Session Feedback:</strong> {session.mentor_feedback}
                    </div>
                    {session.subject_decisions && session.subject_decisions.length > 0 && (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                        {session.subject_decisions.map((dec) => (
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

      {/* Mentor Course Guidance Section */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>
              <BookOpen size={16} style={{ marginRight: '6px', verticalAlign: 'text-bottom' }} />
              Course Guidance for Advisees
            </h3>
            <span className={styles.cardSubtitle}>
              Send personalized subject recommendations and semester planning advice directly to your assigned students
            </span>
          </div>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={14} />}
            onClick={openGuidanceDialog}
            data-testid="open-give-guidance-btn"
          >
            Give Course Guidance
          </Button>
        </div>

        {guidanceList.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: '#64748B', margin: 0 }}>
            No course guidance entries sent yet. Click &ldquo;Give Course Guidance&rdquo; to recommend subjects to an advisee.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {guidanceList.map((g) => (
              <div
                key={g.id}
                data-testid={`guidance-card-${g.id}`}
                style={{
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: '#F8FAFC',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: '240px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.92rem' }}>{g.student_name}: {g.title}</strong>
                    {g.target_term_code && <Badge variant="info" size="sm">{g.target_term_code}</Badge>}
                    <Badge variant={g.is_acknowledged ? 'success' : 'neutral'} size="sm">
                      {g.is_acknowledged ? 'Acknowledged by Student' : 'Sent'}
                    </Badge>
                  </div>
                  <p style={{ margin: '6px 0', fontSize: '0.84rem', color: '#334155' }}>
                    {g.guidance_notes}
                  </p>
                  {g.recommended_courses && g.recommended_courses.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {g.recommended_courses.map((c) => (
                        <Badge key={c.course_code} variant="teal" size="sm">
                          {c.course_code}{c.course_title ? ` · ${c.course_title}` : ''}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<Trash2 size={14} />}
                  onClick={() => handleDeleteGuidance(g)}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Accept & Schedule Advising Session Dialog */}
      <Dialog
        isOpen={Boolean(acceptTarget)}
        onClose={() => setAcceptTarget(null)}
        title="Accept & Schedule Advising Session"
        description={
          acceptTarget
            ? `Notify ${acceptTarget.student_name} with the confirmed meeting time and room number.`
            : ''
        }
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAcceptTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={acceptSubmitting}
              onClick={handleConfirmAccept}
              data-testid="confirm-accept-session-btn"
            >
              Confirm &amp; Notify Student
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmAccept} className={styles.dialogForm}>
          <Input
            label="Session Date & Time"
            value={scheduledTime}
            onChange={(e) => setScheduledTime(e.target.value)}
            placeholder="e.g. 2026-12-10 14:30 (2:30 PM)"
            required
          />
          <Input
            label="Room Number / Venue"
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
            placeholder="e.g. CS-Block Room 304B"
            required
          />
          <Input
            label="Note to Student (Optional)"
            value={mentorNote}
            onChange={(e) => setMentorNote(e.target.value)}
            placeholder="Bring your tentative Spring 2027 course list."
          />
          {acceptError && (
            <p style={{ color: '#DC2626', fontSize: '0.82rem', margin: 0 }}>{acceptError}</p>
          )}
        </form>
      </Dialog>

      {/* Complete Session & Accept/Reject Selected Subjects Dialog */}
      <Dialog
        isOpen={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="Complete Session & Review Selected Subjects"
        description={
          completeTarget
            ? `Record feedback for ${completeTarget.student_name} and accept or reject each selected subject.`
            : ''
        }
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCompleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={completeSubmitting}
              onClick={handleConfirmComplete}
              data-testid="confirm-complete-session-btn"
            >
              Complete Session &amp; Send Feedback
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmComplete} className={styles.dialogForm}>
          <div>
            <label
              htmlFor="mentor-session-feedback-input"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' }}
            >
              Session Feedback
            </label>
            <textarea
              id="mentor-session-feedback-input"
              value={mentorFeedback}
              onChange={(e) => setMentorFeedback(e.target.value)}
              placeholder="Summarize discussion points, credit balance advice, and course recommendations..."
              rows={3}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                fontSize: '0.86rem',
                boxSizing: 'border-box',
              }}
              required
            />
          </div>

          {completeTarget && completeTarget.selected_subjects && completeTarget.selected_subjects.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  Student&apos;s Selected Subjects ({completeTarget.selected_subjects.length})
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAllSubjectsDecision('ACCEPTED')}
                  >
                    Accept All
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setAllSubjectsDecision('REJECTED')}
                  >
                    Reject All
                  </Button>
                </div>
              </div>
              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {completeTarget.selected_subjects.map((subj) => {
                  const code = String(subj.course_code || '').toUpperCase();
                  const current = subjectDecisionMap[code]?.decision || 'ACCEPTED';
                  return (
                    <div
                      key={code}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: '1px solid #E2E8F0',
                        backgroundColor: current === 'ACCEPTED' ? '#ECFDF5' : '#FEF2F2',
                        gap: '8px',
                      }}
                    >
                      <div style={{ fontSize: '0.82rem' }}>
                        <strong>{code}</strong>
                        {subj.course_title ? ` — ${subj.course_title}` : ''}
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setSubjectDecisionMap((prev) => ({
                              ...prev,
                              [code]: { ...(prev[code] || { comment: '' }), decision: 'ACCEPTED' },
                            }))
                          }
                          data-testid={`decision-accept-${code}`}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '5px',
                            border: '1px solid #059669',
                            background: current === 'ACCEPTED' ? '#059669' : '#FFFFFF',
                            color: current === 'ACCEPTED' ? '#FFFFFF' : '#059669',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSubjectDecisionMap((prev) => ({
                              ...prev,
                              [code]: { ...(prev[code] || { comment: '' }), decision: 'REJECTED' },
                            }))
                          }
                          data-testid={`decision-reject-${code}`}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '5px',
                            border: '1px solid #DC2626',
                            background: current === 'REJECTED' ? '#DC2626' : '#FFFFFF',
                            color: current === 'REJECTED' ? '#FFFFFF' : '#DC2626',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Select
              label="Selected Subjects Decision"
              value={overallDecisionFallback}
              onChange={(e) => setOverallDecisionFallback(e.target.value as 'ACCEPTED' | 'REJECTED')}
              options={[
                { value: 'ACCEPTED', label: 'Accept Student Selection' },
                { value: 'REJECTED', label: 'Reject Student Selection' },
              ]}
            />
          )}

          {completeError && (
            <p style={{ color: '#DC2626', fontSize: '0.82rem', margin: 0 }}>{completeError}</p>
          )}
        </form>
      </Dialog>

      {/* Give Course Guidance Dialog */}
      <Dialog
        isOpen={isGuidanceOpen}
        onClose={() => setIsGuidanceOpen(false)}
        title="Give Course Guidance to Student"
        description="Recommend subjects and share structured degree progression guidance."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsGuidanceOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={gSubmitting}
              onClick={handleSaveGuidance}
              data-testid="confirm-give-guidance-btn"
            >
              Send Course Guidance
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveGuidance} className={styles.dialogForm}>
          <Select
            label="Assigned Student"
            value={gStudentRecordId}
            onChange={(e) => setGStudentRecordId(e.target.value)}
            options={advisees.map((rec) => ({
              value: String(rec.id),
              label: `${rec.student_preferred_name || rec.student_username} [${rec.student_registration_number || rec.programme_code}]`,
            }))}
          />
          <Input
            label="Guidance Title"
            value={gTitle}
            onChange={(e) => setGTitle(e.target.value)}
            placeholder="e.g. Recommended Core & Technical Electives for Spring 2027"
            required
          />
          {terms.length > 0 && (
            <Select
              label="Target Term (Optional)"
              value={gTargetTermId}
              onChange={(e) => setGTargetTermId(e.target.value)}
              options={[
                { value: '', label: 'General / Multi-Semester' },
                ...terms.map((t) => ({ value: String(t.id), label: `${t.name} (${t.code})` })),
              ]}
            />
          )}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' }}>
              Recommended Courses ({gSelectedCourseCodes.length} selected)
            </div>
            <Input
              label="Filter Catalog Courses"
              value={gCourseSearch}
              onChange={(e) => setGCourseSearch(e.target.value)}
              placeholder="Search code or course title..."
            />
            <div
              style={{
                maxHeight: '140px',
                overflowY: 'auto',
                border: '1px solid #E2E8F0',
                borderRadius: '6px',
                padding: '6px',
                marginTop: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              {filteredCatalogCourses.slice(0, 40).map((c) => {
                const checked = gSelectedCourseCodes.includes(c.code);
                return (
                  <label
                    key={c.id}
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
                      onChange={() => toggleCourseCode(c.code)}
                    />
                    <span>
                      <strong>{c.code}</strong> — {c.title}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <label
              htmlFor="mentor-guidance-notes-input"
              style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '6px' }}
            >
              Course Guidance Notes
            </label>
            <textarea
              id="mentor-guidance-notes-input"
              value={gNotes}
              onChange={(e) => setGNotes(e.target.value)}
              placeholder="Explain why these subjects fit the student's prerequisites and graduation timeline..."
              rows={3}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                fontSize: '0.86rem',
                boxSizing: 'border-box',
              }}
              required
            />
          </div>
          {gError && (
            <p style={{ color: '#DC2626', fontSize: '0.82rem', margin: 0 }}>{gError}</p>
          )}
        </form>
      </Dialog>
    </div>
  );
};
