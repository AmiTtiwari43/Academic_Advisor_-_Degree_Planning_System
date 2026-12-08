import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import { Button, Input, Select } from '../components';
import { useAuth } from '../context/AuthContext';
import { InstitutionSummary, Role, SignUpRequestItem } from '../types';
import styles from './LoginPage.module.css';

type SignUpRoleOption = Exclude<Role, 'ADMIN'>;

interface FieldErrors {
  firstName?: string;
  lastName?: string;
  username?: string;
  email?: string;
  institutionId?: string;
  registrationNumber?: string;
  password?: string;
  confirmPassword?: string;
}

const USERNAME_REGEX = /^[A-Za-z0-9._-]{3,150}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;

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
    if (!firstName.trim()) errs.firstName = 'First name is required.';
    if (!lastName.trim()) errs.lastName = 'Last name is required.';
    if (!institutionId) errs.institutionId = 'Please select an institution.';

    if (!USERNAME_REGEX.test(username.trim())) {
      errs.username = 'Username must be at least 3 characters (letters, numbers, ., _, -).';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      errs.email = 'Please enter a valid institutional email address.';
    }
    if (registrationNumber.trim() && !REG_ID_REGEX.test(registrationNumber.trim())) {
      errs.registrationNumber =
        'Registration ID must be 3-64 characters (letters, numbers, hyphens, underscores).';
    }

    if (password.length < 12) {
      errs.password = 'Password must be at least 12 characters long.';
    } else if (/^\d+$/.test(password)) {
      errs.password = 'Password cannot be entirely numeric.';
    } else if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      errs.password = 'Password must include uppercase, lowercase, and numeric characters.';
    }

    if (confirmPassword !== password) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    return errs;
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
      const payload =
        err && typeof err === 'object' && 'payload' in err
          ? (err as { payload: Record<string, unknown> }).payload
          : null;
      if (payload) {
        const msg =
          (typeof payload.detail === 'string' && payload.detail) ||
          (typeof payload.message === 'string' && payload.message) ||
          Object.values(payload).flat().join(' ');
        setFormError(msg || 'Registration failed. Please check your details.');
      } else {
        setFormError('Registration failed. Please verify your details.');
      }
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
            onChange={(e) => setRole(e.target.value as SignUpRoleOption)}
            options={[
              { value: 'STUDENT', label: 'Student (Immediate Access)' },
              { value: 'ADVISOR', label: 'Faculty Advisor' },
              { value: 'MENTOR', label: 'Mentor' },
              { value: 'COORDINATOR', label: 'Programme Coordinator' },
              { value: 'HOD', label: 'Head of Department (Requires Admin Approval)' },
              { value: 'MODERATOR', label: 'Moderator (Requires Admin Approval)' },
            ]}
            disabled={isSubmitting}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <Input
              id="signup-first-name"
              label="First Name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Alex"
              errorMessage={fieldErrors.firstName}
              required
              disabled={isSubmitting}
            />
            <Input
              id="signup-last-name"
              label="Last Name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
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
            onChange={(e) => setUsername(e.target.value)}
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
            onChange={(e) => setEmail(e.target.value)}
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
              onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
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
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="+1-555-0142"
            disabled={isSubmitting}
          />

          <Input
            id="signup-password"
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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
            onChange={(e) => setConfirmPassword(e.target.value)}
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
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Incoming HOD for Computer Science"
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
