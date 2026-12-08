import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Mail,
  Phone,
  Users,
} from 'lucide-react';
import { Badge, Skeleton } from '../index';
import {
  GovernanceUserDetailResponse,
  GovernanceUserItem,
} from '../../types';

const getGradeBadgeVariant = (
  status: string,
  grade: string
): 'success' | 'info' | 'warning' | 'danger' | 'neutral' => {
  const g = (grade || '').toUpperCase();
  if (status === 'FAILED' || status === 'WITHDRAWN' || g === 'F' || g === 'W') {
    return 'danger';
  }
  if (status === 'IN_PROGRESS' || g === 'IP') {
    return 'info';
  }
  if (g === 'D' || g === 'D+') {
    return 'warning';
  }
  if (status === 'COMPLETED') {
    return 'success';
  }
  return 'neutral';
};

const getRiskBadgeVariant = (
  risk?: string | null
): 'success' | 'info' | 'warning' | 'danger' | 'neutral' => {
  switch ((risk || '').toUpperCase()) {
    case 'CRITICAL':
    case 'HIGH':
      return 'danger';
    case 'MEDIUM':
      return 'warning';
    case 'LOW':
      return 'success';
    default:
      return 'neutral';
  }
};

interface AdminMonitoringChartsProps {
  students: GovernanceUserItem[];
  faculty: GovernanceUserItem[];
}

export const AdminMonitoringCharts: React.FC<AdminMonitoringChartsProps> = ({
  students,
  faculty,
}) => {
  const totalStudents = students.length;
  const honorsCount = students.filter((s) => (s.cgpa ?? 0) >= 8.5).length;
  const goodCount = students.filter(
    (s) => (s.cgpa ?? 0) >= 6.5 && (s.cgpa ?? 0) < 8.5
  ).length;
  const watchCount = students.filter(
    (s) => s.cgpa !== null && s.cgpa < 6.5
  ).length;
  const avgCgpa =
    totalStudents > 0
      ? students.reduce((acc, s) => acc + (s.cgpa ?? 0), 0) / totalStudents
      : 0;

  const backlogStudentsCount = students.filter(
    (s) => (s.backlogs_count ?? 0) > 0
  ).length;
  const clearStudentsCount = totalStudents - backlogStudentsCount;
  const totalActiveBacklogs = students.reduce(
    (acc, s) => acc + (s.backlogs_count ?? 0),
    0
  );

  const riskCounts = {
    LOW: students.filter((s) => (s.overall_risk_level || '').toUpperCase() === 'LOW').length,
    MEDIUM: students.filter((s) => (s.overall_risk_level || '').toUpperCase() === 'MEDIUM').length,
    HIGH: students.filter((s) => (s.overall_risk_level || '').toUpperCase() === 'HIGH').length,
    CRITICAL: students.filter((s) => (s.overall_risk_level || '').toUpperCase() === 'CRITICAL').length,
  };

  const pct = (count: number, denom: number) =>
    denom > 0 ? Math.round((count / denom) * 100) : 0;

  return (
    <section
      aria-label="Institutional monitoring charts"
      data-testid="admin-monitoring-charts"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
        gap: '16px',
        marginBottom: '20px',
      }}
    >
      {/* Chart 1: Student CGPA & Standing Distribution */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '0.92rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BarChart3 size={16} color="#0E7490" />
            Student CGPA Distribution
          </h3>
          <Badge variant="info" size="sm">Avg {avgCgpa.toFixed(2)} / 10</Badge>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
          {[
            { label: 'Honors (>= 8.50)', count: honorsCount, color: '#059669' },
            { label: 'Good Standing (6.50 - 8.49)', count: goodCount, color: '#0284C7' },
            { label: 'At-Risk (< 6.50)', count: watchCount, color: '#DC2626' },
          ].map((band) => (
            <div key={band.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#334155' }}>
                <span>{band.label}</span>
                <strong>{band.count} ({pct(band.count, totalStudents)}%)</strong>
              </div>
              <div style={{ height: '8px', borderRadius: '999px', backgroundColor: '#F1F5F9', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${pct(band.count, totalStudents)}%`,
                    height: '100%',
                    backgroundColor: band.color,
                    borderRadius: '999px',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Chart 2: Backlogs & Risk Monitoring */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '0.92rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertTriangle size={16} color={totalActiveBacklogs > 0 ? '#D97706' : '#059669'} />
            Backlog &amp; Risk Breakdown
          </h3>
          <Badge variant={totalActiveBacklogs > 0 ? 'warning' : 'success'} size="sm">
            {totalActiveBacklogs} active backlogs
          </Badge>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#334155' }}>
              <span>Clear Standing vs Backlog Students</span>
              <strong>{clearStudentsCount} clear / {backlogStudentsCount} flagged</strong>
            </div>
            <div style={{ height: '10px', borderRadius: '999px', backgroundColor: '#FEE2E2', overflow: 'hidden', display: 'flex' }}>
              <div
                style={{
                  width: `${pct(clearStudentsCount, totalStudents)}%`,
                  height: '100%',
                  backgroundColor: '#10B981',
                }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginTop: '4px' }}>
            {(
              [
                ['LOW', riskCounts.LOW, '#ECFDF5', '#065F46'],
                ['MEDIUM', riskCounts.MEDIUM, '#FFFBEB', '#92400E'],
                ['HIGH', riskCounts.HIGH, '#FFF7ED', '#9A3412'],
                ['CRITICAL', riskCounts.CRITICAL, '#FEF2F2', '#991B1B'],
              ] as const
            ).map(([label, count, bg, fg]) => (
              <div
                key={label}
                style={{
                  backgroundColor: bg,
                  color: fg,
                  borderRadius: '6px',
                  padding: '6px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: '0.68rem', fontWeight: 700 }}>{label}</div>
                <div style={{ fontSize: '1rem', fontWeight: 700 }}>{count}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Chart 3: Faculty Capacity & Supervisee Load */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '0.92rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Users size={16} color="#0E7490" />
            Faculty Mentor Load (Max 10)
          </h3>
          <Badge variant="neutral" size="sm">{faculty.length} faculty</Badge>
        </div>

        {faculty.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748B' }}>
            No faculty records matching filter.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.79rem', maxHeight: '140px', overflowY: 'auto' }}>
            {faculty.map((f) => {
              const name = `${f.first_name} ${f.last_name}`.trim() || f.username;
              const loadPct = Math.min(100, pct(f.assigned_students_count, f.mentor_capacity_max || 10));
              const barColor =
                f.assigned_students_count >= 10
                  ? '#DC2626'
                  : f.assigned_students_count >= 7
                    ? '#D97706'
                    : '#0E7490';
              return (
                <div key={f.membership_id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px', color: '#334155' }}>
                    <span>
                      {name} <span style={{ color: '#64748B' }}>({f.role})</span>
                    </span>
                    <strong>
                      {f.assigned_students_count}/{f.mentor_capacity_max} · {f.reviewed_plans_count} reviews
                    </strong>
                  </div>
                  <div style={{ height: '7px', borderRadius: '999px', backgroundColor: '#F1F5F9', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${loadPct}%`,
                        height: '100%',
                        backgroundColor: barColor,
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

interface AdminStudentDataListProps {
  selectedSummary: GovernanceUserItem;
  detail: GovernanceUserDetailResponse | null;
  isLoading: boolean;
  detailError: string | null;
}

export const AdminStudentDetailPanel: React.FC<AdminStudentDataListProps> = ({
  selectedSummary,
  detail,
  isLoading,
  detailError,
}) => {
  const activeUser = detail || selectedSummary;
  const fullName =
    `${activeUser.first_name} ${activeUser.last_name}`.trim() || activeUser.username;
  const studentDetail = detail?.student_detail || null;
  const result = studentDetail?.result;
  const backlogs = studentDetail?.backlogs || [];
  const transcript = studentDetail?.courses.transcript || [];
  const planned = studentDetail?.courses.planned || [];
  const transfers = studentDetail?.courses.transfer_credits || [];
  const exemptions = studentDetail?.courses.exemptions || [];

  const displayCgpa = result ? result.cgpa : activeUser.cgpa ?? 0;
  const displayEarnedCredits = result
    ? result.earned_credits
    : activeUser.earned_credits ?? 0;
  const displayRequiredCredits = result ? result.required_credits : 120;
  const displayBacklogsCount = result
    ? result.backlogs_count
    : activeUser.backlogs_count ?? 0;
  const displayRisk = result
    ? result.overall_risk_level
    : activeUser.overall_risk_level;

  return (
    <section
      aria-label={`Student academic data for ${fullName}`}
      data-testid="admin-student-detail-panel"
      style={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      {/* Compact Read-Only Identity & Result Strip */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '10px',
          borderBottom: '1px solid #E2E8F0',
          paddingBottom: '12px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <GraduationCap size={18} color="#0E7490" />
            <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0F172A' }}>{fullName}</h3>
            <Badge variant="info" size="sm">{activeUser.registration_number}</Badge>
            <Badge variant={activeUser.is_active ? 'success' : 'danger'} size="sm">
              {activeUser.is_active ? 'Active' : 'Revoked'}
            </Badge>
            {displayRisk && (
              <Badge variant={getRiskBadgeVariant(displayRisk)} size="sm">
                Risk: {displayRisk}
              </Badge>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '4px', fontSize: '0.82rem', color: '#475569' }}>
            <span>@{activeUser.username}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Mail size={12} /> {activeUser.email}
            </span>
            {activeUser.phone_number && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Phone size={12} /> {activeUser.phone_number}
              </span>
            )}
            <span>
              <strong>Programme:</strong> {result?.programme_name || activeUser.programme_name || 'Unenrolled'}{' '}
              {(result?.programme_code || activeUser.programme_code) &&
                `(${result?.programme_code || activeUser.programme_code})`}
            </span>
            <span>
              <strong>Mentor:</strong> {activeUser.assigned_mentor?.mentor_name || 'Unassigned'}
            </span>
          </div>
        </div>

        {/* Result Summary Numbers */}
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
          <div>
            <span style={{ color: '#64748B', display: 'block', fontSize: '0.72rem' }}>RESULT CGPA</span>
            <strong style={{ fontSize: '1rem', color: '#0F172A' }}>{displayCgpa.toFixed(2)} / 10.0</strong>
          </div>
          <div>
            <span style={{ color: '#64748B', display: 'block', fontSize: '0.72rem' }}>CREDITS</span>
            <strong style={{ fontSize: '1rem', color: '#0F172A' }}>
              {displayEarnedCredits.toFixed(1)} / {displayRequiredCredits.toFixed(0)} cr
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748B', display: 'block', fontSize: '0.72rem' }}>BACKLOGS</span>
            <strong style={{ fontSize: '1rem', color: displayBacklogsCount > 0 ? '#DC2626' : '#15803D' }}>
              {displayBacklogsCount}
            </strong>
          </div>
        </div>
      </div>

      {detailError && (
        <div role="alert" style={{ padding: '8px 12px', borderRadius: '6px', backgroundColor: '#FEF2F2', color: '#991B1B', fontSize: '0.82rem' }}>
          {detailError}
        </div>
      )}

      {isLoading && !studentDetail ? (
        <Skeleton height="180px" />
      ) : !studentDetail ? (
        <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748B' }}>
          No academic record or transcript courses found for this student account.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Backlogs Data List */}
          <div data-testid="student-backlogs-section">
            <h4 style={{ margin: '0 0 6px 0', fontSize: '0.88rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertTriangle size={15} color={backlogs.length > 0 ? '#DC2626' : '#16A34A'} />
              Backlogs List ({backlogs.length})
            </h4>
            {backlogs.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 12px', borderRadius: '6px', backgroundColor: '#F0FDF4', color: '#166534', fontSize: '0.82rem' }}>
                <CheckCircle2 size={15} />
                <span>0 active backlogs</span>
              </div>
            ) : (
              <div style={{ overflowX: 'auto', border: '1px solid #FECACA', borderRadius: '6px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#FEF2F2', textAlign: 'left', color: '#7F1D1D' }}>
                      <th style={{ padding: '7px 10px' }}>Course</th>
                      <th style={{ padding: '7px 10px' }}>Term</th>
                      <th style={{ padding: '7px 10px' }}>Grade</th>
                      <th style={{ padding: '7px 10px' }}>Reason</th>
                      <th style={{ padding: '7px 10px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backlogs.map((bl) => (
                      <tr key={bl.id} style={{ borderTop: '1px solid #FEE2E2' }}>
                        <td style={{ padding: '7px 10px', fontWeight: 600 }}>
                          {bl.course_code} — {bl.course_title}
                        </td>
                        <td style={{ padding: '7px 10px' }}>{bl.term_code || '—'}</td>
                        <td style={{ padding: '7px 10px' }}>
                          <Badge variant={getGradeBadgeVariant(bl.status, bl.grade)} size="sm">{bl.grade}</Badge>
                        </td>
                        <td style={{ padding: '7px 10px', color: '#475569' }}>{bl.reason}</td>
                        <td style={{ padding: '7px 10px' }}>
                          <Badge variant={bl.retaking_term ? 'warning' : 'danger'} size="sm">{bl.retake_status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Courses Flat Monitoring List */}
          <div data-testid="student-courses-section">
            <h4 style={{ margin: '0 0 6px 0', fontSize: '0.88rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={15} color="#0E7490" />
              Courses List ({transcript.length} Transcript · {planned.length} Planned · {transfers.length + exemptions.length} Transfer/Exempt)
            </h4>
            {transcript.length === 0 && planned.length === 0 && transfers.length === 0 && exemptions.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>No courses recorded.</p>
            ) : (
              <div style={{ overflowX: 'auto', maxHeight: '280px', border: '1px solid #E2E8F0', borderRadius: '6px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.81rem' }}>
                  <thead style={{ position: 'sticky', top: 0, backgroundColor: '#F8FAFC', zIndex: 1 }}>
                    <tr style={{ textAlign: 'left', color: '#334155', borderBottom: '1px solid #E2E8F0' }}>
                      <th style={{ padding: '7px 10px' }}>Term</th>
                      <th style={{ padding: '7px 10px' }}>Course</th>
                      <th style={{ padding: '7px 10px' }}>Grade</th>
                      <th style={{ padding: '7px 10px' }}>Credits</th>
                      <th style={{ padding: '7px 10px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transcript.map((c) => (
                      <tr key={c.id} style={{ borderTop: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '6px 10px', fontWeight: 500 }}>{c.term_code}</td>
                        <td style={{ padding: '6px 10px' }}>
                          <strong>{c.course_code}</strong> — {c.course_title}
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <Badge variant={getGradeBadgeVariant(c.status, c.grade)} size="sm">{c.grade}</Badge>
                        </td>
                        <td style={{ padding: '6px 10px' }}>{c.credits_earned.toFixed(1)} / {c.credits_attempted.toFixed(1)}</td>
                        <td style={{ padding: '6px 10px' }}>{c.status}</td>
                      </tr>
                    ))}
                    {planned.map((p) => (
                      <tr key={`plan-${p.id}`} style={{ borderTop: '1px solid #F1F5F9', backgroundColor: '#F8FAFC' }}>
                        <td style={{ padding: '6px 10px', color: '#64748B' }}>{p.term_code || `Term ${p.term_index}`}</td>
                        <td style={{ padding: '6px 10px' }}>
                          <strong>{p.course_code}</strong> — {p.course_title}
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <Badge variant="neutral" size="sm">PLANNED</Badge>
                        </td>
                        <td style={{ padding: '6px 10px' }}>{p.credits.toFixed(1)}</td>
                        <td style={{ padding: '6px 10px', color: '#64748B' }}>Planned</td>
                      </tr>
                    ))}
                    {transfers.map((tc) => (
                      <tr key={`tc-${tc.id}`} style={{ borderTop: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '6px 10px', color: '#64748B' }}>Transfer</td>
                        <td style={{ padding: '6px 10px' }}>
                          <strong>{tc.course_code}</strong> — {tc.course_title} ({tc.source_institution})
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <Badge variant="success" size="sm">{tc.grade}</Badge>
                        </td>
                        <td style={{ padding: '6px 10px' }}>{tc.credits.toFixed(1)}</td>
                        <td style={{ padding: '6px 10px' }}>Transfer Credit</td>
                      </tr>
                    ))}
                    {exemptions.map((ex) => (
                      <tr key={`ex-${ex.id}`} style={{ borderTop: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '6px 10px', color: '#64748B' }}>Exempt</td>
                        <td style={{ padding: '6px 10px' }}>
                          <strong>{ex.course_code}</strong> — {ex.course_title}
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <Badge variant="info" size="sm">EX</Badge>
                        </td>
                        <td style={{ padding: '6px 10px' }}>—</td>
                        <td style={{ padding: '6px 10px' }}>Exemption</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

interface AdminFacultyDataListProps {
  selectedSummary: GovernanceUserItem;
  detail: GovernanceUserDetailResponse | null;
  isLoading: boolean;
  detailError: string | null;
}

export const AdminFacultyDetailPanel: React.FC<AdminFacultyDataListProps> = ({
  selectedSummary,
  detail,
  isLoading,
  detailError,
}) => {
  const activeFaculty = detail || selectedSummary;
  const fullName =
    `${activeFaculty.first_name} ${activeFaculty.last_name}`.trim() ||
    activeFaculty.username;
  const facultyDetail = detail?.faculty_detail || null;
  const assignedStudents =
    facultyDetail?.assigned_students || activeFaculty.assigned_students || [];

  return (
    <section
      aria-label={`Faculty monitoring data for ${fullName}`}
      data-testid="admin-faculty-detail-panel"
      style={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '10px',
        padding: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '10px',
          borderBottom: '1px solid #E2E8F0',
          paddingBottom: '12px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Users size={18} color="#0E7490" />
            <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0F172A' }}>{fullName}</h3>
            <Badge variant={activeFaculty.role === 'HOD' ? 'info' : 'teal'} size="sm">
              {activeFaculty.role}
            </Badge>
            <Badge variant="neutral" size="sm">{activeFaculty.registration_number}</Badge>
            <Badge variant={activeFaculty.is_active ? 'success' : 'danger'} size="sm">
              {activeFaculty.is_active ? 'Verified' : 'Revoked'}
            </Badge>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '4px', fontSize: '0.82rem', color: '#475569' }}>
            <span>@{activeFaculty.username}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Mail size={12} /> {activeFaculty.email}
            </span>
            {activeFaculty.phone_number && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Phone size={12} /> {activeFaculty.phone_number}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '14px', fontSize: '0.84rem' }}>
          <div>
            <span style={{ color: '#64748B', display: 'block', fontSize: '0.72rem' }}>STUDENTS ASSIGNED</span>
            <strong style={{ color: '#0F172A' }}>
              {assignedStudents.length} / {activeFaculty.mentor_capacity_max}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748B', display: 'block', fontSize: '0.72rem' }}>PLANS REVIEWED</span>
            <strong style={{ color: '#0F172A' }}>{activeFaculty.reviewed_plans_count}</strong>
          </div>
        </div>
      </div>

      {detailError && (
        <div role="alert" style={{ padding: '8px 12px', borderRadius: '6px', backgroundColor: '#FEF2F2', color: '#991B1B', fontSize: '0.82rem' }}>
          {detailError}
        </div>
      )}

      {/* Students Under This Faculty Member (Read-Only Monitoring List) */}
      <div data-testid="faculty-students-section">
        <h4 style={{ margin: '0 0 8px 0', fontSize: '0.88rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <GraduationCap size={15} color="#0E7490" />
          Students Under {fullName} ({assignedStudents.length})
        </h4>

        {isLoading && !facultyDetail && assignedStudents.length === 0 ? (
          <Skeleton height="120px" />
        ) : assignedStudents.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
            No students assigned under this faculty member.
          </p>
        ) : (
          <div style={{ overflowX: 'auto', border: '1px solid #E2E8F0', borderRadius: '6px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#F8FAFC', textAlign: 'left', color: '#334155', borderBottom: '1px solid #E2E8F0' }}>
                  <th style={{ padding: '7px 10px' }}>Reg ID</th>
                  <th style={{ padding: '7px 10px' }}>Student</th>
                  <th style={{ padding: '7px 10px' }}>Programme</th>
                  <th style={{ padding: '7px 10px' }}>CGPA</th>
                  <th style={{ padding: '7px 10px' }}>Credits</th>
                  <th style={{ padding: '7px 10px' }}>Backlogs</th>
                  <th style={{ padding: '7px 10px' }}>Risk</th>
                </tr>
              </thead>
              <tbody>
                {assignedStudents.map((stu) => (
                  <tr key={stu.assignment_id} style={{ borderTop: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '7px 10px', fontFamily: 'monospace' }}>{stu.registration_number || '—'}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 600 }}>
                      {stu.student_name}{' '}
                      <span style={{ color: '#64748B', fontWeight: 400 }}>@{stu.student_username}</span>
                    </td>
                    <td style={{ padding: '7px 10px' }}>{stu.programme_code || 'Unenrolled'}</td>
                    <td style={{ padding: '7px 10px', fontWeight: 600 }}>
                      {stu.cgpa !== null && stu.cgpa !== undefined ? stu.cgpa.toFixed(2) : '—'}
                    </td>
                    <td style={{ padding: '7px 10px' }}>
                      {stu.earned_credits !== null && stu.earned_credits !== undefined
                        ? `${stu.earned_credits.toFixed(1)} cr`
                        : '—'}
                    </td>
                    <td style={{ padding: '7px 10px' }}>
                      <Badge variant={(stu.backlogs_count ?? 0) > 0 ? 'danger' : 'success'} size="sm">
                        {stu.backlogs_count ?? 0}
                      </Badge>
                    </td>
                    <td style={{ padding: '7px 10px' }}>
                      {stu.overall_risk_level ? (
                        <Badge variant={getRiskBadgeVariant(stu.overall_risk_level)} size="sm">
                          {stu.overall_risk_level}
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
