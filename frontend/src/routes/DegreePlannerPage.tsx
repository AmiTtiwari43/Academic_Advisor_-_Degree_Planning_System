import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  AcademicTerm,
  StudentRecord,
  academicRecordsApi,
} from '../api/academicRecords';
import { advisingApi } from '../api/advising';
import { Course, RequirementGroup, curriculumApi } from '../api/curriculum';
import {
  Plan,
  PlanSimulationReport,
  planningApi,
} from '../api/planning';
import { SemesterColumnGrid } from '../components/planning/SemesterColumnGrid';
import { CourseCatalogDrawer, DragCoursePayload } from '../components/planning/CourseCatalogDrawer';
import { PlanSimulationPanel } from '../components/planning/PlanSimulationPanel';
import { PlanVersionDiffModal } from '../components/planning/PlanVersionDiffModal';
import { WhatIfModal } from '../components/planning/WhatIfModal';
import { SectionSearchBar } from '../components/Search';
import { useAuth } from '../context/AuthContext';
import { AdvisingSessionItem, MentorCourseGuidanceItem, SessionSubjectDecision } from '../types';
import styles from './DegreePlannerPage.module.css';

function collectGroupCourseIds(groups: RequirementGroup[] = []): string[] {
  const ids: string[] = [];
  for (const g of groups) {
    if (Array.isArray(g.group_courses)) {
      for (const gc of g.group_courses) {
        if (gc.course) ids.push(String(gc.course));
      }
    }
    if (Array.isArray(g.children) && g.children.length > 0) {
      ids.push(...collectGroupCourseIds(g.children));
    }
  }
  return ids;
}

export const DegreePlannerPage: React.FC = () => {
  const { user, isModerator, isMentor } = useAuth();
  const [studentRecords, setStudentRecords] = useState<StudentRecord[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [studentFilterQuery, setStudentFilterQuery] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [activePlan, setActivePlan] = useState<Plan | null>(null);
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<Course[]>([]);
  const [curriculumCourseIds, setCurriculumCourseIds] = useState<Set<string>>(new Set());
  const [simulation, setSimulation] = useState<PlanSimulationReport | null>(null);
  const [mentorGuidance, setMentorGuidance] = useState<MentorCourseGuidanceItem[]>([]);
  const [advisingSessions, setAdvisingSessions] = useState<AdvisingSessionItem[]>([]);

  const activeDragPayloadRef = useRef<DragCoursePayload | null>(null);

  const [loading, setLoading] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Modal states
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [whatIfModalOpen, setWhatIfModalOpen] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submissionNote, setSubmissionNote] = useState('');
  const [createPlanDialogOpen, setCreatePlanDialogOpen] = useState(false);
  const [createPlanName, setCreatePlanName] = useState('4-Year Academic Graduation Plan');
  const [editPlanDialogOpen, setEditPlanDialogOpen] = useState(false);
  const [editPlanName, setEditPlanName] = useState('');
  const [editPlanPrimary, setEditPlanPrimary] = useState(false);

  // 1. Initial Load: Student Records, Academic Terms, Courses
  useEffect(() => {
    let isMounted = true;
    Promise.all([
      academicRecordsApi.getStudentRecords(),
      academicRecordsApi.getAcademicTerms(),
      curriculumApi.getCourses(),
    ])
      .then(([records, terms, courses]) => {
        if (!isMounted) return;
        const recordsList = Array.isArray(records)
          ? records
          : (records as unknown as { results?: StudentRecord[] })?.results || [];
        const termsList = Array.isArray(terms)
          ? terms
          : (terms as unknown as { results?: AcademicTerm[] })?.results || [];
        const coursesList = Array.isArray(courses)
          ? courses
          : (courses as unknown as { results?: Course[] })?.results || [];

        setStudentRecords(recordsList);
        // Sort terms chronologically
        const sortedTerms = [...termsList].sort(
          (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
        );
        setAcademicTerms(sortedTerms);
        setCatalogCourses(coursesList);

        if (recordsList.length > 0) {
          setSelectedRecordId(String(recordsList[0].id));
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Failed to initialize degree planner.');
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Fetch Plans for selected student record
  const loadPlans = useCallback(
    (recordId: string, preferredPlanId?: string, isBackground = false) => {
      if (!recordId) return;
      if (!isBackground) {
        setLoading(true);
        setConflictError(null);
      }

      planningApi
        .fetchPlans(recordId)
        .then((data) => {
          const list = Array.isArray(data)
            ? data
            : (data as unknown as { results?: Plan[] })?.results || [];
          setPlans(list);
          if (list.length > 0) {
            const match = preferredPlanId
              ? list.find((p) => p.id === preferredPlanId) || list[0]
              : list.find((p) => p.is_primary) || list[0];
            return planningApi.fetchPlan(match.id);
          } else {
            setActivePlan(null);
            setSimulation(null);
            return null;
          }
        })
        .then((fullPlan) => {
          if (fullPlan) {
            setActivePlan(fullPlan);
          }
        })
        .catch((err) => {
          setError(err.message || 'Failed to fetch student degree plans.');
        })
        .finally(() => {
          if (!isBackground) {
            setLoading(false);
          }
        });
    },
    []
  );

  useEffect(() => {
    if (selectedRecordId) {
      loadPlans(selectedRecordId);
      if (typeof advisingApi.fetchGuidance === 'function') {
        advisingApi
          .fetchGuidance(selectedRecordId)
          .then((list) => setMentorGuidance(Array.isArray(list) ? list : []))
          .catch(() => setMentorGuidance([]));
      }
      if (typeof advisingApi.fetchSessions === 'function') {
        advisingApi
          .fetchSessions({ student_record: selectedRecordId })
          .then((list) => setAdvisingSessions(Array.isArray(list) ? list : []))
          .catch(() => setAdvisingSessions([]));
      }
    }
  }, [selectedRecordId, loadPlans]);

  // 2b. Load pinned curriculum course set so drags stay within valid curriculum bounds
  useEffect(() => {
    const versionId = activePlan?.curriculum_version;
    if (!versionId || typeof curriculumApi.getCurriculumVersion !== 'function') {
      setCurriculumCourseIds(new Set());
      return;
    }
    curriculumApi
      .getCurriculumVersion(versionId)
      .then((detail) => {
        if (!detail || !Array.isArray(detail.requirement_groups)) {
          setCurriculumCourseIds(new Set());
          return;
        }
        setCurriculumCourseIds(new Set(collectGroupCourseIds(detail.requirement_groups)));
      })
      .catch(() => {
        setCurriculumCourseIds(new Set());
      });
  }, [activePlan?.curriculum_version]);

  // 3. Run Simulation whenever activePlan changes
  const runSimulation = useCallback((planId: string) => {
    setIsSimulating(true);
    planningApi
      .simulatePlan(planId)
      .then((sim) => {
        setSimulation(sim);
      })
      .catch((err) => {
        console.error('Simulation error:', err);
      })
      .finally(() => {
        setIsSimulating(false);
      });
  }, []);

  useEffect(() => {
    if (activePlan) {
      runSimulation(activePlan.id);
    }
  }, [activePlan?.id, runSimulation]);

  // 4. Create Plan
  const handleCreatePlan = () => {
    if (!selectedRecordId) return;
    setCreatePlanName(
      plans.length === 0 ? '4-Year Academic Graduation Plan' : `Academic Plan Draft ${plans.length + 1}`
    );
    setCreatePlanDialogOpen(true);
  };

  const handleConfirmCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecordId || !createPlanName.trim()) return;
    setCreatePlanDialogOpen(false);
    setLoading(true);
    setError(null);
    planningApi
      .createPlan({
        student_record: selectedRecordId,
        name: createPlanName.trim(),
        is_primary: plans.length === 0,
      })
      .then((newPlan) => {
        loadPlans(selectedRecordId, newPlan.id);
      })
      .catch((err) => {
        setError(err.message || 'Failed to create degree plan.');
        setLoading(false);
      });
  };

  const handleCreateEditableDraftCopy = async () => {
    if (!selectedRecordId || !activePlan || isMutating) return;
    setIsMutating(true);
    setError(null);
    try {
      const draftName = `${activePlan.name} (Draft)`;
      const newPlan = await planningApi.createPlan({
        student_record: selectedRecordId,
        curriculum_version: activePlan.curriculum_version,
        name: draftName.slice(0, 115),
        is_primary: false,
      });
      for (const item of activePlan.items || []) {
        await planningApi
          .addCourseToPlan(newPlan.id, {
            course: item.course,
            planned_term: String(item.planned_term),
            term_index: item.term_index,
            position: item.position,
          })
          .catch(() => null);
      }
      loadPlans(selectedRecordId, newPlan.id);
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || 'Failed to create editable draft plan.');
    } finally {
      setIsMutating(false);
    }
  };

  // 4b. Edit & Delete Plan (Admins, Moderators, and owners on editable plans)
  const canEditOrDeletePlan =
    !!activePlan &&
    (Boolean(isModerator) ||
      !user ||
      activePlan.status === 'DRAFT' ||
      activePlan.status === 'RETURNED' ||
      activePlan.status === 'REJECTED');

  const openEditPlanDialog = () => {
    if (!activePlan) return;
    setEditPlanName(activePlan.name);
    setEditPlanPrimary(Boolean(activePlan.is_primary));
    setEditPlanDialogOpen(true);
  };

  const handleConfirmEditPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan || !editPlanName.trim()) return;
    setIsMutating(true);
    setError(null);
    setConflictError(null);
    planningApi
      .updatePlan(activePlan.id, {
        name: editPlanName.trim(),
        is_primary: editPlanPrimary,
        expected_row_version: activePlan.row_version,
      })
      .then((updated) => {
        setEditPlanDialogOpen(false);
        setActivePlan(updated);
        loadPlans(selectedRecordId, updated.id, true);
      })
      .catch((err) => {
        if (err.status === 409) {
          setConflictError('Conflict: This plan was modified elsewhere. Reloading latest version...');
          loadPlans(selectedRecordId, activePlan.id, true);
        } else {
          setError(err.message || 'Failed to update degree plan.');
        }
      })
      .finally(() => {
        setIsMutating(false);
      });
  };

  const handleDeletePlan = () => {
    if (!activePlan || isMutating) return;
    setIsMutating(true);
    setError(null);
    setConflictError(null);
    planningApi
      .deletePlan(activePlan.id)
      .then(() => {
        loadPlans(selectedRecordId, undefined, true);
      })
      .catch((err) => {
        setError(err.message || 'Failed to delete degree plan.');
      })
      .finally(() => {
        setIsMutating(false);
      });
  };

  // 5. Add Course to Plan
  const handleAddCourse = (courseId: string, termId: string, termIndex: number) => {
    if (!activePlan || isMutating) return;

    setIsMutating(true);
    setError(null);
    setConflictError(null);

    planningApi
      .addCourseToPlan(activePlan.id, {
        course: courseId,
        planned_term: termId,
        term_index: termIndex,
      })
      .then(() => {
        // Refresh active plan
        return planningApi.fetchPlan(activePlan.id);
      })
      .then((refreshed) => {
        setActivePlan(refreshed);
        runSimulation(refreshed.id);
      })
      .catch((err) => {
        if (err.status === 409) {
          setConflictError('Conflict: This plan was modified in another session. Reloading latest plan...');
          loadPlans(selectedRecordId, activePlan.id, true);
        } else {
          setError(err.message || 'Failed to add course to plan.');
        }
      })
      .finally(() => {
        setIsMutating(false);
      });
  };

  // 6. Remove Course from Plan
  const handleRemoveCourse = (itemId: string) => {
    if (!activePlan || isMutating) return;

    setIsMutating(true);
    setError(null);
    setConflictError(null);

    planningApi
      .removeCourseFromPlan(activePlan.id, itemId)
      .then(() => {
        return planningApi.fetchPlan(activePlan.id);
      })
      .then((refreshed) => {
        setActivePlan(refreshed);
        runSimulation(refreshed.id);
      })
      .catch((err) => {
        if (err.status === 409) {
          setConflictError('Conflict: This plan was modified elsewhere. Reloading latest version...');
          loadPlans(selectedRecordId, activePlan.id, true);
        } else {
          setError(err.message || 'Failed to remove course from plan.');
        }
      })
      .finally(() => {
        setIsMutating(false);
      });
  };

  // 7. Move Course between terms
  const handleMoveCourse = (itemId: string, targetTermId: string, targetTermIndex: number) => {
    if (!activePlan || isMutating) return;

    setIsMutating(true);
    setError(null);
    setConflictError(null);

    planningApi
      .moveCourseInPlan(activePlan.id, itemId, {
        target_term: targetTermId,
        target_term_index: targetTermIndex,
      })
      .then(() => {
        return planningApi.fetchPlan(activePlan.id);
      })
      .then((refreshed) => {
        setActivePlan(refreshed);
        runSimulation(refreshed.id);
      })
      .catch((err) => {
        if (err.status === 409) {
          setConflictError('Conflict: This plan was modified elsewhere. Reloading latest version...');
          loadPlans(selectedRecordId, activePlan.id, true);
        } else {
          setError(err.message || 'Failed to move course in plan.');
        }
      })
      .finally(() => {
        setIsMutating(false);
      });
  };

  // 8. Handle Drop (supports moving existing item or adding new catalog course)
  const handleDropCourse = (
    payload: { itemId?: string; courseId?: string; fromTermId?: string },
    targetTermId: string,
    targetTermIndex: number
  ) => {
    if (payload.itemId) {
      if (payload.fromTermId && String(payload.fromTermId) === String(targetTermId)) {
        return;
      }
      handleMoveCourse(payload.itemId, targetTermId, targetTermIndex);
    } else if (payload.courseId) {
      handleAddCourse(payload.courseId, targetTermId, targetTermIndex);
    }
  };

  // 9. Submit Plan for Advisor Review
  const handleConfirmSubmit = () => {
    if (!activePlan) return;

    setLoading(true);
    planningApi
      .submitPlan(activePlan.id, submissionNote)
      .then(() => {
        setSubmitDialogOpen(false);
        setSubmissionNote('');
        return planningApi.fetchPlan(activePlan.id);
      })
      .then((refreshed) => {
        setActivePlan(refreshed);
        runSimulation(refreshed.id);
      })
      .catch((err) => {
        setError(err.message || 'Failed to submit plan snapshot.');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const mentorDecisionsByCode = useMemo(() => {
    const map: Record<string, SessionSubjectDecision> = {};
    const completed = advisingSessions
      .filter((s) => s.status === 'COMPLETED' && Array.isArray(s.subject_decisions))
      .sort(
        (a, b) =>
          new Date(b.completed_at || b.updated_at).getTime() -
          new Date(a.completed_at || a.updated_at).getTime()
      );
    for (const s of completed) {
      for (const dec of s.subject_decisions) {
        const key = String(dec.course_code || '').toUpperCase();
        if (key && !map[key]) {
          map[key] = dec;
        }
      }
    }
    return map;
  }, [advisingSessions]);

  const isPlanLockedForStudent =
    Boolean(activePlan) &&
    ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(activePlan!.status) &&
    !isModerator &&
    !isMentor;

  const editableDraftPlan = plans.find(
    (p) => p.status === 'DRAFT' || p.status === 'RETURNED'
  );

  const plannedCourseCodes = new Set(
    (activePlan?.items || []).map((it) => it.course_code)
  );

  const filteredStudentRecords = studentRecords.filter((r) => {
    if (!studentFilterQuery.trim()) return true;
    const q = studentFilterQuery.toLowerCase();
    const regNo = (r.student_registration_number || `STU-2026-${r.id}`).toLowerCase();
    const sName = `${r.student_preferred_name || ''} ${r.student_first_name || ''} ${r.student_last_name || ''} ${r.student_username}`.toLowerCase();
    return regNo.includes(q) || sName.includes(q) || r.programme_code.toLowerCase().includes(q);
  });

  const activeStudentRecord = studentRecords.find(
    (r) => String(r.id) === String(selectedRecordId)
  );

  return (
    <div className={styles.pageContainer} data-testid="degree-planner-page">
      {/* Page Header */}
      <header className={styles.pageHeader}>
        <div>
          <span className={styles.preTitle}>Multi-Semester Degree Planning</span>
          <h1 className={styles.title}>Academic Degree Planner</h1>
          <p className={styles.subtitle}>
            Simulate term schedules, verify prerequisite chains, and model what-if scenarios.
          </p>
        </div>

        <div className={styles.headerControls}>
          {studentRecords.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <SectionSearchBar
                value={studentFilterQuery}
                onChange={(val) => {
                  setStudentFilterQuery(val);
                  const matched = studentRecords.find((r) => {
                    const q = val.toLowerCase();
                    const regNo = (r.student_registration_number || `STU-2026-${r.id}`).toLowerCase();
                    const sName = `${r.student_preferred_name || ''} ${r.student_first_name || ''} ${r.student_last_name || ''} ${r.student_username}`.toLowerCase();
                    return regNo.includes(q) || sName.includes(q);
                  });
                  if (matched && String(matched.id) !== String(selectedRecordId)) {
                    setSelectedRecordId(String(matched.id));
                  }
                }}
                placeholder="Filter advisees by Reg No, Name..."
                badgeCount={filteredStudentRecords.length}
              />
              <select
                className={styles.selectInput}
                value={selectedRecordId}
                onChange={(e) => setSelectedRecordId(e.target.value)}
                aria-label="Select student record"
                data-testid="student-record-select"
              >
                {filteredStudentRecords.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.student_username} [{r.student_registration_number || `STU-2026-${r.id}`}] ({r.programme_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {plans.length > 0 && (
            <select
              className={styles.selectInput}
              value={activePlan?.id ?? ''}
              onChange={(e) => {
                const p = plans.find((pl) => pl.id === e.target.value);
                if (p) {
                  setLoading(true);
                  planningApi
                    .fetchPlan(p.id)
                    .then(setActivePlan)
                    .catch((err) => setError(err.message || 'Failed to fetch plan detail.'))
                    .finally(() => setLoading(false));
                }
              }}
              aria-label="Select active plan"
              data-testid="plan-select"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.is_primary ? '(Primary)' : ''}
                </option>
              ))}
            </select>
          )}

          {activeStudentRecord && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.82rem',
                fontWeight: 600,
                letterSpacing: '0.04em',
                background: 'rgba(99, 102, 241, 0.12)',
                color: '#6366f1',
                border: '1px solid rgba(99, 102, 241, 0.25)',
              }}
              title="Active Student Registration ID"
            >
              🆔 {activeStudentRecord.student_registration_number || `STU-2026-${activeStudentRecord.id}`}
            </span>
          )}

          {activePlan && (
            <span
              className={`${styles.planStatusBadge} ${
                activePlan.status === 'SUBMITTED' ? styles.statusSubmitted : styles.statusDraft
              }`}
              data-testid="plan-status-badge"
            >
              {activePlan.status}
            </span>
          )}

          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handleCreatePlan}
            data-testid="create-plan-btn"
          >
            + New Plan
          </button>

          {canEditOrDeletePlan && activePlan && (
            <>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ background: 'var(--color-surface-pure)', color: 'var(--color-slate-700)', border: '1px solid #CBD5E1' }}
                onClick={openEditPlanDialog}
                data-testid="edit-plan-btn"
              >
                Edit Plan
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FCA5A5' }}
                onClick={handleDeletePlan}
                data-testid="delete-plan-btn"
              >
                Delete Plan
              </button>
            </>
          )}
        </div>
      </header>

      {/* Conflict / Error Banner */}
      {conflictError && (
        <div className={styles.conflictAlert} data-testid="concurrency-conflict-alert">
          <span>⚠️ {conflictError}</span>
        </div>
      )}

      {/* Advisor Feedback & Revision Banners */}
      {activePlan?.status === 'RETURNED' && (
        <div
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3) var(--space-4)',
            color: '#b45309',
            fontSize: 'var(--font-size-sm)',
          }}
          data-testid="returned-revision-banner"
        >
          <span>
            <strong>Action Required:</strong> Your degree plan was returned by your academic advisor
            for revision. Please update your semester course loads and submit an updated plan.
          </span>
        </div>
      )}

      {activePlan?.status === 'APPROVED' && (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3) var(--space-4)',
            color: '#065f46',
            fontSize: 'var(--font-size-sm)',
          }}
          data-testid="approved-plan-banner"
        >
          <span>
            <strong>Official Approval:</strong> This academic plan has been reviewed and officially
            approved by your academic advisor.
          </span>
        </div>
      )}


      {error && (
        <div
          style={{
            background: 'var(--color-status-danger-bg)',
            color: 'var(--color-status-danger-text)',
            padding: 'var(--space-3) var(--space-4)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-sm)',
          }}
          data-testid="planner-error-banner"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 'var(--space-12)' }}>
          Loading degree planning workspace...
        </div>
      ) : !activePlan ? (
        <div
          style={{
            background: 'var(--color-surface-pure)',
            border: 'var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: 'var(--space-12)',
            textAlign: 'center',
          }}
          data-testid="empty-planner-state"
        >
          <h2 style={{ fontFamily: 'var(--font-family-serif)', marginBottom: 'var(--space-2)' }}>
            No Degree Plans Created Yet
          </h2>
          <p style={{ color: 'var(--color-slate-500)', marginBottom: 'var(--space-4)' }}>
            Create your first multi-semester degree plan to start modeling course schedules.
          </p>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={handleCreatePlan}
            data-testid="create-first-plan-btn"
          >
            Create Multi-Semester Plan
          </button>
        </div>
      ) : (
        <>
          {/* Simulation & Validation Banner */}
          <PlanSimulationPanel
            simulation={simulation}
            planStatus={activePlan.status}
            isSimulating={isSimulating}
            onSimulate={() => runSimulation(activePlan.id)}
            onSubmitPlan={() => setSubmitDialogOpen(true)}
            onOpenWhatIf={() => setWhatIfModalOpen(true)}
            onOpenVersions={() => setDiffModalOpen(true)}
            isReadOnly={isPlanLockedForStudent}
          />

          {/* Planner Two-Column Grid & Course Drawer */}
          {isPlanLockedForStudent && (
            <div
              style={{
                background: '#EFF6FF',
                border: '1px solid #93C5FD',
                borderRadius: 'var(--radius-md)',
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
              }}
              data-testid="locked-plan-draft-banner"
            >
              <div style={{ fontSize: '0.86rem', color: '#1E3A8A' }}>
                <strong>Plan Status ({activePlan.status}):</strong> Submitted/approved plan snapshots are
                read-only.{' '}
                {editableDraftPlan
                  ? 'Switch to your editable Draft plan or create a new editable copy to drag and select subjects.'
                  : 'Create an editable draft copy to select, drag, or rearrange subjects.'}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {editableDraftPlan && (
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    style={{ background: '#ffffff', color: '#1E40AF', borderColor: '#93C5FD' }}
                    onClick={() => {
                      setLoading(true);
                      planningApi
                        .fetchPlan(editableDraftPlan.id)
                        .then(setActivePlan)
                        .finally(() => setLoading(false));
                    }}
                  >
                    Switch to {editableDraftPlan.name}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={isMutating}
                  onClick={handleCreateEditableDraftCopy}
                  data-testid="create-editable-draft-btn"
                >
                  {isMutating ? 'Creating Draft...' : 'Create Editable Draft Copy'}
                </button>
              </div>
            </div>
          )}

          {mentorGuidance.length > 0 && (
            <div
              style={{
                background: '#F0FDFA',
                border: '1px solid #99F6E4',
                borderRadius: 'var(--radius-md)',
                padding: '12px 16px',
                fontSize: '0.84rem',
                color: '#134E4A',
              }}
              data-testid="planner-mentor-guidance-banner"
            >
              <strong>Latest Mentor Course Guidance ({mentorGuidance[0].mentor_name}):</strong>{' '}
              {mentorGuidance[0].title} — {mentorGuidance[0].guidance_notes}
              {mentorGuidance[0].recommended_courses?.length > 0 && (
                <span>
                  {' '}
                  | Recommended:{' '}
                  {mentorGuidance[0].recommended_courses.map((c) => c.course_code).join(', ')}
                </span>
              )}
            </div>
          )}

          <div className={styles.workspaceLayout}>
            <div className={styles.plannerGridSection}>
              <SemesterColumnGrid
                terms={academicTerms}
                items={activePlan.items || []}
                simulationReport={simulation}
                onRemoveCourse={handleRemoveCourse}
                onMoveCourse={handleMoveCourse}
                onDropCourse={handleDropCourse}
                getActiveDragPayload={() => activeDragPayloadRef.current}
                onDragPayloadStart={(payload) => {
                  activeDragPayloadRef.current = payload;
                }}
                onDragPayloadEnd={() => {
                  activeDragPayloadRef.current = null;
                }}
                mentorDecisionsByCode={mentorDecisionsByCode}
                isReadOnly={isPlanLockedForStudent}
              />
            </div>

            <CourseCatalogDrawer
              courses={catalogCourses}
              plannedCourseCodes={plannedCourseCodes}
              terms={academicTerms}
              curriculumCourseIds={curriculumCourseIds}
              onAddCourse={handleAddCourse}
              onDragPayloadStart={(payload) => {
                activeDragPayloadRef.current = payload;
              }}
              onDragPayloadEnd={() => {
                activeDragPayloadRef.current = null;
              }}
              isReadOnly={isPlanLockedForStudent}
            />
          </div>
        </>
      )}

      {/* Snapshot Version History & Diff Modal */}
      {activePlan && (
        <PlanVersionDiffModal
          planId={activePlan.id}
          isOpen={diffModalOpen}
          onClose={() => setDiffModalOpen(false)}
        />
      )}

      {/* What-If Scenario Simulation Modal */}
      {selectedRecordId && (
        <WhatIfModal
          studentRecordId={selectedRecordId}
          planId={activePlan?.id}
          isOpen={whatIfModalOpen}
          onClose={() => setWhatIfModalOpen(false)}
        />
      )}

      {/* Submission Confirmation Dialog */}
      {submitDialogOpen && (
        <div
          className={styles.submitDialogBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-dialog-title"
          data-testid="submit-plan-dialog"
        >
          <div className={styles.submitDialogContent}>
            <h2
              id="submit-dialog-title"
              style={{
                fontFamily: 'var(--font-family-serif)',
                fontSize: 'var(--font-size-lg)',
                margin: 0,
              }}
            >
              Submit Plan for Advisor Review
            </h2>
            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-slate-500)', margin: 0 }}>
              Freezes an immutable snapshot (PlanVersion) of your plan for formal faculty review.
            </p>

            <div>
              <label
                htmlFor="submission-note-input"
                style={{
                  display: 'block',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                  marginBottom: 'var(--space-1)',
                }}
              >
                Advisor Submission Note (Optional):
              </label>
              <textarea
                id="submission-note-input"
                className={styles.textareaInput}
                placeholder="E.g. Requesting approval for senior capstone prerequisites..."
                value={submissionNote}
                onChange={(e) => setSubmissionNote(e.target.value)}
                data-testid="submission-note-input"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ background: 'var(--color-surface-pure)', color: 'var(--color-slate-700)' }}
                onClick={() => setSubmitDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={handleConfirmSubmit}
                data-testid="confirm-submit-plan-btn"
              >
                Confirm & Submit Snapshot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Plan Dialog */}
      {createPlanDialogOpen && (
        <div
          className={styles.submitDialogBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-plan-dialog-title"
          data-testid="create-plan-dialog"
        >
          <form onSubmit={handleConfirmCreatePlan} className={styles.submitDialogContent}>
            <h2
              id="create-plan-dialog-title"
              style={{
                fontFamily: 'var(--font-family-serif)',
                fontSize: 'var(--font-size-lg)',
                margin: 0,
              }}
            >
              Create New Degree Plan
            </h2>
            <div>
              <label
                htmlFor="create-plan-name-input"
                style={{
                  display: 'block',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                  marginBottom: 'var(--space-1)',
                }}
              >
                Plan Name
              </label>
              <input
                id="create-plan-name-input"
                type="text"
                value={createPlanName}
                onChange={(e) => setCreatePlanName(e.target.value)}
                required
                style={{ width: '100%', padding: '0.5rem', border: '1px solid #CBD5E1', borderRadius: '6px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ background: 'var(--color-surface-pure)', color: 'var(--color-slate-700)' }}
                onClick={() => setCreatePlanDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.btnPrimary}
                data-testid="confirm-create-plan-btn"
              >
                Create Plan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Plan Dialog */}
      {editPlanDialogOpen && activePlan && (
        <div
          className={styles.submitDialogBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-plan-dialog-title"
          data-testid="edit-plan-dialog"
        >
          <form onSubmit={handleConfirmEditPlan} className={styles.submitDialogContent}>
            <h2
              id="edit-plan-dialog-title"
              style={{
                fontFamily: 'var(--font-family-serif)',
                fontSize: 'var(--font-size-lg)',
                margin: 0,
              }}
            >
              Edit Degree Plan
            </h2>
            <div>
              <label
                htmlFor="edit-plan-name-input"
                style={{
                  display: 'block',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                  marginBottom: 'var(--space-1)',
                }}
              >
                Plan Name
              </label>
              <input
                id="edit-plan-name-input"
                type="text"
                value={editPlanName}
                onChange={(e) => setEditPlanName(e.target.value)}
                required
                style={{ width: '100%', padding: '0.5rem', border: '1px solid #CBD5E1', borderRadius: '6px' }}
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--font-size-sm)' }}>
              <input
                type="checkbox"
                checked={editPlanPrimary}
                onChange={(e) => setEditPlanPrimary(e.target.checked)}
              />
              Set as Primary Plan
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)' }}>
              <button
                type="button"
                className={styles.btnPrimary}
                style={{ background: 'var(--color-surface-pure)', color: 'var(--color-slate-700)' }}
                onClick={() => setEditPlanDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.btnPrimary}
                data-testid="confirm-edit-plan-btn"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
