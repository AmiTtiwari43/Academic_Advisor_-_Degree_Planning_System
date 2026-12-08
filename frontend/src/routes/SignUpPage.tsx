import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import { Button, Input, Select } from '../components';
import { useAuth } from '../context/AuthContext';
import { InstitutionSummary, Role, SignUpRequestItem } from '../types';
import {
  extractApiError,
  validateEmail,
  validatePersonName,
  validatePhoneNumber,
  validateRegistrationNumber,
  validateSignUpPassword,
  validateUsername,
} from '../utils/validation';
import styles from './LoginPage.module.css';

type SignUpRoleOption = Exclude<Role, 'ADMIN'>;

interface FieldErrors {
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  institutionId?: string;
  role?: string;
  registrationNumber?: string;
  phoneNumber?: string;
  password?: string;
  confirmPassword?: string;
  notes?: string;
}

const ALLOWED_SIGNUP_ROLES: SignUpRoleOption[] = [
  'STUDENT',
  'ADVISOR',
  'MENTOR',
  'COORDINATOR',
  'HOD',
  'MODERATOR',
];

export const SignUpPage: React.FC = () => {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [institutions, setInstitutions] = useState<InstitutionSummary[]>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [role, setRole] = useState<SignUpRoleOption>('STUDENT');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notes, setNotes] = useState('');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<SignUpRequestItem | null>(null);

  useEffect(() => {
    let mounted = true;
    authApi
      .getInstitutions()
      .then((list) => {
        if (!mounted) return;
        const arr = Array.isArray(list) ? list : [];
        setInstitutions(arr);
        if (arr.length > 0) {
          setInstitutionId((prev) => prev || arr[0].id);
        }
      })
      .catch(() => {
        if (mounted) {
          setFormError('Unable to load institutions. Please refresh and try again.');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const requiresAdminApproval = role === 'MODERATOR' || role === 'HOD';

  const validateForm = (): FieldErrors => {
    const errs: FieldErrors = {};
    if (!institutionId) errs.institutionId = 'Please select an institution.';
    if (!ALLOWED_SIGNUP_ROLES.includes(role)) {
      errs.role = 'Please select a valid institutional role.';
    }

    const firstErr = validatePersonName(firstName, 'First name');
    if (firstErr) errs.firstName = firstErr;

    const lastErr = validatePersonName(lastName, 'Last name');
    if (lastErr) errs.lastName = lastErr;

    const userErr = validateUsername(username);
    if (userErr) errs.username = userErr;

    const emailErr = validateEmail(email);
    if (emailErr) errs.email = emailErr;

    if (role === 'STUDENT') {
      const regErr = validateRegistrationNumber(registrationNumber);
      if (regErr) errs.registrationNumber = regErr;
    }

    const phoneErr = validatePhoneNumber(phoneNumber);
    if (phoneErr) errs.phoneNumber = phoneErr;

    const passErr = validateSignUpPassword(password);
    if (passErr) errs.password = passErr;

    if (!confirmPassword) {
      errs.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    if (requiresAdminApproval && notes.trim().length > 500) {
      errs.notes = 'Justification notes cannot exceed 500 characters.';
    }

    return errs;
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateForm();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Please fix the highlighted fields before submitting.');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      const payload = {
        username: username.trim(),
        email: email.trim(),
        password,
        confirm_password: confirmPassword,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        institution_id: institutionId,
        role,
        registration_number: registrationNumber.trim(),
        phone_number: phoneNumber.trim(),
        notes: notes.trim(),
      };

      const res = register ? await register(payload) : await authApi.register(payload);

      if (res.requires_approval) {
        setPendingRequest(res.signup_request || null);
      } else {
        navigate('/dashboard');
      }
    } catch (err: unknown) {
      const { message, fieldErrors: serverErrors } = extractApiError(
        err,
        'Registration failed. Please verify your details.'
      );
      setFieldErrors((prev) => ({
        ...prev,
        ...(serverErrors.first_name ? { firstName: serverErrors.first_name } : {}),
        ...(serverErrors.last_name ? { lastName: serverErrors.last_name } : {}),
        ...(serverErrors.username ? { username: serverErrors.username } : {}),
        ...(serverErrors.email ? { email: serverErrors.email } : {}),
        ...(serverErrors.institution_id ? { institutionId: serverErrors.institution_id } : {}),
        ...(serverErrors.role ? { role: serverErrors.role } : {}),
        ...(serverErrors.registration_number
          ? { registrationNumber: serverErrors.registration_number }
          : {}),
        ...(serverErrors.phone_number ? { phoneNumber: serverErrors.phone_number } : {}),
        ...(serverErrors.password ? { password: serverErrors.password } : {}),
        ...(serverErrors.confirm_password
          ? { confirmPassword: serverErrors.confirm_password }
          : {}),
        ...(serverErrors.notes ? { notes: serverErrors.notes } : {}),
      }));
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (pendingRequest || (formError === null && pendingRequest !== null)) {
    return (
      <div className={styles.container}>
        <div className={styles.card} style={{ maxWidth: '520px' }}>
          <div className={styles.header}>
            <h1 className={styles.title}>Approval Request Submitted</h1>
            <p className={styles.subtitle}>
              Your {pendingRequest?.requested_role} registration has been recorded and is awaiting
              Institutional Administrator approval.
            </p>
          </div>
          <div
            style={{
              padding: '14px 16px',
              backgroundColor: '#FEF3C7',
              border: '1px solid #FCD34D',
              borderRadius: '8px',
              color: '#92400E',
              fontSize: '0.9rem',
              marginBottom: '20px',
            }}
            role="status"
          >
            <strong>Status: {pendingRequest?.status || 'PENDING'}</strong>
            <div style={{ marginTop: '6px' }}>
              Once an Administrator accepts your request for{' '}
              <strong>{pendingRequest?.institution_name || 'your institution'}</strong>, you can
              sign in using username <strong>{pendingRequest?.username}</strong>.
            </div>
          </div>
          <Link to="/login" style={{ display: 'block', textDecoration: 'none' }}>
            <Button type="button" variant="primary" fullWidth>
              Return to Sign In
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.card} style={{ maxWidth: '540px' }}>
        <div className={styles.header}>
          <h1 className={styles.title}>Create Institutional Account</h1>
          <p className={styles.subtitle}>
            Register as a student using your university ID, or request Moderator / HOD access.
          </p>
        </div>

        {formError && (
          <div className={styles.errorBanner} role="alert" style={{ marginBottom: '16px' }}>
            {formError}
          </div>
        )}

        {requiresAdminApproval && (
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#FEF3C7',
              border: '1px solid #FCD34D',
              borderRadius: '8px',
              color: '#92400E',
              fontSize: '0.85rem',
              marginBottom: '16px',
            }}
            role="note"
          >
            <strong>Admin Approval Required:</strong> {role} sign-up requests remain pending until
            accepted by an Institutional Administrator.
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <Select
            id="signup-institution"
            label="Institution"
            value={institutionId}
            onChange={(e) => setInstitutionId(e.target.value)}
            options={
              institutions.length > 0
                ? institutions.map((inst) => ({
                    value: inst.id,
                    label: `${inst.name} (${inst.code})`,
                  }))
                : [{ value: '', label: 'Loading institutions...' }]
            }
            errorMessage={fieldErrors.institutionId}
            disabled={isSubmitting}
          />

          <Select
            id="signup-role"
            label="Institutional Role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as SignUpRoleOption);
              clearFieldError('role');
            }}
            options={[
              { value: 'STUDENT', label: 'Student (Immediate Access)' },
              { value: 'ADVISOR', label: 'Faculty Advisor' },
              { value: 'MENTOR', label: 'Mentor' },
              { value: 'COORDINATOR', label: 'Programme Coordinator' },
              { value: 'HOD', label: 'Head of Department (Requires Admin Approval)' },
              { value: 'MODERATOR', label: 'Moderator (Requires Admin Approval)' },
            ]}
            errorMessage={fieldErrors.role}
            disabled={isSubmitting}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <Input
              id="signup-first-name"
              label="First Name"
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                clearFieldError('firstName');
              }}
              placeholder="Alex"
              errorMessage={fieldErrors.firstName}
              required
              disabled={isSubmitting}
            />
            <Input
              id="signup-last-name"
              label="Last Name"
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                clearFieldError('lastName');
              }}
              placeholder="Rivera"
              errorMessage={fieldErrors.lastName}
              required
              disabled={isSubmitting}
            />
          </div>

          <Input
            id="signup-username"
            label="Username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              clearFieldError('username');
            }}
            placeholder="e.g. alex_rivera"
            errorMessage={fieldErrors.username}
            required
            disabled={isSubmitting}
            autoComplete="username"
          />

          <Input
            id="signup-email"
            label="Institutional Email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearFieldError('email');
            }}
            placeholder="e.g. alex.rivera@agu.edu"
            errorMessage={fieldErrors.email}
            required
            disabled={isSubmitting}
            autoComplete="email"
          />

          {role === 'STUDENT' && (
            <Input
              id="signup-registration-number"
              label="University Registration ID"
              value={registrationNumber}
              onChange={(e) => {
                setRegistrationNumber(e.target.value.toUpperCase());
                clearFieldError('registrationNumber');
              }}
              placeholder="e.g. STU-2026-0105"
              helperText="Enter the registration ID issued by your university (or leave blank to auto-assign). You can sign in directly with this ID."
              errorMessage={fieldErrors.registrationNumber}
              disabled={isSubmitting}
            />
          )}

          <Input
            id="signup-phone"
            label="Phone Number (Optional)"
            type="tel"
            value={phoneNumber}
            onChange={(e) => {
              setPhoneNumber(e.target.value);
              clearFieldError('phoneNumber');
            }}
            placeholder="+1 (555) 014-2000"
            helperText="7-15 digits; may include +, spaces, hyphens, or parentheses."
            errorMessage={fieldErrors.phoneNumber}
            disabled={isSubmitting}
            autoComplete="tel"
          />

          <Input
            id="signup-password"
            label="Password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearFieldError('password');
            }}
            placeholder="Minimum 12 characters"
            helperText="At least 12 characters including uppercase, lowercase, and a number."
            errorMessage={fieldErrors.password}
            required
            disabled={isSubmitting}
            autoComplete="new-password"
          />

          <Input
            id="signup-confirm-password"
            label="Confirm Password"
            type="password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              clearFieldError('confirmPassword');
            }}
            placeholder="Re-enter password"
            errorMessage={fieldErrors.confirmPassword}
            required
            disabled={isSubmitting}
            autoComplete="new-password"
          />

          {requiresAdminApproval && (
            <Input
              id="signup-notes"
              label="Department / Justification Notes"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clearFieldError('notes');
              }}
              placeholder="e.g. Incoming HOD for Computer Science"
              helperText="Optional context for Administrator review (up to 500 characters)."
              errorMessage={fieldErrors.notes}
              disabled={isSubmitting}
            />
          )}

          <Button type="submit" variant="primary" disabled={isSubmitting} fullWidth>
            {isSubmitting
              ? 'Submitting...'
              : requiresAdminApproval
              ? 'Submit Request for Admin Approval'
              : 'Create Account'}
          </Button>
        </form>

        <div className={styles.footer}>
          Already have an account?{' '}
          <Link to="/login" className={styles.link}>
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};
