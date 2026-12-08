import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus, Users, FileWarning, CheckCircle2 } from 'lucide-react';
import { authApi } from '../../api/auth';
import { advisingApi } from '../../api/advising';
import { StudentRecord } from '../../api/academicRecords';
import {
  Badge,
  Button,
  Column,
  Dialog,
  Input,
  Select,
  Table,
  ToastProps,
} from '../index';
import {
  AdvisorAssignmentItem,
  CurriculumRectificationItem,
  CurriculumRectificationStatus,
  GovernanceUserItem,
} from '../../types';
import {
  extractApiError,
  validateEmail,
  validatePersonName,
  validatePhoneNumber,
  validateRegistrationNumber,
  validateSignUpPassword,
  validateUsername,
} from '../../utils/validation';
import styles from '../../routes/DashboardPage.module.css';

interface HodGovernancePanelProps {
  institutionId?: string;
  adviseeRecords: StudentRecord[];
  onNotify: (toast: Omit<ToastProps, 'onClose' | 'id'>) => void;
}

export const HodGovernancePanel: React.FC<HodGovernancePanelProps> = ({
  institutionId,
  adviseeRecords,
  onNotify,
}) => {
  const [mentors, setMentors] = useState<GovernanceUserItem[]>([]);
  const [assignments, setAssignments] = useState<AdvisorAssignmentItem[]>([]);
  const [rectifications, setRectifications] = useState<CurriculumRectificationItem[]>([]);

  // Assign Mentor form state
  const [selectedMentorId, setSelectedMentorId] = useState('');
  const [selectedStudentRecId, setSelectedStudentRecId] = useState('');
  const [assigning, setAssigning] = useState(false);

  // Mentor CRUD dialog state
  const [isMentorDialogOpen, setIsMentorDialogOpen] = useState(false);
  const [editingMentor, setEditingMentor] = useState<GovernanceUserItem | null>(null);
  const [mUsername, setMUsername] = useState('');
  const [mFirstName, setMFirstName] = useState('');
  const [mLastName, setMLastName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mRegNo, setMRegNo] = useState('');
  const [mPassword, setMPassword] = useState('');
  const [mRole, setMRole] = useState<'MENTOR' | 'ADVISOR'>('MENTOR');
  const [mErrors, setMErrors] = useState<Record<string, string>>({});
  const [mSubmitting, setMSubmitting] = useState(false);

  // Rectification CRUD dialog state
  const [isRectDialogOpen, setIsRectDialogOpen] = useState(false);
  const [editingRect, setEditingRect] = useState<CurriculumRectificationItem | null>(null);
  const [rStudentId, setRStudentId] = useState('');
  const [rTitle, setRTitle] = useState('');
  const [rSuggestion, setRSuggestion] = useState('');
  const [rStatus, setRStatus] = useState<CurriculumRectificationStatus>('PENDING');
  const [rResNote, setRResNote] = useState('');
  const [rErrors, setRErrors] = useState<Record<string, string>>({});
  const [rSubmitting, setRSubmitting] = useState(false);

  const loadHodResources = useCallback(async () => {
    const [mList, aList, rList] = await Promise.all([
      authApi.getHodMentors().catch(() => []),
      authApi.getAdvisorAssignments().catch(() => []),
      advisingApi.fetchRectifications().catch(() => []),
    ]);
    const mentorsArr = Array.isArray(mList) ? mList : [];
    setMentors(mentorsArr);
    setAssignments(Array.isArray(aList) ? aList.filter((a) => a.is_active) : []);
    setRectifications(Array.isArray(rList) ? rList : []);

    if (mentorsArr.length > 0 && !selectedMentorId) {
      setSelectedMentorId(mentorsArr[0].membership_id);
    }
    if (adviseeRecords.length > 0) {
      if (!selectedStudentRecId) setSelectedStudentRecId(adviseeRecords[0].id);
      if (!rStudentId) setRStudentId(adviseeRecords[0].id);
    }
  }, [adviseeRecords, rStudentId, selectedMentorId, selectedStudentRecId]);

  useEffect(() => {
    loadHodResources();
  }, [loadHodResources]);

  const handleAssignMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMentorId || !selectedStudentRecId) {
      onNotify({ type: 'warning', title: 'Selection Required', message: 'Choose both a mentor and a student.' });
      return;
    }
    setAssigning(true);
    try {
      await authApi.createAdvisorAssignment({
        ...(institutionId ? { institution: institutionId } : {}),
        advisor: selectedMentorId,
        student_record: selectedStudentRecId,
        replace_existing: true,
      });
      onNotify({ type: 'success', title: 'Mentor Assigned', message: 'Student successfully paired with mentor.' });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Could not assign mentor (limit is 10 active students per mentor).');
      onNotify({ type: 'danger', title: 'Assignment Blocked', message });
    } finally {
      setAssigning(false);
    }
  };

  const handleUnassign = async (assignment: AdvisorAssignmentItem) => {
    try {
      await authApi.deleteAdvisorAssignment(assignment.id);
      onNotify({ type: 'success', title: 'Unassigned', message: `${assignment.student_name} removed from ${assignment.advisor_name}.` });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to unassign mentor.');
      onNotify({ type: 'danger', title: 'Error', message });
    }
  };

  const openCreateMentor = () => {
    setEditingMentor(null);
    setMUsername('');
    setMFirstName('');
    setMLastName('');
    setMEmail('');
    setMPhone('');
    setMRegNo('');
    setMPassword('');
    setMRole('MENTOR');
    setMErrors({});
    setIsMentorDialogOpen(true);
  };

  const openEditMentor = (mentor: GovernanceUserItem) => {
    setEditingMentor(mentor);
    setMUsername(mentor.username);
    setMFirstName(mentor.first_name);
    setMLastName(mentor.last_name);
    setMEmail(mentor.email);
    setMPhone(mentor.phone_number || '');
    setMRegNo(mentor.registration_number || '');
    setMPassword('');
    setMRole(mentor.role === 'ADVISOR' ? 'ADVISOR' : 'MENTOR');
    setMErrors({});
    setIsMentorDialogOpen(true);
  };

  const handleSaveMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const fErr = validatePersonName(mFirstName, 'First name');
    if (fErr) errs.firstName = fErr;
    const lErr = validatePersonName(mLastName, 'Last name');
    if (lErr) errs.lastName = lErr;
    const eErr = validateEmail(mEmail);
    if (eErr) errs.email = eErr;
    const pErr = validatePhoneNumber(mPhone);
    if (pErr) errs.phone = pErr;
    const rErr = validateRegistrationNumber(mRegNo);
    if (rErr) errs.regNo = rErr;
    if (!editingMentor) {
      const uErr = validateUsername(mUsername);
      if (uErr) errs.username = uErr;
      const pwErr = validateSignUpPassword(mPassword);
      if (pwErr) errs.password = pwErr;
    }
    setMErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setMSubmitting(true);
    try {
      if (editingMentor) {
        await authApi.updateHodMentor(editingMentor.membership_id, {
          first_name: mFirstName.trim(),
          last_name: mLastName.trim(),
          email: mEmail.trim(),
          phone_number: mPhone.trim(),
          registration_number: mRegNo.trim(),
          role: mRole,
        });
        onNotify({ type: 'success', title: 'Mentor Updated', message: `${editingMentor.username} updated.` });
      } else {
        await authApi.createHodMentor({
          username: mUsername.trim(),
          first_name: mFirstName.trim(),
          last_name: mLastName.trim(),
          email: mEmail.trim(),
          phone_number: mPhone.trim(),
          registration_number: mRegNo.trim(),
          password: mPassword,
          role: mRole,
          is_active: true,
        });
        onNotify({ type: 'success', title: 'Mentor Added', message: `${mUsername.trim()} created.` });
      }
      setIsMentorDialogOpen(false);
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to save mentor profile.');
      onNotify({ type: 'danger', title: 'Mentor Save Failed', message });
    } finally {
      setMSubmitting(false);
    }
  };

  const handleToggleMentorActive = async (mentor: GovernanceUserItem) => {
    try {
      await authApi.updateHodMentor(mentor.membership_id, { is_active: !mentor.is_active });
      onNotify({
        type: mentor.is_active ? 'warning' : 'success',
        title: mentor.is_active ? 'Mentor Deactivated' : 'Mentor Activated',
        message: `${mentor.username} status updated.`,
      });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to update mentor status.');
      onNotify({ type: 'danger', title: 'Error', message });
    }
  };

  const handleDeleteMentor = async (mentor: GovernanceUserItem) => {
    try {
      await authApi.deleteHodMentor(mentor.membership_id);
      onNotify({ type: 'success', title: 'Mentor Removed', message: `${mentor.username} deleted.` });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to remove mentor.');
      onNotify({ type: 'danger', title: 'Error', message });
    }
  };

  const openCreateRectification = () => {
    setEditingRect(null);
    setRStudentId(adviseeRecords[0]?.id || '');
    setRTitle('');
    setRSuggestion('');
    setRStatus('PENDING');
    setRResNote('');
    setRErrors({});
    setIsRectDialogOpen(true);
  };

  const openEditRectification = (item: CurriculumRectificationItem) => {
    setEditingRect(item);
    setRStudentId(item.student_record);
    setRTitle(item.title);
    setRSuggestion(item.suggestion);
    setRStatus(item.status);
    setRResNote(item.resolution_note || '');
    setRErrors({});
    setIsRectDialogOpen(true);
  };

  const handleSaveRectification = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!editingRect && !rStudentId) errs.student = 'Please select a student.';
    if (rTitle.trim().length < 3) errs.title = 'Title must be at least 3 characters.';
    if (rSuggestion.trim().length < 5) errs.suggestion = 'Rectification suggestion must be at least 5 characters.';
    setRErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setRSubmitting(true);
    try {
      if (editingRect) {
        await advisingApi.updateRectification(editingRect.id, {
          title: rTitle.trim(),
          suggestion: rSuggestion.trim(),
          status: rStatus,
          resolution_note: rResNote.trim(),
        });
        onNotify({ type: 'success', title: 'Rectification Updated', message: 'Suggested change saved.' });
      } else {
        await advisingApi.createRectification({
          student_record: rStudentId,
          title: rTitle.trim(),
          suggestion: rSuggestion.trim(),
        });
        onNotify({ type: 'success', title: 'Suggestion Sent', message: 'Curriculum rectification issued for student.' });
      }
      setIsRectDialogOpen(false);
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Could not save curriculum rectification.');
      onNotify({ type: 'danger', title: 'Save Failed', message });
    } finally {
      setRSubmitting(false);
    }
  };

  const handleResolveRectification = async (item: CurriculumRectificationItem) => {
    try {
      await advisingApi.updateRectification(item.id, {
        status: 'RESOLVED',
        resolution_note: item.resolution_note || 'Verified & resolved by HOD.',
      });
      onNotify({ type: 'success', title: 'Rectification Resolved', message: `${item.title} marked resolved.` });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to mark rectification resolved.');
      onNotify({ type: 'danger', title: 'Error', message });
    }
  };

  const handleDeleteRectification = async (item: CurriculumRectificationItem) => {
    try {
      await advisingApi.deleteRectification(item.id);
      onNotify({ type: 'success', title: 'Rectification Deleted', message: `${item.title} removed.` });
      await loadHodResources();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to delete rectification.');
      onNotify({ type: 'danger', title: 'Error', message });
    }
  };

  const mentorColumns: Column<GovernanceUserItem>[] = [
    {
      key: 'first_name',
      header: 'Mentor Name',
      render: (item) => `${item.first_name} ${item.last_name}`.trim() || item.username,
    },
    { key: 'email', header: 'Email' },
    { key: 'phone_number', header: 'Phone', render: (item) => item.phone_number || '—' },
    {
      key: 'assigned_students_count',
      header: 'Mentee Capacity',
      render: (item) => (
        <Badge variant={item.assigned_students_count >= 10 ? 'warning' : 'teal'} size="sm">
          {item.assigned_students_count} / {item.mentor_capacity_max} Students
        </Badge>
      ),
    },
    {
      key: 'reviewed_plans_count',
      header: 'Mentor Work (Reviews)',
      render: (item) => `${item.reviewed_plans_count} plan decisions`,
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (item) => (
        <Badge variant={item.is_active ? 'success' : 'danger'} size="sm">
          {item.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Mentor CRUD',
      align: 'right',
      render: (item) => (
        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
          <Button size="sm" variant="outline" onClick={() => openEditMentor(item)}>
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleToggleMentorActive(item)}>
            {item.is_active ? 'Deactivate' : 'Activate'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleDeleteMentor(item)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const assignmentColumns: Column<AdvisorAssignmentItem>[] = [
    { key: 'student_name', header: 'Student' },
    { key: 'student_registration_number', header: 'Student Reg ID' },
    { key: 'advisor_name', header: 'Assigned Mentor' },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (item) => (
        <Button size="sm" variant="outline" onClick={() => handleUnassign(item)}>
          Unassign
        </Button>
      ),
    },
  ];

  const rectificationColumns: Column<CurriculumRectificationItem>[] = [
    { key: 'student_name', header: 'Student' },
    { key: 'title', header: 'Suggested Change / Rectification' },
    { key: 'suggestion', header: 'Details' },
    {
      key: 'status',
      header: 'Status',
      render: (item) => (
        <Badge
          variant={
            item.status === 'RESOLVED'
              ? 'success'
              : item.status === 'ADDRESSED'
              ? 'teal'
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
      render: (item) => (
        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
          {item.status !== 'RESOLVED' && (
            <Button size="sm" variant="primary" onClick={() => handleResolveRectification(item)}>
              <CheckCircle2 size={12} /> Resolve
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => openEditRectification(item)}>
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleDeleteRectification(item)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginTop: '24px' }}>
      {/* 1. HOD Mentor CRUD & Workload Inspection */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>
              <Users size={16} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
              Department Faculty Mentors &amp; Work Oversight
            </h3>
            <span className={styles.cardSubtitle}>
              Manage Mentor accounts, review their completed plan evaluations, and monitor capacity (max 10 students per mentor).
            </span>
          </div>
          <Button size="sm" variant="primary" leftIcon={<UserPlus size={14} />} onClick={openCreateMentor}>
            + Add Mentor
          </Button>
        </div>
        <Table<GovernanceUserItem>
          columns={mentorColumns}
          data={mentors}
          keyExtractor={(item) => item.membership_id}
          caption="Department mentors and workloads"
        />
      </div>

      {/* 2. Assign Mentor to Student (Max 10 per Mentor) */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>Mentor-Student Assignment (Max 10 per Mentor)</h3>
            <span className={styles.cardSubtitle}>
              Pair students with an active mentor. Assignments beyond 10 active students per mentor are blocked.
            </span>
          </div>
        </div>
        <form
          onSubmit={handleAssignMentor}
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '12px', alignItems: 'end', marginBottom: '16px' }}
        >
          <Select
            label="Select Mentor"
            value={selectedMentorId}
            onChange={(e) => setSelectedMentorId(e.target.value)}
            options={
              mentors.length > 0
                ? mentors.map((m) => ({
                    value: m.membership_id,
                    label: `${m.first_name} ${m.last_name} (${m.assigned_students_count}/10 assigned)`,
                  }))
                : [{ value: '', label: 'No active mentors available' }]
            }
          />
          <Select
            label="Select Student"
            value={selectedStudentRecId}
            onChange={(e) => setSelectedStudentRecId(e.target.value)}
            options={
              adviseeRecords.length > 0
                ? adviseeRecords.map((s) => ({
                    value: s.id,
                    label: `${s.student_first_name} ${s.student_last_name} (${s.programme_code})`,
                  }))
                : [{ value: '', label: 'No student records found' }]
            }
          />
          <Button type="submit" variant="primary" isLoading={assigning}>
            Assign Mentor
          </Button>
        </form>
        <Table<AdvisorAssignmentItem>
          columns={assignmentColumns}
          data={assignments}
          keyExtractor={(item) => item.id}
          caption="Active mentor-student pairings"
        />
      </div>

      {/* 3. Student Curriculum Rectifications & Suggested Changes */}
      <div className={styles.cardContainer}>
        <div className={styles.cardHeader}>
          <div>
            <h3 className={styles.cardTitle}>
              <FileWarning size={16} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
              Student Curriculum Rectifications &amp; Suggested Changes
            </h3>
            <span className={styles.cardSubtitle}>
              Issue, edit, verify, or remove curriculum rectification directives for students and mentors.
            </span>
          </div>
          <Button size="sm" variant="primary" onClick={openCreateRectification}>
            + Suggest Rectification
          </Button>
        </div>
        <Table<CurriculumRectificationItem>
          columns={rectificationColumns}
          data={rectifications}
          keyExtractor={(item) => item.id}
          caption="HOD curriculum rectifications"
        />
      </div>

      {/* Mentor Create/Edit Dialog */}
      <Dialog
        isOpen={isMentorDialogOpen}
        onClose={() => setIsMentorDialogOpen(false)}
        title={editingMentor ? `Edit Mentor (${editingMentor.username})` : 'Add Department Mentor'}
      >
        <form onSubmit={handleSaveMentor} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }} noValidate>
          {!editingMentor && (
            <Input
              label="Username"
              value={mUsername}
              onChange={(e) => setMUsername(e.target.value)}
              errorMessage={mErrors.username}
              required
            />
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <Input
              label="First Name"
              value={mFirstName}
              onChange={(e) => setMFirstName(e.target.value)}
              errorMessage={mErrors.firstName}
              required
            />
            <Input
              label="Last Name"
              value={mLastName}
              onChange={(e) => setMLastName(e.target.value)}
              errorMessage={mErrors.lastName}
              required
            />
          </div>
          <Input
            label="Email"
            type="email"
            value={mEmail}
            onChange={(e) => setMEmail(e.target.value)}
            errorMessage={mErrors.email}
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <Input
              label="Phone Number"
              type="tel"
              value={mPhone}
              onChange={(e) => setMPhone(e.target.value)}
              errorMessage={mErrors.phone}
            />
            <Input
              label="Faculty ID"
              value={mRegNo}
              onChange={(e) => setMRegNo(e.target.value.toUpperCase())}
              errorMessage={mErrors.regNo}
            />
          </div>
          {!editingMentor && (
            <Input
              label="Initial Password"
              type="password"
              value={mPassword}
              onChange={(e) => setMPassword(e.target.value)}
              errorMessage={mErrors.password}
              required
            />
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <Button type="button" variant="outline" onClick={() => setIsMentorDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={mSubmitting}>
              {editingMentor ? 'Save Mentor' : 'Create Mentor'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Curriculum Rectification Dialog */}
      <Dialog
        isOpen={isRectDialogOpen}
        onClose={() => setIsRectDialogOpen(false)}
        title={editingRect ? 'Edit Curriculum Rectification' : 'Suggest Curriculum Change / Rectification'}
      >
        <form onSubmit={handleSaveRectification} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }} noValidate>
          {!editingRect && (
            <Select
              label="Student"
              value={rStudentId}
              onChange={(e) => setRStudentId(e.target.value)}
              options={adviseeRecords.map((s) => ({
                value: s.id,
                label: `${s.student_first_name} ${s.student_last_name} (${s.programme_code})`,
              }))}
              errorMessage={rErrors.student}
            />
          )}
          <Input
            label="Title"
            value={rTitle}
            onChange={(e) => setRTitle(e.target.value)}
            placeholder="e.g. Prerequisite Sequence Rectification"
            errorMessage={rErrors.title}
            required
          />
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.85rem', fontWeight: 600 }}>
            Suggested Curriculum Change / Rectification
            <textarea
              rows={4}
              value={rSuggestion}
              onChange={(e) => setRSuggestion(e.target.value)}
              style={{ padding: '8px', border: '1px solid #CBD5E1', borderRadius: '6px', fontFamily: 'inherit' }}
              placeholder="Describe exact course additions, removals, or sequence adjustments..."
            />
            {rErrors.suggestion && (
              <span style={{ color: '#B91C1C', fontSize: '12px' }}>{rErrors.suggestion}</span>
            )}
          </label>
          {editingRect && (
            <>
              <Select
                label="Status"
                value={rStatus}
                onChange={(e) => setRStatus(e.target.value as CurriculumRectificationStatus)}
                options={[
                  { value: 'PENDING', label: 'Pending Review' },
                  { value: 'ADDRESSED', label: 'Addressed' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'DISMISSED', label: 'Dismissed' },
                ]}
              />
              <Input
                label="Resolution Note"
                value={rResNote}
                onChange={(e) => setRResNote(e.target.value)}
              />
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <Button type="button" variant="outline" onClick={() => setIsRectDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={rSubmitting}>
              {editingRect ? 'Save Changes' : 'Submit Suggestion'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
