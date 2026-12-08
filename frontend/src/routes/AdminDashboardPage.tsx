import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, UserPlus, Users, GraduationCap, Clock } from 'lucide-react';
import { authApi } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import {
  Badge,
  Button,
  Column,
  Dialog,
  Input,
  PageHeader,
  SectionSearchBar,
  Select,
  Skeleton,
  Table,
  Tabs,
  Toast,
  ToastProps,
} from '../components';
import {
  AdminCoordinatorDetailPanel,
  AdminFacultyDetailPanel,
  AdminMonitoringCharts,
  AdminSignUpDetailPanel,
  AdminStudentDetailPanel,
  StudentChartFilter,
} from '../components/admin/AdminInspectorPanels';
import {
  GovernanceUserDetailResponse,
  GovernanceUserItem,
  GovernanceUsersResponse,
  Role,
  SignUpRequestItem,
} from '../types';
import {
  extractApiError,
  validateEmail,
  validatePersonName,
  validatePhoneNumber,
  validatePreferredName,
  validateRegistrationNumber,
  validateSignUpPassword,
  validateUsername,
} from '../utils/validation';
import styles from './DashboardPage.module.css';

interface UserFormErrors {
  firstName?: string;
  lastName?: string;
  preferredName?: string;
  username?: string;
  email?: string;
  phoneNumber?: string;
  registrationNumber?: string;
  password?: string;
}

export const AdminDashboardPage: React.FC = () => {
  const { user, activeRole } = useAuth();
  const isStrictAdmin = activeRole === 'ADMIN' || Boolean(user?.is_superuser);
  const canAccessGovernance = isStrictAdmin || activeRole === 'COORDINATOR';

  const [activeTab, setActiveTab] = useState<'approvals' | 'coordinators' | 'faculty' | 'students'>('approvals');
  const [data, setData] = useState<GovernanceUsersResponse | null>(null);
  const [signUpRequests, setSignUpRequests] = useState<SignUpRequestItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [studentChartFilter, setStudentChartFilter] = useState<StudentChartFilter | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedFacultyId, setSelectedFacultyId] = useState<string | null>(null);
  const [selectedCoordinatorId, setSelectedCoordinatorId] = useState<string | null>(null);
  const [selectedSignUpId, setSelectedSignUpId] = useState<string | null>(null);
  const [detailCache, setDetailCache] = useState<Record<string, GovernanceUserDetailResponse>>({});
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Omit<ToastProps, 'onClose'>[]>([]);

  // Create / Edit User Dialog state
  const [isUserDialogOpen, setIsUserDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<GovernanceUserItem | null>(null);
  const [formRole, setFormRole] = useState<Exclude<Role, 'ADMIN'>>('MENTOR');
  const [formUsername, setFormUsername] = useState('');
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formPreferredName, setFormPreferredName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRegNo, setFormRegNo] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [formErrors, setFormErrors] = useState<UserFormErrors>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const addToast = (toast: Omit<ToastProps, 'onClose' | 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { ...toast, id }]);
  };

  const loadAllData = useCallback(async () => {
    if (!canAccessGovernance) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [govRes, reqsRes] = await Promise.all([
        authApi.getGovernanceUsers(),
        authApi.getSignUpRequests('ALL'),
      ]);
      setData(govRes);
      setSignUpRequests(Array.isArray(reqsRes) ? reqsRes : []);
      setDetailCache({});
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to load institutional directory.');
      addToast({ type: 'danger', title: 'Load Failed', message });
    } finally {
      setIsLoading(false);
    }
  }, [canAccessGovernance]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useCallback(
    (fields: Array<string | null | undefined>) => {
      if (!normalizedQuery) return true;
      return fields.some((val) => (val || '').toLowerCase().includes(normalizedQuery));
    },
    [normalizedQuery]
  );

  const coordinators = useMemo(() => data?.coordinators || [], [data]);
  const faculty = useMemo(() => data?.faculty || [], [data]);
  const students = useMemo(() => data?.students || [], [data]);
  const pendingReqs = useMemo(
    () => signUpRequests.filter((r) => r.status === 'PENDING'),
    [signUpRequests]
  );

  const filteredSignUpRequests = useMemo(
    () =>
      signUpRequests.filter((r) =>
        matchesSearch([
          r.username,
          r.first_name,
          r.last_name,
          `${r.first_name} ${r.last_name}`,
          r.email,
          r.requested_role,
          r.registration_number,
        ])
      ),
    [signUpRequests, matchesSearch]
  );

  const filteredCoordinators = useMemo(
    () =>
      coordinators.filter((u) =>
        matchesSearch([
          u.username,
          u.first_name,
          u.last_name,
          `${u.first_name} ${u.last_name}`,
          u.preferred_name,
          u.email,
          u.registration_number,
        ])
      ),
    [coordinators, matchesSearch]
  );

  const filteredFaculty = useMemo(
    () =>
      faculty.filter((u) =>
        matchesSearch([
          u.username,
          u.first_name,
          u.last_name,
          `${u.first_name} ${u.last_name}`,
          u.preferred_name,
          u.email,
          u.registration_number,
          u.role,
        ])
      ),
    [faculty, matchesSearch]
  );

  const searchMatchedStudents = useMemo(
    () =>
      students.filter((u) =>
        matchesSearch([
          u.username,
          u.first_name,
          u.last_name,
          `${u.first_name} ${u.last_name}`,
          u.preferred_name,
          u.email,
          u.registration_number,
          u.programme_code,
          u.programme_name,
        ])
      ),
    [students, matchesSearch]
  );

  const filteredStudents = useMemo(() => {
    if (!studentChartFilter) return searchMatchedStudents;
    return searchMatchedStudents.filter((u) => {
      if (studentChartFilter.kind === 'cgpa') {
        const gpa = u.cgpa;
        if (gpa === null) return false;
        if (studentChartFilter.value === 'honors') return gpa >= 8.5;
        if (studentChartFilter.value === 'good') return gpa >= 6.5 && gpa < 8.5;
        return gpa < 6.5;
      }
      if (studentChartFilter.kind === 'backlogs') {
        const bl = u.backlogs_count ?? 0;
        return studentChartFilter.value === 'flagged' ? bl > 0 : bl === 0;
      }
      return (u.overall_risk_level || '').toUpperCase() === studentChartFilter.value;
    });
  }, [searchMatchedStudents, studentChartFilter]);

  // Sync active selection automatically when list loads or admin/coordinator searches
  useEffect(() => {
    if (filteredStudents.length === 0) {
      if (normalizedQuery || studentChartFilter) setSelectedStudentId(null);
      return;
    }
    if (!selectedStudentId || !filteredStudents.some((s) => s.membership_id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].membership_id);
    }
  }, [filteredStudents, selectedStudentId, normalizedQuery, studentChartFilter]);

  useEffect(() => {
    if (filteredFaculty.length === 0) {
      if (normalizedQuery) setSelectedFacultyId(null);
      return;
    }
    if (!selectedFacultyId || !filteredFaculty.some((f) => f.membership_id === selectedFacultyId)) {
      setSelectedFacultyId(filteredFaculty[0].membership_id);
    }
  }, [filteredFaculty, selectedFacultyId, normalizedQuery]);

  useEffect(() => {
    if (filteredCoordinators.length === 0) {
      if (normalizedQuery) setSelectedCoordinatorId(null);
      return;
    }
    if (
      !selectedCoordinatorId ||
      !filteredCoordinators.some((c) => c.membership_id === selectedCoordinatorId)
    ) {
      setSelectedCoordinatorId(filteredCoordinators[0].membership_id);
    }
  }, [filteredCoordinators, selectedCoordinatorId, normalizedQuery]);

  useEffect(() => {
    if (filteredSignUpRequests.length === 0) {
      if (normalizedQuery) setSelectedSignUpId(null);
      return;
    }
    if (!selectedSignUpId || !filteredSignUpRequests.some((r) => r.id === selectedSignUpId)) {
      setSelectedSignUpId(filteredSignUpRequests[0].id);
    }
  }, [filteredSignUpRequests, selectedSignUpId, normalizedQuery]);

  const loadUserDetail = useCallback(
    async (membershipId: string) => {
      if (!membershipId || detailCache[membershipId]) return;
      setDetailLoadingId(membershipId);
      setDetailError(null);
      try {
        const detailRes = await authApi.getGovernanceUserDetail(membershipId);
        if (detailRes && detailRes.membership_id) {
          setDetailCache((prev) => ({ ...prev, [membershipId]: detailRes }));
        }
      } catch (err) {
        const { message } = extractApiError(err, 'Unable to load detailed academic profile.');
        setDetailError(message);
      } finally {
        setDetailLoadingId((prev) => (prev === membershipId ? null : prev));
      }
    },
    [detailCache]
  );

  useEffect(() => {
    if (activeTab === 'students' && selectedStudentId) {
      loadUserDetail(selectedStudentId);
    }
  }, [activeTab, selectedStudentId, loadUserDetail]);

  useEffect(() => {
    if (activeTab === 'faculty' && selectedFacultyId) {
      loadUserDetail(selectedFacultyId);
    }
  }, [activeTab, selectedFacultyId, loadUserDetail]);

  useEffect(() => {
    if (activeTab === 'coordinators' && selectedCoordinatorId) {
      loadUserDetail(selectedCoordinatorId);
    }
  }, [activeTab, selectedCoordinatorId, loadUserDetail]);

  const handleSelectChartFilter = (filter: StudentChartFilter | null) => {
    setStudentChartFilter(filter);
    if (filter) {
      setActiveTab('students');
    }
  };

  const handleSelectFacultyFromAnywhere = (membershipId: string) => {
    setSearchQuery('');
    setSelectedFacultyId(membershipId);
    setActiveTab('faculty');
  };

  const handleSelectStudentFromAnywhere = (membershipId: string) => {
    setSearchQuery('');
    setStudentChartFilter(null);
    setSelectedStudentId(membershipId);
    setActiveTab('students');
  };

  const openCreateDialog = (defaultRole: Exclude<Role, 'ADMIN'>) => {
    setEditingUser(null);
    setFormRole(defaultRole);
    setFormUsername('');
    setFormFirstName('');
    setFormLastName('');
    setFormPreferredName('');
    setFormEmail('');
    setFormPhone('');
    setFormRegNo('');
    setFormPassword('');
    setFormActive(true);
    setFormErrors({});
    setFormBannerError(null);
    setIsUserDialogOpen(true);
  };

  const openEditDialog = (item: GovernanceUserItem) => {
    setEditingUser(item);
    setFormRole((item.role === 'ADMIN' ? 'COORDINATOR' : item.role) as Exclude<Role, 'ADMIN'>);
    setFormUsername(item.username);
    setFormFirstName(item.first_name);
    setFormLastName(item.last_name);
    setFormPreferredName(item.preferred_name || '');
    setFormEmail(item.email);
    setFormPhone(item.phone_number || '');
    setFormRegNo(item.registration_number || '');
    setFormPassword('');
    setFormActive(item.is_active);
    setFormErrors({});
    setFormBannerError(null);
    setIsUserDialogOpen(true);
  };

  const validateDialog = (): UserFormErrors => {
    const errs: UserFormErrors = {};
    const fErr = validatePersonName(formFirstName, 'First name');
    if (fErr) errs.firstName = fErr;
    const lErr = validatePersonName(formLastName, 'Last name');
    if (lErr) errs.lastName = lErr;
    const pErr = validatePreferredName(formPreferredName);
    if (pErr) errs.preferredName = pErr;
    const eErr = validateEmail(formEmail);
    if (eErr) errs.email = eErr;
    const phErr = validatePhoneNumber(formPhone);
    if (phErr) errs.phoneNumber = phErr;
    const rErr = validateRegistrationNumber(formRegNo);
    if (rErr) errs.registrationNumber = rErr;
    if (!editingUser) {
      const uErr = validateUsername(formUsername);
      if (uErr) errs.username = uErr;
      const pwErr = validateSignUpPassword(formPassword);
      if (pwErr) errs.password = pwErr;
    }
    return errs;
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateDialog();
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormBannerError('Please fix the highlighted profile fields.');
      return;
    }

    setFormBannerError(null);
    setIsSubmitting(true);
    try {
      if (editingUser) {
        await authApi.updateGovernanceUser(editingUser.membership_id, {
          first_name: formFirstName.trim(),
          last_name: formLastName.trim(),
          preferred_name: formPreferredName.trim(),
          email: formEmail.trim(),
          phone_number: formPhone.trim(),
          registration_number: formRegNo.trim(),
          role: formRole,
          is_active: formActive,
        });
        addToast({ type: 'success', title: 'Profile Updated', message: `${editingUser.username} saved.` });
      } else {
        await authApi.createGovernanceUser({
          username: formUsername.trim(),
          email: formEmail.trim(),
          password: formPassword,
          first_name: formFirstName.trim(),
          last_name: formLastName.trim(),
          preferred_name: formPreferredName.trim(),
          phone_number: formPhone.trim(),
          registration_number: formRegNo.trim(),
          role: formRole,
          is_active: formActive,
        });
        addToast({ type: 'success', title: 'User Created', message: `${formUsername.trim()} provisioned.` });
      }
      setIsUserDialogOpen(false);
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to save user profile.');
      setFormBannerError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveAs = async (req: SignUpRequestItem, assignRole: Role) => {
    try {
      await authApi.approveSignUpRequest(req.id, `Verified & appointed as ${assignRole}`, assignRole);
      addToast({
        type: 'success',
        title: 'Faculty Approved',
        message: `${req.username} is now active with role ${assignRole}.`,
      });
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to approve sign-up request.');
      addToast({ type: 'danger', title: 'Approval Failed', message });
    }
  };

  const handleReject = async (req: SignUpRequestItem) => {
    try {
      await authApi.rejectSignUpRequest(req.id, 'Declined by institutional governance');
      addToast({ type: 'warning', title: 'Request Declined', message: `${req.username} rejected.` });
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to reject sign-up request.');
      addToast({ type: 'danger', title: 'Action Failed', message });
    }
  };

  const handleRoleTransition = async (item: GovernanceUserItem, newRole: Exclude<Role, 'ADMIN'>) => {
    try {
      await authApi.updateGovernanceUser(item.membership_id, { role: newRole });
      addToast({
        type: 'success',
        title: 'Role Updated',
        message: `${item.username} is now ${newRole}.`,
      });
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Failed to change role.');
      addToast({ type: 'danger', title: 'Role Change Failed', message });
    }
  };

  const handleToggleActive = async (item: GovernanceUserItem) => {
    try {
      await authApi.updateGovernanceUser(item.membership_id, { is_active: !item.is_active });
      addToast({
        type: item.is_active ? 'warning' : 'success',
        title: item.is_active ? 'Access Revoked' : 'Access Restored',
        message: `${item.username} is now ${item.is_active ? 'inactive' : 'active'}.`,
      });
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to update active status.');
      addToast({ type: 'danger', title: 'Status Update Failed', message });
    }
  };

  const handleDeleteUser = async (item: GovernanceUserItem) => {
    try {
      await authApi.deleteGovernanceUser(item.membership_id);
      addToast({ type: 'success', title: 'Profile Deleted', message: `${item.username} removed.` });
      await loadAllData();
    } catch (err) {
      const { message } = extractApiError(err, 'Unable to delete user profile.');
      addToast({ type: 'danger', title: 'Delete Failed', message });
    }
  };

  if (!canAccessGovernance) {
    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Institutional Admin Dashboard"
          subtitle="Restricted to System Administrators and Institutional Coordinators."
        />
        <div className={styles.cardContainer}>
          <p style={{ color: '#991B1B', fontWeight: 600 }}>
            403 — Access restricted to System Administrators and Coordinators.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading && !data) {
    return (
      <div className={styles.dashboardContainer}>
        <PageHeader
          title="Institutional Admin Control Center"
          subtitle="Loading university coordinators, faculty, and student directories..."
        />
        <Skeleton height="360px" />
      </div>
    );
  }

  const selectedStudentSummary =
    filteredStudents.find((s) => s.membership_id === selectedStudentId) ||
    students.find((s) => s.membership_id === selectedStudentId) ||
    null;

  const selectedFacultySummary =
    filteredFaculty.find((f) => f.membership_id === selectedFacultyId) ||
    faculty.find((f) => f.membership_id === selectedFacultyId) ||
    null;

  const selectedCoordinatorSummary =
    filteredCoordinators.find((c) => c.membership_id === selectedCoordinatorId) ||
    coordinators.find((c) => c.membership_id === selectedCoordinatorId) ||
    null;

  const selectedSignUpSummary =
    filteredSignUpRequests.find((r) => r.id === selectedSignUpId) ||
    signUpRequests.find((r) => r.id === selectedSignUpId) ||
    null;

  const signUpColumns: Column<SignUpRequestItem>[] = [
    {
      key: 'username',
      header: 'Username',
      sortable: true,
      render: (item) => (
        <button
          type="button"
          onClick={() => setSelectedSignUpId(item.id)}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: '#0E7490',
            fontWeight: 700,
            textDecoration: 'underline',
            cursor: 'pointer',
          }}
        >
          {item.username}
        </button>
      ),
    },
    {
      key: 'first_name',
      header: 'Applicant',
      render: (item) => `${item.first_name} ${item.last_name}`.trim() || item.username,
    },
    { key: 'email', header: 'Email' },
    {
      key: 'requested_role',
      header: 'Requested',
      render: (item) => <Badge variant="info" size="sm">{item.requested_role}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (item) => (
        <Badge
          variant={item.status === 'APPROVED' ? 'success' : item.status === 'REJECTED' ? 'danger' : 'warning'}
          size="sm"
        >
          {item.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Verification Actions',
      align: 'right',
      render: (item) =>
        item.status === 'PENDING' ? (
          <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <Button size="sm" variant="primary" onClick={() => handleApproveAs(item, 'MENTOR')}>
              Approve as Mentor
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleApproveAs(item, 'HOD')}>
              Approve &amp; Make HOD
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleReject(item)}>
              Reject
            </Button>
          </div>
        ) : (
          <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
            {item.reviewed_by_username ? `Reviewed by ${item.reviewed_by_username}` : 'Processed'}
          </span>
        ),
    },
  ];

  const coordinatorColumns: Column<GovernanceUserItem>[] = [
    { key: 'username', header: 'Username', sortable: true },
    {
      key: 'first_name',
      header: 'Full Name',
      render: (item) => {
        const displayName = `${item.first_name} ${item.last_name}`.trim() || item.username;
        const isSelected = selectedCoordinatorId === item.membership_id;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSelectedCoordinatorId(item.membership_id)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#0E7490',
                fontWeight: 700,
                textDecoration: 'underline',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {displayName}
            </button>
            {isSelected && <Badge variant="info" size="sm">Viewing</Badge>}
          </div>
        );
      },
    },
    { key: 'email', header: 'Email' },
    { key: 'phone_number', header: 'Phone', render: (item) => item.phone_number || '—' },
    { key: 'registration_number', header: 'ID' },
    {
      key: 'is_active',
      header: 'Status',
      render: (item) => (
        <Badge variant={item.is_active ? 'success' : 'danger'} size="sm">
          {item.is_active ? 'Active' : 'Revoked'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Admin Controls',
      align: 'right',
      render: (item) =>
        isStrictAdmin ? (
          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
            <Button size="sm" variant="outline" onClick={() => openEditDialog(item)}>
              Edit
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleToggleActive(item)}>
              {item.is_active ? 'Revoke' : 'Restore'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleDeleteUser(item)}>
              Remove
            </Button>
          </div>
        ) : (
          <Badge variant="neutral" size="sm">Admin Only</Badge>
        ),
    },
  ];

  const facultyColumns: Column<GovernanceUserItem>[] = [
    { key: 'username', header: 'Username', sortable: true },
    {
      key: 'first_name',
      header: 'Faculty Member',
      render: (item) => {
        const displayName = `${item.first_name} ${item.last_name}`.trim() || item.username;
        const isSelected = selectedFacultyId === item.membership_id;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSelectedFacultyId(item.membership_id)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#0E7490',
                fontWeight: 700,
                textDecoration: 'underline',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {displayName}
            </button>
            {isSelected && (
              <Badge variant="info" size="sm">Viewing</Badge>
            )}
          </div>
        );
      },
    },
    { key: 'email', header: 'Email' },
    { key: 'phone_number', header: 'Phone', render: (item) => item.phone_number || '—' },
    {
      key: 'role',
      header: 'Role',
      render: (item) => (
        <Badge variant={item.role === 'HOD' ? 'info' : 'teal'} size="sm">
          {item.role}
        </Badge>
      ),
    },
    {
      key: 'assigned_students_count',
      header: 'Advisees / Work',
      render: (item) =>
        ['MENTOR', 'ADVISOR'].includes(item.role)
          ? `${item.assigned_students_count} / ${item.mentor_capacity_max} students · ${item.reviewed_plans_count} reviews`
          : `${item.reviewed_plans_count} reviews`,
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (item) => (
        <Badge variant={item.is_active ? 'success' : 'danger'} size="sm">
          {item.is_active ? 'Verified' : 'Revoked'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Governance CRUD',
      align: 'right',
      render: (item) => (
        <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {item.role !== 'HOD' ? (
            <Button size="sm" variant="primary" onClick={() => handleRoleTransition(item, 'HOD')}>
              Make HOD
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => handleRoleTransition(item, 'MENTOR')}>
              Set Mentor
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => openEditDialog(item)}>
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleToggleActive(item)}>
            {item.is_active ? 'Revoke' : 'Approve'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleDeleteUser(item)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const studentColumns: Column<GovernanceUserItem>[] = [
    { key: 'registration_number', header: 'Reg ID', sortable: true },
    {
      key: 'first_name',
      header: 'Student',
      render: (item) => {
        const displayName = `${item.first_name} ${item.last_name}`.trim() || item.username;
        const isSelected = selectedStudentId === item.membership_id;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSelectedStudentId(item.membership_id)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#0E7490',
                fontWeight: 700,
                textDecoration: 'underline',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {displayName}
            </button>
            {isSelected && (
              <Badge variant="info" size="sm">Viewing</Badge>
            )}
          </div>
        );
      },
    },
    { key: 'email', header: 'Email' },
    { key: 'phone_number', header: 'Phone', render: (item) => item.phone_number || '—' },
    {
      key: 'programme_code',
      header: 'Programme / CGPA',
      render: (item) =>
        item.programme_code
          ? `${item.programme_code} (${(item.cgpa ?? 0).toFixed(2)} CGPA)`
          : 'Unenrolled',
    },
    {
      key: 'backlogs_count',
      header: 'Backlogs',
      render: (item) => (
        <Badge variant={(item.backlogs_count ?? 0) > 0 ? 'danger' : 'success'} size="sm">
          {item.backlogs_count ?? 0}
        </Badge>
      ),
    },
    {
      key: 'assigned_mentor',
      header: 'Assigned Mentor',
      render: (item) => item.assigned_mentor?.mentor_name || 'Unassigned',
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (item) => (
        <Badge variant={item.is_active ? 'success' : 'danger'} size="sm">
          {item.is_active ? 'Active' : 'Revoked'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Profile CRUD',
      align: 'right',
      render: (item) => (
        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
          <Button size="sm" variant="outline" onClick={() => openEditDialog(item)}>
            Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleToggleActive(item)}>
            {item.is_active ? 'Revoke' : 'Restore'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleDeleteUser(item)}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className={styles.dashboardContainer}>
      <PageHeader
        title="University Administration & User Directory"
        subtitle={`${data?.institution?.name || 'Aurelia University of Science & Technology'} (${data?.institution?.code || 'AUST'}) — Complete CRUD & role governance across Coordinators, Faculty, and Students.`}
        badge={
          <Badge variant="success" size="sm" icon={<ShieldCheck size={12} />}>
            {isStrictAdmin ? 'System Administrator' : 'Coordinator Governance'}
          </Badge>
        }
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isStrictAdmin && (
              <Button size="sm" variant="outline" leftIcon={<UserPlus size={14} />} onClick={() => openCreateDialog('COORDINATOR')}>
                + Add Coordinator
              </Button>
            )}
            <Button size="sm" variant="outline" leftIcon={<UserPlus size={14} />} onClick={() => openCreateDialog('MENTOR')}>
              + Add Faculty
            </Button>
            <Button size="sm" variant="primary" leftIcon={<UserPlus size={14} />} onClick={() => openCreateDialog('STUDENT')}>
              + Add Student
            </Button>
          </div>
        }
      />

      <div className={styles.metricsGrid}>
        <div
          className={styles.metricCard}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('approvals')}
        >
          <span className={styles.metricLabel}>Pending Approvals</span>
          <span className={styles.metricValue}>{pendingReqs.length}</span>
          <span className={styles.metricMeta}><Clock size={12} /> Faculty / Mentor verification queue</span>
        </div>
        <div
          className={styles.metricCard}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('coordinators')}
        >
          <span className={styles.metricLabel}>Coordinators</span>
          <span className={styles.metricValue}>{coordinators.length}</span>
          <span className={styles.metricMeta}>
            {isStrictAdmin ? 'Full Admin CRUD enabled' : 'Protected (Admin-only removal)'}
          </span>
        </div>
        <div
          className={styles.metricCard}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('faculty')}
        >
          <span className={styles.metricLabel}>Faculty (HOD &amp; Mentors)</span>
          <span className={styles.metricValue}>{faculty.length}</span>
          <span className={styles.metricMeta}><Users size={12} /> Verified mentors capped at 10 students</span>
        </div>
        <div
          className={styles.metricCard}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveTab('students')}
        >
          <span className={styles.metricLabel}>Students</span>
          <span className={styles.metricValue}>{students.length}</span>
          <span className={styles.metricMeta}><GraduationCap size={12} /> Free sign-in enabled</span>
        </div>
      </div>

      <AdminMonitoringCharts
        students={searchMatchedStudents}
        faculty={filteredFaculty}
        activeStudentFilter={studentChartFilter}
        selectedFacultyId={selectedFacultyId}
        onSelectStudentFilter={handleSelectChartFilter}
        onSelectFacultyMember={handleSelectFacultyFromAnywhere}
      />

      {studentChartFilter && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '12px',
            fontSize: '0.84rem',
          }}
        >
          <Badge variant="info" size="sm">Chart Filter: {studentChartFilter.label}</Badge>
          <Button size="sm" variant="outline" onClick={() => setStudentChartFilter(null)}>
            Clear filter
          </Button>
        </div>
      )}

      <div style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <SectionSearchBar
          id="admin-directory-search"
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search student or faculty by name, username, email, ID (STU/MNT/FAC), or programme..."
          aria-label="Search students, faculty, and coordinators"
          badgeCount={
            activeTab === 'students'
              ? filteredStudents.length
              : activeTab === 'faculty'
                ? filteredFaculty.length
                : activeTab === 'coordinators'
                  ? filteredCoordinators.length
                  : filteredSignUpRequests.length
          }
        />
        {normalizedQuery && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.82rem', color: '#475569' }}>
            <span>Quick jump:</span>
            {filteredStudents.length > 0 && (
              <Button size="sm" variant={activeTab === 'students' ? 'primary' : 'outline'} onClick={() => setActiveTab('students')}>
                Students ({filteredStudents.length})
              </Button>
            )}
            {filteredFaculty.length > 0 && (
              <Button size="sm" variant={activeTab === 'faculty' ? 'primary' : 'outline'} onClick={() => setActiveTab('faculty')}>
                Faculty &amp; HODs ({filteredFaculty.length})
              </Button>
            )}
            {filteredCoordinators.length > 0 && (
              <Button size="sm" variant={activeTab === 'coordinators' ? 'primary' : 'outline'} onClick={() => setActiveTab('coordinators')}>
                Coordinators ({filteredCoordinators.length})
              </Button>
            )}
          </div>
        )}
      </div>

      <div style={{ marginBottom: '20px' }}>
        <Tabs
          activeTab={activeTab}
          onChange={(tab) => setActiveTab(tab as typeof activeTab)}
          tabs={[
            { id: 'approvals', label: `Pending Sign-Ups (${normalizedQuery ? filteredSignUpRequests.filter((r) => r.status === 'PENDING').length : pendingReqs.length})` },
            { id: 'coordinators', label: `Coordinators (${filteredCoordinators.length})` },
            { id: 'faculty', label: `Faculty & HODs (${filteredFaculty.length})` },
            { id: 'students', label: `Students (${filteredStudents.length})` },
          ]}
        />
      </div>

      {activeTab === 'approvals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Faculty &amp; Non-Student Sign-Up Verification</h3>
                <span className={styles.cardSubtitle}>
                  Click any applicant row or username to inspect notes and verification history.
                </span>
              </div>
            </div>
            <Table<SignUpRequestItem>
              columns={signUpColumns}
              data={filteredSignUpRequests}
              keyExtractor={(item) => item.id}
              onRowClick={(item) => setSelectedSignUpId(item.id)}
              selectedRowKey={selectedSignUpId}
              caption="Pending and processed institutional sign-up requests"
            />
          </div>
          {selectedSignUpSummary && (
            <AdminSignUpDetailPanel request={selectedSignUpSummary} />
          )}
        </div>
      )}

      {activeTab === 'coordinators' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>University Coordinators</h3>
                <span className={styles.cardSubtitle}>
                  {isStrictAdmin
                    ? 'Click any coordinator row or name to inspect details, or manage profiles below.'
                    : 'Click any coordinator row or name to view details (Coordinator modifications are restricted to System Admin).'}
                </span>
              </div>
            </div>
            <Table<GovernanceUserItem>
              columns={coordinatorColumns}
              data={filteredCoordinators}
              keyExtractor={(item) => item.membership_id}
              onRowClick={(item) => setSelectedCoordinatorId(item.membership_id)}
              selectedRowKey={selectedCoordinatorId}
              caption="University coordinators directory"
            />
          </div>
          {selectedCoordinatorSummary && (
            <AdminCoordinatorDetailPanel
              selectedSummary={selectedCoordinatorSummary}
              detail={detailCache[selectedCoordinatorSummary.membership_id] || null}
            />
          )}
        </div>
      )}

      {activeTab === 'faculty' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Faculty Members (HODs &amp; Mentors)</h3>
                <span className={styles.cardSubtitle}>
                  Click any faculty row or name to inspect their profile, review history, and assigned students.
                </span>
              </div>
            </div>
            <Table<GovernanceUserItem>
              columns={facultyColumns}
              data={filteredFaculty}
              keyExtractor={(item) => item.membership_id}
              onRowClick={(item) => setSelectedFacultyId(item.membership_id)}
              selectedRowKey={selectedFacultyId}
              caption="Faculty and HOD directory"
            />
          </div>

          {selectedFacultySummary && (
            <AdminFacultyDetailPanel
              selectedSummary={selectedFacultySummary}
              detail={detailCache[selectedFacultySummary.membership_id] || null}
              isLoading={detailLoadingId === selectedFacultySummary.membership_id}
              detailError={detailError}
              onSelectStudentMember={handleSelectStudentFromAnywhere}
            />
          )}
        </div>
      )}

      {activeTab === 'students' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className={styles.cardContainer}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Student Profiles &amp; Records</h3>
                <span className={styles.cardSubtitle}>
                  Click any student row or name to inspect full results, courses, and backlogs.
                </span>
              </div>
            </div>
            <Table<GovernanceUserItem>
              columns={studentColumns}
              data={filteredStudents}
              keyExtractor={(item) => item.membership_id}
              onRowClick={(item) => setSelectedStudentId(item.membership_id)}
              selectedRowKey={selectedStudentId}
              caption="Students directory"
            />
          </div>

          {selectedStudentSummary && (
            <AdminStudentDetailPanel
              selectedSummary={selectedStudentSummary}
              detail={detailCache[selectedStudentSummary.membership_id] || null}
              isLoading={detailLoadingId === selectedStudentSummary.membership_id}
              detailError={detailError}
              onSelectFacultyMember={handleSelectFacultyFromAnywhere}
            />
          )}
        </div>
      )}

      <Dialog
        isOpen={isUserDialogOpen}
        onClose={() => setIsUserDialogOpen(false)}
        title={editingUser ? `Edit Profile (${editingUser.username})` : 'Create Institutional Profile'}
      >
        <form onSubmit={handleSaveUser} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }} noValidate>
          {formBannerError && (
            <div role="alert" style={{ padding: '10px 12px', background: '#FEF2F2', color: '#991B1B', borderRadius: '6px', fontSize: '0.85rem' }}>
              {formBannerError}
            </div>
          )}

          {!editingUser && (
            <Input
              label="Username"
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              errorMessage={formErrors.username}
              required
            />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <Input
              label="First Name"
              value={formFirstName}
              onChange={(e) => setFormFirstName(e.target.value)}
              errorMessage={formErrors.firstName}
              required
            />
            <Input
              label="Last Name"
              value={formLastName}
              onChange={(e) => setFormLastName(e.target.value)}
              errorMessage={formErrors.lastName}
              required
            />
          </div>

          <Input
            label="Preferred Name"
            value={formPreferredName}
            onChange={(e) => setFormPreferredName(e.target.value)}
            errorMessage={formErrors.preferredName}
          />

          <Input
            label="Institutional Email"
            type="email"
            value={formEmail}
            onChange={(e) => setFormEmail(e.target.value)}
            errorMessage={formErrors.email}
            required
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <Input
              label="Phone Number"
              type="tel"
              value={formPhone}
              onChange={(e) => setFormPhone(e.target.value)}
              placeholder="+1 (555) 000-0000"
              errorMessage={formErrors.phoneNumber}
            />
            <Input
              label="University ID"
              value={formRegNo}
              onChange={(e) => setFormRegNo(e.target.value.toUpperCase())}
              errorMessage={formErrors.registrationNumber}
            />
          </div>

          <Select
            label="Institutional Role"
            value={formRole}
            onChange={(e) => setFormRole(e.target.value as Exclude<Role, 'ADMIN'>)}
            options={[
              ...(isStrictAdmin ? [{ value: 'COORDINATOR', label: 'Coordinator' }] : []),
              { value: 'HOD', label: 'Head of Department (HOD)' },
              { value: 'MENTOR', label: 'Faculty / Mentor' },
              { value: 'ADVISOR', label: 'Faculty Advisor' },
              { value: 'STUDENT', label: 'Student' },
            ]}
          />

          {!editingUser && (
            <Input
              label="Initial Password"
              type="password"
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              placeholder="Minimum 12 characters"
              errorMessage={formErrors.password}
              required
            />
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
            />
            Verified &amp; Active Account
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <Button type="button" variant="outline" onClick={() => setIsUserDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {editingUser ? 'Save Profile' : 'Create Profile'}
            </Button>
          </div>
        </form>
      </Dialog>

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
