import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button, Input } from '../components';
import styles from './LoginPage.module.css';

const ROLE_SHORTCUTS = [
  { username: 'student_alex', name: 'Alex Rivera', roleLabel: 'Student (Junior CS)' },
  { username: 'advisor_alice', name: 'Dr. Alice Chen', roleLabel: 'Faculty Advisor' },
  { username: 'coordinator_cora', name: 'Dr. Cora Vance', roleLabel: 'Coordinator' },
  { username: 'hod_alan', name: 'Dr. Alan Sterling', roleLabel: 'Head of Department (HOD)' },
  { username: 'admin_super', name: 'Arthur Pendelton', roleLabel: 'System Administrator' },
] as const;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard');
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    let hasValidationError = false;
    setUsernameError(null);
    setPasswordError(null);

    if (!trimmed) {
      setUsernameError('Username, institutional email, or registration ID is required.');
      hasValidationError = true;
    } else if (trimmed.length < 3) {
      setUsernameError('Identifier must be at least 3 characters.');
      hasValidationError = true;
    }

    if (!password) {
      setPasswordError('Password is required.');
      hasValidationError = true;
    }

    if (hasValidationError) {
      setError('Please provide both username and password.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      await login({ username: trimmed, password });
      navigate('/dashboard');
    } catch (err: unknown) {
      const errorMsg =
        err && typeof err === 'object' && 'payload' in err
          ? (err as { payload: { detail?: string; message?: string } }).payload.detail ||
            (err as { payload: { detail?: string; message?: string } }).payload.message
          : 'Invalid credentials. Please verify your username and password.';
      setError(errorMsg || 'Authentication failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickLogin = async (demoUsername: string) => {
    setUsernameError(null);
    setPasswordError(null);
    setError(null);
    setIsSubmitting(true);
    try {
      await login({ username: demoUsername, password: 'Password123!' });
      navigate('/dashboard');
    } catch (err: unknown) {
      const errorMsg =
        err && typeof err === 'object' && 'payload' in err
          ? (err as { payload: { detail?: string; message?: string } }).payload.detail ||
            (err as { payload: { detail?: string; message?: string } }).payload.message
          : null;
      setError(errorMsg || `Failed to authenticate ${demoUsername}. Ensure demo dataset is seeded.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>Academic Sign In</h1>
          <p className={styles.subtitle}>
            Sign in with your university registration ID, username, or institutional email
          </p>
        </div>

        {error && (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <Input
            id="username-input"
            label="Institutional Username or ID (Email / Reg. No.)"
            type="text"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              if (usernameError) setUsernameError(null);
            }}
            placeholder="e.g. STU-2026-0002, student_alex, or alex@agu.edu"
            helperText="Students may sign in using their university-assigned Registration ID."
            errorMessage={usernameError || undefined}
            required
            disabled={isSubmitting}
            autoComplete="username"
          />

          <Input
            id="password-input"
            label="Password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passwordError) setPasswordError(null);
            }}
            placeholder="••••••••••••"
            errorMessage={passwordError || undefined}
            required
            disabled={isSubmitting}
            autoComplete="current-password"
          />

          <div className={styles.actions}>
            <Link to="/forgot-password" className={styles.link}>
              Forgot password?
            </Link>
            <Link to="/signup" className={styles.link}>
              Create account / Sign Up
            </Link>
          </div>

          <Button
            type="submit"
            variant="primary"
            disabled={isSubmitting}
            fullWidth
          >
            {isSubmitting ? 'Authenticating...' : 'Sign In'}
          </Button>
        </form>

        <div className={styles.quickLoginSection} aria-label="Role shortcuts">
          <div className={styles.quickLoginHeader}>
            <span className={styles.quickLoginTitle}>Quick Role Access (5 Roles)</span>
            <span className={styles.quickLoginHint}>Demo pw: Password123!</span>
          </div>
          <div className={styles.quickLoginGrid}>
            {ROLE_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut.username}
                type="button"
                className={styles.quickLoginBtn}
                onClick={() => handleQuickLogin(shortcut.username)}
                disabled={isSubmitting}
              >
                <span className={styles.quickLoginName}>{shortcut.name}</span>
                <span className={styles.quickLoginRole}>{shortcut.roleLabel}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.footer}>
          Protected by JWT bearer authentication and multi-tenant isolation.
        </div>
      </div>
    </div>
  );
};
