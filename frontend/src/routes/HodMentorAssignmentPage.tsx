import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  GripVertical,
  GraduationCap,
  ShieldCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { academicRecordsApi, StudentRecord } from '../api/academicRecords';
import { authApi } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import {
  Badge,
  Button,
  PageHeader,
  SectionSearchBar,
  Skeleton,
  Tabs,
  Toast,
  ToastProps,
} from '../components';
import { HodGovernancePanel } from '../components/advising/HodGovernancePanel';
import { AdvisorAssignmentItem, GovernanceUserItem } from '../types';
import { extractApiError } from '../utils/validation';
import styles from './HodMentorAssignmentPage.module.css';

interface DragStudentPayload {
  studentRecordId: string;
  studentUsername: string;
  studentName: string;
  currentAssignmentId?: string | null;
  currentMentorId?: string | null;
}

export const HodMentorAssignmentPage: React.FC = () => {
  const { user, activeRole, activeMembership } = useAuth();
  const canManageAssignments =
    ['HOD', 'COORDINATOR', 'ADMIN'].includes(activeRole || '') ||
    Boolean(user?.is_superuser);

  const [activeTab, setActiveTab] = useState<'board' | 'governance'>('board');
  const [mentors, setMentors] = useState<GovernanceUserItem[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [assignments, setAssignments] = useState<AdvisorAssignmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [studentSearch, setStudentSearch] = useState('');
  const [mentorSearch, setMentorSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');

  const [dragOverMentorId, setDragOverMentorId] = useState<string | null>(null);
  const [dragOverUnassign, setDragOverUnassign] = useState(false);
  const [mutatingStudentId, setMutatingStudentId] = useState<string | null>(null);
  const [quickAssignTargets, setQuickAssignTargets] = useState<Record<string, string>>({});
  const [toasts, setToasts] = useState<Omit<ToastProps, 'onClose'>[]>([]);

  const addToast = useCallback((toast: Omit<ToastProps, 'onClose' | 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { ...toast, id }]);
  }, []);

  const loadBoardData = useCallback(async (showSkeleton = false) => {
    if (!canManageAssignments) {
      setIsLoading(false);
      return;
    }
    if (showSkeleton) setIsLoading(true);
    try {
      const [mentorRes, studentRes, assignRes] = await Promise.all([
        authApi.getHodMentors(),
        academicRecordsApi.getStudentRecords(),
        authApi.getAdvisorAssignments(),
      ]);
      setMentors(Array.isArray(mentorRes) ? mentorRes : []);
      setStudents(Array.isArray(studentRes) ? studentRes : []);
      setAssignments(
        Array.isArray(assignRes) ? assignRes.filter((a) => a.is_active) : []
      );
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to load mentor assignment board.');
      addToast({ type: 'danger', title: 'Load Error', message });
    } finally {
      setIsLoading(false);
    }
  }, [canManageAssignments, addToast]);

  useEffect(() => {
    loadBoardData(true);
  }, [loadBoardData]);

  const assignmentByRegNo = useMemo(() => {
    const map: Record<string, AdvisorAssignmentItem> = {};
    for (const a of assignments) {
      if (a.student_registration_number) {
        map[a.student_registration_number] = a;
      }
    }
    return map;
  }, [assignments]);

  const getActiveAssignmentForStudent = useCallback(
    (stu: StudentRecord): { id: string; advisor: string; advisor_name: string } | null => {
      if (stu.student_registration_number && assignmentByRegNo[stu.student_registration_number]) {
        const a = assignmentByRegNo[stu.student_registration_number];
        return { id: a.id, advisor: a.advisor, advisor_name: a.advisor_name };
      }
      if (stu.assigned_mentor) {
        return {
          id: stu.assigned_mentor.assignment_id,
          advisor: stu.assigned_mentor.mentor_membership_id,
          advisor_name: stu.assigned_mentor.mentor_name,
        };
      }
      return null;
    },
    [assignmentByRegNo]
  );

  const assignmentsByMentorId = useMemo(() => {
    const map: Record<string, AdvisorAssignmentItem[]> = {};
    for (const a of assignments) {
      if (!map[a.advisor]) map[a.advisor] = [];
      map[a.advisor].push(a);
    }
    return map;
  }, [assignments]);

  const studentByRegNo = useMemo(() => {
    const map: Record<string, StudentRecord> = {};
    for (const s of students) {
      if (s.student_registration_number) {
        map[s.student_registration_number] = s;
      }
    }
    return map;
  }, [students]);

  const assignedCountTotal = useMemo(
    () => students.filter((s) => Boolean(getActiveAssignmentForStudent(s))).length,
    [students, getActiveAssignmentForStudent]
  );
  const unassignedCountTotal = students.length - assignedCountTotal;
  const fullMentorsCount = mentors.filter((m) => {
    const cnt = (assignmentsByMentorId[m.membership_id] || []).length;
    return cnt >= (m.mentor_capacity_max || 10);
  }).length;

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((stu) => {
      const activeAssign = getActiveAssignmentForStudent(stu);
      if (studentFilter === 'unassigned' && activeAssign) return false;
      if (studentFilter === 'assigned' && !activeAssign) return false;
      if (!q) return true;
      const fullName = `${stu.student_first_name} ${stu.student_last_name}`.trim();
      return [
        fullName,
        stu.student_preferred_name,
        stu.student_username,
        stu.student_registration_number,
        stu.programme_code,
        stu.programme_name,
        activeAssign?.advisor_name,
      ].some((val) => (val || '').toLowerCase().includes(q));
    });
  }, [students, studentSearch, studentFilter, getActiveAssignmentForStudent]);

  const filteredMentors = useMemo(() => {
    const q = mentorSearch.trim().toLowerCase();
    if (!q) return mentors;
    return mentors.filter((m) => {
      const fullName = `${m.first_name} ${m.last_name}`.trim();
      const mentorAssignments = assignmentsByMentorId[m.membership_id] || [];
      return (
        [
          fullName,
          m.preferred_name,
          m.username,
          m.registration_number,
          m.email,
          m.role,
        ].some((val) => (val || '').toLowerCase().includes(q)) ||
        mentorAssignments.some(
          (a) =>
            a.student_name.toLowerCase().includes(q) ||
            a.student_registration_number.toLowerCase().includes(q)
        )
      );
    });
  }, [mentors, mentorSearch, assignmentsByMentorId]);

  const handleAssignToMentor = async (
    payload: DragStudentPayload,
    mentor: GovernanceUserItem
  ) => {
    if (payload.currentMentorId === mentor.membership_id) {
      return;
    }
    const currentList = assignmentsByMentorId[mentor.membership_id] || [];
    const capMax = mentor.mentor_capacity_max || 10;
    if (currentList.length >= capMax) {
      addToast({
        type: 'danger',
        title: 'Mentor Limit Reached (Max 10)',
        message: `${mentor.first_name} ${mentor.last_name} already has ${capMax}/${capMax} assigned students.`,
      });
      return;
    }

    setMutatingStudentId(payload.studentRecordId);
    try {
      await authApi.createAdvisorAssignment({
        ...(activeMembership?.institution_id
          ? { institution: activeMembership.institution_id }
          : {}),
        advisor: mentor.membership_id,
        student_record: payload.studentRecordId,
        replace_existing: true,
      });
      addToast({
        type: 'success',
        title: 'Mentor Assigned',
        message: `${payload.studentName} assigned to ${mentor.first_name} ${mentor.last_name}.`,
      });
      await loadBoardData();
    } catch (err) {
      const { message } = extractApiError(
        err,
        'Unable to assign mentor (limit is 10 active students per mentor).'
      );
      addToast({ type: 'danger', title: 'Assignment Blocked', message });
    } finally {
      setMutatingStudentId(null);
    }
  };

  const handleUnassign = async (assignmentId: string, studentName: string) => {
    setMutatingStudentId(assignmentId);
    try {
      await authApi.deleteAdvisorAssignment(assignmentId);
      addToast({
        type: 'warning',
        title: 'Student Unassigned',
        message: `${studentName} is now in the unassigned pool.`,
      });
      await loadBoardData();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to unassign student.');
      addToast({ type: 'danger', title: 'Action Failed', message });
    } finally {
      setMutatingStudentId(null);
    }
  };

  const parseDragPayload = (e: React.DragEvent): DragStudentPayload | null => {
    try {
      const raw =
        e.dataTransfer.getData('application/json') ||
        e.dataTransfer.getData('text/plain');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.studentRecordId) {
        return parsed as DragStudentPayload;
      }
    } catch {
      return null;
    }
    return null;
  };

  if (!canManageAssignments) {
    return (
      <div className={styles.pageContainer}>
        <PageHeader
          title="Mentor Assignment Board"
          subtitle="Restricted to Heads of Department, Coordinators, and Administrators."
        />
        <div className={styles.columnPanel}>
          <p style={{ margin: 0, color: '#991B1B', fontWeight: 600 }}>
            403 — Access restricted to Head of Department (HOD) governance roles.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.pageContainer}>
      <PageHeader
        title="HOD Mentor Assignment & Drag-and-Drop Board"
        subtitle="Search students and mentors, drag students onto any mentor card to assign or reassign (maximum 10 active students per mentor), and update departmental mentorship."
        badge={
          <Badge variant="teal" size="sm" icon={<ShieldCheck size={12} />}>
            HOD Governance
          </Badge>
        }
      />

      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Active Mentors</span>
          <span className={styles.metricValue}>{mentors.length}</span>
          <span className={styles.metricMeta}>
            <Users size={12} /> {fullMentorsCount} at 10/10 capacity
          </span>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Assigned Students</span>
          <span className={styles.metricValue}>{assignedCountTotal}</span>
          <span className={styles.metricMeta}>
            <GraduationCap size={12} /> Paired with active mentor
          </span>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Unassigned Students</span>
          <span
            className={styles.metricValue}
            style={{ color: unassignedCountTotal > 0 ? '#D97706' : '#15803D' }}
          >
            {unassignedCountTotal}
          </span>
          <span className={styles.metricMeta}>
            {unassignedCountTotal > 0 ? 'Drag onto mentor card to pair' : 'All students paired'}
          </span>
        </div>
        <div className={styles.metricCard}>
          <span className={styles.metricLabel}>Mentor Student Cap</span>
          <span className={styles.metricValue}>10</span>
          <span className={styles.metricMeta}>Hard limit enforced per mentor</span>
        </div>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={(tab) => setActiveTab(tab as typeof activeTab)}
        tabs={[
          { id: 'board', label: `Assignment Board (Search & Drag-Drop)` },
          { id: 'governance', label: `Mentor CRUD & Curriculum Rectifications` },
        ]}
      />

      {isLoading ? (
        <Skeleton height="360px" />
      ) : activeTab === 'governance' ? (
        <HodGovernancePanel
          institutionId={activeMembership?.institution_id}
          adviseeRecords={students}
          onNotify={addToast}
        />
      ) : (
        <div className={styles.boardLayout}>
          {/* Left Column: Searchable Draggable Students + Unassign Drop Zone */}
          <section
            aria-label="Searchable Students Pool"
            data-testid="hod-students-pool"
            className={styles.columnPanel}
          >
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>
                <GraduationCap size={18} color="#0E7490" />
                Students ({filteredStudents.length})
              </h2>
              <div className={styles.filterPills}>
                <Button
                  size="sm"
                  variant={studentFilter === 'all' ? 'primary' : 'outline'}
                  onClick={() => setStudentFilter('all')}
                >
                  All ({students.length})
                </Button>
                <Button
                  size="sm"
                  variant={studentFilter === 'unassigned' ? 'primary' : 'outline'}
                  onClick={() => setStudentFilter('unassigned')}
                >
                  Unassigned ({unassignedCountTotal})
                </Button>
                <Button
                  size="sm"
                  variant={studentFilter === 'assigned' ? 'primary' : 'outline'}
                  onClick={() => setStudentFilter('assigned')}
                >
                  Assigned ({assignedCountTotal})
                </Button>
              </div>
            </div>

            <SectionSearchBar
              id="hod-student-search"
              value={studentSearch}
              onChange={setStudentSearch}
              placeholder="Search students by name, Reg ID, programme, or mentor..."
              aria-label="Search students to assign"
              badgeCount={filteredStudents.length}
            />

            <div
              data-testid="unassign-dropzone"
              className={`${styles.unassignDropZone} ${dragOverUnassign ? styles.unassignDropActive : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverUnassign(true);
              }}
              onDragLeave={() => setDragOverUnassign(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverUnassign(false);
                const payload = parseDragPayload(e);
                if (payload?.currentAssignmentId) {
                  handleUnassign(payload.currentAssignmentId, payload.studentName);
                }
              }}
            >
              Drop an assigned student here to unassign their current mentor
            </div>

            <div className={styles.studentPoolList}>
              {filteredStudents.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748B', textAlign: 'center', padding: '16px 0' }}>
                  No students match your search filter.
                </p>
              ) : (
                filteredStudents.map((stu) => {
                  const fullName =
                    stu.student_preferred_name ||
                    `${stu.student_first_name} ${stu.student_last_name}`.trim() ||
                    stu.student_username;
                  const activeAssign = getActiveAssignmentForStudent(stu);
                  const selectedQuickMentor =
                    quickAssignTargets[stu.id] ||
                    activeAssign?.advisor ||
                    mentors[0]?.membership_id ||
                    '';

                  return (
                    <div
                      key={stu.id}
                      data-testid={`student-drag-card-${stu.student_username}`}
                      draggable
                      onDragStart={(e) => {
                        const dragPayload: DragStudentPayload = {
                          studentRecordId: stu.id,
                          studentUsername: stu.student_username,
                          studentName: fullName,
                          currentAssignmentId: activeAssign?.id || null,
                          currentMentorId: activeAssign?.advisor || null,
                        };
                        const json = JSON.stringify(dragPayload);
                        e.dataTransfer.setData('application/json', json);
                        e.dataTransfer.setData('text/plain', json);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      className={styles.studentCard}
                    >
                      <div className={styles.studentTopRow}>
                        <div className={styles.studentIdentity}>
                          <GripVertical size={15} color="#94A3B8" aria-hidden="true" />
                          <span className={styles.studentName}>{fullName}</span>
                        </div>
                        <Badge variant="neutral" size="sm">
                          {stu.student_registration_number || stu.student_username}
                        </Badge>
                      </div>

                      <div className={styles.studentMetaRow}>
                        <span>{stu.programme_code}</span>
                        <span>·</span>
                        <span>CGPA: {Number(stu.cached_cgpa || 0).toFixed(2)}</span>
                        <span>·</span>
                        {activeAssign ? (
                          <Badge variant="teal" size="sm">
                            Mentor: {activeAssign.advisor_name}
                          </Badge>
                        ) : (
                          <Badge variant="warning" size="sm">
                            Unassigned
                          </Badge>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '6px', marginTop: '4px', alignItems: 'center' }}>
                        <select
                          aria-label={`Select mentor for ${fullName}`}
                          value={selectedQuickMentor}
                          onChange={(e) =>
                            setQuickAssignTargets((prev) => ({
                              ...prev,
                              [stu.id]: e.target.value,
                            }))
                          }
                          style={{
                            flex: 1,
                            padding: '4px 8px',
                            fontSize: '0.78rem',
                            border: '1px solid #CBD5E1',
                            borderRadius: '6px',
                            backgroundColor: '#FFFFFF',
                          }}
                        >
                          {mentors.map((m) => {
                            const cnt = (assignmentsByMentorId[m.membership_id] || []).length;
                            return (
                              <option key={m.membership_id} value={m.membership_id}>
                                {m.first_name} {m.last_name} ({cnt}/{m.mentor_capacity_max || 10})
                              </option>
                            );
                          })}
                        </select>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!selectedQuickMentor || mutatingStudentId === stu.id}
                          onClick={() => {
                            const targetMentor = mentors.find(
                              (m) => m.membership_id === selectedQuickMentor
                            );
                            if (targetMentor) {
                              handleAssignToMentor(
                                {
                                  studentRecordId: stu.id,
                                  studentUsername: stu.student_username,
                                  studentName: fullName,
                                  currentAssignmentId: activeAssign?.id || null,
                                  currentMentorId: activeAssign?.advisor || null,
                                },
                                targetMentor
                              );
                            }
                          }}
                        >
                          Assign
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Panel: Searchable Mentor Drop Target Buckets */}
          <section
            aria-label="Searchable Mentors Drop Grid"
            data-testid="hod-mentors-board"
            className={styles.columnPanel}
          >
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>
                <Users size={18} color="#0E7490" />
                Department Mentors ({filteredMentors.length})
              </h2>
              <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                Drop student cards onto any mentor card below (max 10 students per mentor)
              </span>
            </div>

            <SectionSearchBar
              id="hod-mentor-search"
              value={mentorSearch}
              onChange={setMentorSearch}
              placeholder="Search mentors by name, Reg ID, role, or assigned student..."
              aria-label="Search mentors"
              badgeCount={filteredMentors.length}
            />

            {filteredMentors.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: '#64748B', textAlign: 'center', padding: '24px 0' }}>
                No mentors match your search filter.
              </p>
            ) : (
              <div className={styles.mentorGrid}>
                {filteredMentors.map((mentor) => {
                  const fullName =
                    `${mentor.first_name} ${mentor.last_name}`.trim() || mentor.username;
                  const mentorAssignments = assignmentsByMentorId[mentor.membership_id] || [];
                  const capMax = mentor.mentor_capacity_max || 10;
                  const assignedCount = mentorAssignments.length;
                  const isFull = assignedCount >= capMax;
                  const isOver = dragOverMentorId === mentor.membership_id;
                  const fillPct = Math.min(100, Math.round((assignedCount / capMax) * 100));
                  const barColor = isFull
                    ? '#DC2626'
                    : assignedCount >= 7
                      ? '#D97706'
                      : '#0E7490';

                  return (
                    <div
                      key={mentor.membership_id}
                      data-testid={`mentor-dropzone-${mentor.username}`}
                      className={`${styles.mentorDropCard} ${
                        isOver
                          ? isFull
                            ? styles.mentorDropFullBlocked
                            : styles.mentorDropActive
                          : ''
                      }`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = isFull ? 'none' : 'move';
                        setDragOverMentorId(mentor.membership_id);
                      }}
                      onDragLeave={() => {
                        setDragOverMentorId((prev) =>
                          prev === mentor.membership_id ? null : prev
                        );
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverMentorId(null);
                        const payload = parseDragPayload(e);
                        if (payload) {
                          handleAssignToMentor(payload, mentor);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#0F172A' }}>
                            {fullName}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                            @{mentor.username} · {mentor.registration_number}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <Badge variant="teal" size="sm">{mentor.role}</Badge>
                          <Badge variant={isFull ? 'danger' : 'success'} size="sm">
                            {assignedCount}/{capMax}
                          </Badge>
                        </div>
                      </div>

                      <div className={styles.capacityTrack}>
                        <div
                          className={styles.capacityFill}
                          style={{ width: `${fillPct}%`, backgroundColor: barColor }}
                        />
                      </div>

                      {isFull && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.76rem', color: '#B91C1C', fontWeight: 600 }}>
                          <AlertTriangle size={13} />
                          Capacity full ({capMax}/{capMax} students)
                        </div>
                      )}

                      <div className={styles.assignedMenteeList}>
                        {mentorAssignments.length === 0 ? (
                          <div className={styles.emptyMentorSlot}>
                            Drop student card here to assign
                          </div>
                        ) : (
                          mentorAssignments.map((a) => {
                            const stuRec = studentByRegNo[a.student_registration_number];
                            return (
                              <div
                                key={a.id}
                                draggable
                                onDragStart={(e) => {
                                  if (!stuRec) return;
                                  const dragPayload: DragStudentPayload = {
                                    studentRecordId: stuRec.id,
                                    studentUsername: stuRec.student_username,
                                    studentName: a.student_name || stuRec.student_username,
                                    currentAssignmentId: a.id,
                                    currentMentorId: mentor.membership_id,
                                  };
                                  const json = JSON.stringify(dragPayload);
                                  e.dataTransfer.setData('application/json', json);
                                  e.dataTransfer.setData('text/plain', json);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                className={styles.assignedMenteeChip}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, color: '#0F172A' }}>
                                    {a.student_name || stuRec?.student_username || a.student_registration_number}
                                  </div>
                                  <div style={{ fontSize: '0.72rem', color: '#64748B' }}>
                                    {a.student_registration_number || stuRec?.student_username}
                                    {stuRec ? ` · ${stuRec.programme_code} · ${Number(stuRec.cached_cgpa || 0).toFixed(2)} CGPA` : ''}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  aria-label={`Unassign ${a.student_name || a.student_registration_number}`}
                                  onClick={() =>
                                    handleUnassign(a.id, a.student_name || a.student_registration_number)
                                  }
                                >
                                  <UserMinus size={12} />
                                </Button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {toasts.length > 0 && (
        <div style={{ position: 'fixed', bottom: '1rem', right: '1rem', zIndex: 1100, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {toasts.map((t, idx) => (
            <Toast
              key={(t as { id?: string }).id || idx}
              {...t}
              onClose={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
};
