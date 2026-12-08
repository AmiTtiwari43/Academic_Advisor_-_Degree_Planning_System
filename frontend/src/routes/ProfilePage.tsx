import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  User as UserIcon,
  GraduationCap,
  CheckCircle2,
  AlertCircle,
  Save,
  Shield,
  Building2,
} from 'lucide-react';
import { authApi } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { Badge } from '../components/Badge/Badge';
import { PageHeader } from '../components/PageHeader/PageHeader';
import { UserProfileData } from '../types';
import {
  extractApiError,
  ProfileFieldErrors,
  validateProfileFields,
} from '../utils/validation';
import styles from './ProfilePage.module.css';

export const ProfilePage: React.FC = () => {
  const { user, activeRole, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [preferredName, setPreferredName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { data: profile, isLoading } = useQuery<UserProfileData>({
    queryKey: ['user-profile'],
    queryFn: () => authApi.getProfile(),
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (profile) {
      setFirstName(profile.first_name || user?.first_name || '');
      setLastName(profile.last_name || user?.last_name || '');
      setPreferredName(profile.preferred_name || user?.preferred_name || '');
      setEmail(profile.email || user?.email || '');
      setPhoneNumber(profile.phone_number || user?.phone_number || '');
    } else if (user) {
      setFirstName(user.first_name || '');
      setLastName(user.last_name || '');
      setPreferredName(user.preferred_name || '');
      setEmail(user.email || '');
      setPhoneNumber(user.phone_number || '');
    }
  }, [profile, user]);

  const updateMutation = useMutation({
    mutationFn: (data: Partial<UserProfileData>) => authApi.updateProfile(data),
    onSuccess: async () => {
      setFieldErrors({});
      setSuccessMessage('Your profile changes have been saved successfully.');
      setErrorMessage(null);
      await queryClient.invalidateQueries();
      await refreshUser();
    },
    onError: (err: unknown) => {
      const { message, fieldErrors: serverErrors } = extractApiError(
        err,
        'Failed to save profile changes. Please try again.'
      );
      setFieldErrors((prev) => ({
        ...prev,
        ...(serverErrors.first_name ? { firstName: serverErrors.first_name } : {}),
        ...(serverErrors.last_name ? { lastName: serverErrors.last_name } : {}),
        ...(serverErrors.preferred_name ? { preferredName: serverErrors.preferred_name } : {}),
        ...(serverErrors.email ? { email: serverErrors.email } : {}),
        ...(serverErrors.phone_number ? { phoneNumber: serverErrors.phone_number } : {}),
      }));
      setErrorMessage(message);
      setSuccessMessage(null);
    },
  });

  const clearFieldError = (field: keyof ProfileFieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleFirstNameChange = (val: string) => {
    clearFieldError('firstName');
    const oldFull = `${firstName} ${lastName}`.trim();
    setFirstName(val);
    if (!preferredName || preferredName === oldFull || preferredName === firstName) {
      setPreferredName(`${val} ${lastName}`.trim());
      clearFieldError('preferredName');
    }
  };

  const handleLastNameChange = (val: string) => {
    clearFieldError('lastName');
    const oldFull = `${firstName} ${lastName}`.trim();
    setLastName(val);
    if (!preferredName || preferredName === oldFull || preferredName === lastName) {
      setPreferredName(`${firstName} ${val}`.trim());
      clearFieldError('preferredName');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    const errs = validateProfileFields({
      firstName,
      lastName,
      preferredName,
      email,
      phoneNumber,
    });
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setErrorMessage('Please fix the highlighted fields before saving.');
      return;
    }

    updateMutation.mutate({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      preferred_name: preferredName.trim(),
      email: email.trim(),
      phone_number: phoneNumber.trim(),
    });
  };

  const displayName = preferredName?.trim() || (firstName ? `${firstName} ${lastName}`.trim() : user?.username) || 'User';

  const userInitials = preferredName?.trim()
    ? preferredName
        .trim()
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : firstName
    ? `${firstName[0]}${lastName ? lastName[0] : ''}`.toUpperCase()
    : (user?.username ? user.username.slice(0, 2).toUpperCase() : 'AU');

  const academicSummary = profile?.academic_summary;

  return (
    <div className={styles.container}>
      <PageHeader
        title="User Profile & Settings"
        subtitle="Manage your personal information, review institutional standing, and configure profile details."
      />

      <div className={styles.profileCard}>
        {/* Banner */}
        <div className={styles.headerBanner}>
          <div className={styles.headerLeft}>
            <div className={styles.avatarLarge}>{userInitials}</div>
            <div className={styles.headerDetails}>
              <div className={styles.nameRow}>
                <h2 className={styles.fullName}>{displayName}</h2>
                <Badge variant="teal" size="sm">
                  {activeRole ? activeRole.replace('_', ' ') : 'Academic Portal'}
                </Badge>
              </div>
              <span className={styles.username}>@{profile?.username || user?.username}</span>
              <div className={styles.instTag}>
                <Building2 size={14} />
                <span>{profile?.institution_name || 'Aurelia University of Science & Technology'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className={styles.cardBody} noValidate>
          {successMessage && (
            <div className={styles.alertSuccess} role="status">
              <CheckCircle2 size={16} />
              <span>{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className={styles.alertError} role="alert">
              <AlertCircle size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Academic Info for Students */}
          {academicSummary && academicSummary.programme && (
            <div className={styles.academicCard}>
              <div className={styles.cardTitle}>
                <GraduationCap size={16} />
                <span>Academic Record & Standing (10-Point Scale)</span>
              </div>
              <div className={styles.statsGrid}>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>Cumulative GPA</span>
                  <span className={styles.statValue}>{academicSummary.cgpa || '0.00 / 10.00'}</span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>Earned Credits</span>
                  <span className={styles.statValue}>{academicSummary.credits_earned || 0} cr</span>
                </div>
                <div className={styles.statItem}>
                  <span className={styles.statLabel}>Standing</span>
                  <span className={styles.statValue}>{academicSummary.status || 'Active'}</span>
                </div>
              </div>
              <div className={styles.detailsList}>
                <div className={styles.detailRow}>
                  <span className={styles.detailKey}>Degree Programme</span>
                  <span className={styles.detailVal}>
                    {academicSummary.programme} ({academicSummary.programme_code})
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailKey}>Assigned Faculty Advisor</span>
                  <span className={styles.detailVal}>
                    {academicSummary.advisor || 'Not Assigned'}
                    {academicSummary.advisor_email ? ` (${academicSummary.advisor_email})` : ''}
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailKey}>Enrollment Term</span>
                  <span className={styles.detailVal}>{academicSummary.enrollment_term || 'Fall 2024'}</span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailKey}>Evaluation Scale</span>
                  <span className={styles.detailVal}>Standardized 1.00 – 10.00 Scale</span>
                </div>
              </div>
            </div>
          )}

          {/* Mentorship Info for Faculty Mentors / Advisors */}
          {academicSummary &&
            !academicSummary.programme &&
            academicSummary.assigned_students_count !== undefined && (
              <div className={styles.academicCard} data-testid="mentor-profile-summary">
                <div className={styles.cardTitle}>
                  <GraduationCap size={16} />
                  <span>Mentor Load &amp; Assigned Students</span>
                </div>
                <div className={styles.statsGrid}>
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>Assigned Students</span>
                    <span className={styles.statValue}>
                      {academicSummary.assigned_students_count} / {academicSummary.mentor_capacity_max || 10}
                    </span>
                  </div>
                  <div className={styles.statItem}>
                    <span className={styles.statLabel}>Plans Reviewed</span>
                    <span className={styles.statValue}>{academicSummary.reviewed_plans_count ?? 0}</span>
                  </div>
                </div>
                {academicSummary.assigned_students && academicSummary.assigned_students.length > 0 && (
                  <div className={styles.detailsList}>
                    {academicSummary.assigned_students.map((stu) => (
                      <div key={stu.username} className={styles.detailRow}>
                        <span className={styles.detailKey}>@{stu.username}</span>
                        <span className={styles.detailVal}>{stu.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Personal Information (Editable) */}
          <div className={styles.formSection}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <UserIcon size={16} />
                <span>Personal & Contact Information</span>
              </div>
              <span className={styles.helpText}>Editable by user</span>
            </div>

            <div className={styles.inputGrid}>
              <div className={styles.formGroup}>
                <label htmlFor="p-first-name" className={styles.label}>
                  First Name
                </label>
                <input
                  id="p-first-name"
                  type="text"
                  className={`${styles.input} ${fieldErrors.firstName ? styles.inputError : ''}`}
                  value={firstName}
                  onChange={(e) => handleFirstNameChange(e.target.value)}
                  placeholder="First name"
                  aria-invalid={Boolean(fieldErrors.firstName)}
                  disabled={isLoading || updateMutation.isPending}
                />
                {fieldErrors.firstName && (
                  <span className={styles.fieldError}>{fieldErrors.firstName}</span>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="p-last-name" className={styles.label}>
                  Last Name
                </label>
                <input
                  id="p-last-name"
                  type="text"
                  className={`${styles.input} ${fieldErrors.lastName ? styles.inputError : ''}`}
                  value={lastName}
                  onChange={(e) => handleLastNameChange(e.target.value)}
                  placeholder="Last name"
                  aria-invalid={Boolean(fieldErrors.lastName)}
                  disabled={isLoading || updateMutation.isPending}
                />
                {fieldErrors.lastName && (
                  <span className={styles.fieldError}>{fieldErrors.lastName}</span>
                )}
              </div>

              <div className={`${styles.formGroup} ${styles.inputFull}`}>
                <label htmlFor="p-pref-name" className={styles.label}>
                  Preferred Name (Displays across dashboard, headers & advising)
                </label>
                <input
                  id="p-pref-name"
                  type="text"
                  className={`${styles.input} ${fieldErrors.preferredName ? styles.inputError : ''}`}
                  value={preferredName}
                  onChange={(e) => {
                    setPreferredName(e.target.value);
                    clearFieldError('preferredName');
                  }}
                  placeholder="e.g. Alex (optional; automatically syncs with First & Last name)"
                  aria-invalid={Boolean(fieldErrors.preferredName)}
                  disabled={isLoading || updateMutation.isPending}
                />
                {fieldErrors.preferredName && (
                  <span className={styles.fieldError}>{fieldErrors.preferredName}</span>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="p-email" className={styles.label}>
                  Institutional Email
                </label>
                <input
                  id="p-email"
                  type="email"
                  className={`${styles.input} ${fieldErrors.email ? styles.inputError : ''}`}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                  placeholder="student@university.edu"
                  aria-invalid={Boolean(fieldErrors.email)}
                  disabled={isLoading || updateMutation.isPending}
                />
                {fieldErrors.email && (
                  <span className={styles.fieldError}>{fieldErrors.email}</span>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="p-phone" className={styles.label}>
                  Phone Number
                </label>
                <input
                  id="p-phone"
                  type="tel"
                  className={`${styles.input} ${fieldErrors.phoneNumber ? styles.inputError : ''}`}
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    clearFieldError('phoneNumber');
                  }}
                  placeholder="+1 (555) 000-0000"
                  aria-invalid={Boolean(fieldErrors.phoneNumber)}
                  disabled={isLoading || updateMutation.isPending}
                />
                {fieldErrors.phoneNumber && (
                  <span className={styles.fieldError}>{fieldErrors.phoneNumber}</span>
                )}
              </div>
            </div>
          </div>

          {/* Account Security Info */}
          <div className={styles.formSection}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <Shield size={16} />
                <span>Account Security & Authorization</span>
              </div>
            </div>
            <div className={styles.detailsList}>
              <div className={styles.detailRow}>
                <span className={styles.detailKey}>Institutional Role</span>
                <span className={styles.detailVal}>
                  {activeRole ? activeRole.replace('_', ' ') : 'Student'}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailKey}>Account Status</span>
                <span className={styles.detailVal}>Active & Verified</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailKey}>Security Permissions</span>
                <span className={styles.detailVal}>
                  {user?.is_superuser ? 'Full System Administrator' : 'Role-Scoped Authorization'}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailKey}>Multi-Factor / Session</span>
                <span className={styles.detailVal}>Authenticated Institutional Session</span>
              </div>
            </div>
          </div>

          {/* Action Row */}
          <div className={styles.actionsRow}>
            <button
              type="submit"
              className={styles.btnSave}
              disabled={updateMutation.isPending || isLoading}
            >
              {updateMutation.isPending ? (
                <>
                  <div className={styles.spinner} />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <Save size={15} />
                  <span>Save Profile Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
