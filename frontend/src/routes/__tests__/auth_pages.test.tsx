import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { LoginPage } from '../LoginPage';
import { SignUpPage } from '../SignUpPage';
import { ForgotPasswordPage } from '../ForgotPasswordPage';
import { ResetPasswordPage } from '../ResetPasswordPage';
import { AccessDeniedPage } from '../AccessDeniedPage';
import { AuthProvider } from '../../context/AuthContext';
import { authApi } from '../../api/auth';

vi.mock('../../api/auth', () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    getMe: vi.fn().mockRejectedValue(new Error('Not logged in')),
    getInstitutions: vi.fn().mockResolvedValue([
      { id: 'inst-1', name: 'Alpha University', code: 'ALPHA', domain: 'alpha.edu' },
    ]),
    requestPasswordReset: vi.fn().mockResolvedValue({ detail: 'Sent' }),
    confirmPasswordReset: vi.fn().mockResolvedValue({ detail: 'Success' }),
  },
}));

describe('Authentication Pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders LoginPage with accessible inputs and forgot password link', () => {
    render(
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    );

    expect(screen.getByRole('heading', { name: /academic sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/institutional username or id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /forgot password\?/i })).toBeInTheDocument();
  });

  it('handles LoginPage form submission and error state', async () => {
    (authApi.login as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
      payload: { detail: 'Invalid credentials.' },
    });

    render(
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    );

    fireEvent.change(screen.getByLabelText(/institutional username or id/i), {
      target: { value: 'baduser' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: 'wrongpass' },
    });

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid credentials.');
    });
  });

  it('renders ForgotPasswordPage and displays anti-enumeration success message', async () => {
    render(
      <BrowserRouter>
        <ForgotPasswordPage />
      </BrowserRouter>
    );

    expect(screen.getByRole('heading', { name: /reset password/i })).toBeInTheDocument();
    const emailInput = screen.getByLabelText(/institutional email/i);
    expect(emailInput).toBeInTheDocument();

    fireEvent.change(emailInput, { target: { value: 'student@alpha.edu' } });
    fireEvent.click(screen.getByRole('button', { name: /send recovery link/i }));

    await waitFor(() => {
      expect(screen.getByText(/If an account with/i)).toBeInTheDocument();
      expect(screen.getByText('student@alpha.edu')).toBeInTheDocument();
    });
  });

  it('renders ResetPasswordPage and enforces password match validation', async () => {
    render(
      <MemoryRouter initialEntries={['/reset-password?uid=MQ&token=test-token-123']}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /set new password/i })).toBeInTheDocument();

    const newPassInput = screen.getByLabelText(/^new password/i);
    const confirmPassInput = screen.getByLabelText(/confirm new password/i);

    fireEvent.change(newPassInput, { target: { value: 'Password123!' } });
    fireEvent.change(confirmPassInput, { target: { value: 'MismatchPassword!' } });

    fireEvent.click(screen.getByRole('button', { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
    });
  });

  it('renders AccessDeniedPage with 403 message and dashboard action', () => {
    render(
      <BrowserRouter>
        <AccessDeniedPage />
      </BrowserRouter>
    );

    expect(screen.getByText(/403 — Access Denied/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /return to dashboard/i })).toBeInTheDocument();
  });

  it('allows student login using university Registration ID and provides Sign Up link', async () => {
    (authApi.login as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: '10',
      username: 'alex_student',
      email: 'alex@alpha.edu',
      first_name: 'Alex',
      last_name: 'Rivera',
      preferred_name: 'Alex',
      phone_number: '',
      registration_number: 'STU-2026-0005',
      memberships: [],
      is_staff: false,
      is_superuser: false,
      access: 'jwt-access-token',
      refresh: 'jwt-refresh-token',
    });

    render(
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    );

    expect(screen.getByRole('link', { name: /create account \/ sign up/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/institutional username or id/i), {
      target: { value: 'STU-2026-0005' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: 'StrongPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith({
        username: 'STU-2026-0005',
        password: 'StrongPassword123!',
      });
    });
  });

  it('renders 5 role login shortcuts on LoginPage and authenticates on click', async () => {
    (authApi.login as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: '2',
      username: 'advisor_alice',
      email: 'alice.chen@agu.edu',
      first_name: 'Dr. Alice',
      last_name: 'Chen',
      preferred_name: 'Dr. Chen',
      phone_number: '',
      registration_number: 'FAC-2026-0003',
      memberships: [{ institution_id: 'inst-1', institution_name: 'Alpha University', institution_code: 'ALPHA', role: 'ADVISOR' }],
      is_staff: true,
      is_superuser: false,
      access: 'jwt-access-token',
      refresh: 'jwt-refresh-token',
    });

    render(
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    );

    expect(screen.getByText(/quick role access \(5 roles\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /alex rivera/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dr\. alice chen/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dr\. cora vance/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dr\. alan sterling/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /arthur pendelton/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /dr\. alice chen/i }));

    await waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith({
        username: 'advisor_alice',
        password: 'Password123!',
      });
    });
  });

  it('validates SignUpPage fields and submits Mentor approval request', async () => {
    (authApi.register as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      requires_approval: true,
      request_status: 'PENDING',
      signup_request: {
        id: 'req-1',
        institution: 'inst-1',
        institution_name: 'Aurelia University of Science & Technology',
        institution_code: 'AUST',
        user: '22',
        username: 'new_mentor',
        email: 'new_mentor@aust.edu',
        first_name: 'Morgan',
        last_name: 'Lee',
        requested_role: 'MENTOR',
        status: 'PENDING',
        registration_number: '',
        notes: '',
        review_notes: '',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    });

    render(
      <BrowserRouter>
        <AuthProvider>
          <SignUpPage />
        </AuthProvider>
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Alpha University/i })).toBeInTheDocument();
    });

    // Submit empty form to trigger validation
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/please fix the highlighted fields/i)).toBeInTheDocument();

    // Select MENTOR role
    fireEvent.change(screen.getByLabelText(/institutional role/i), {
      target: { value: 'MENTOR' },
    });
    expect(screen.getByText(/approval required:/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Morgan' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Lee' } });
    fireEvent.change(screen.getByLabelText(/^username/i), { target: { value: 'new_mentor' } });
    fireEvent.change(screen.getByLabelText(/institutional email/i), {
      target: { value: 'new_mentor@aust.edu' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPassword123!' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'StrongPassword123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /submit request for admin approval/i }));

    expect(await screen.findByRole('heading', { name: /approval request submitted/i })).toBeInTheDocument();
    expect(screen.getByText(/status: pending/i)).toBeInTheDocument();
  });

  it('validates phone number and all SignUpPage and LoginPage fields client-side', async () => {
    const { unmount } = render(
      <BrowserRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </BrowserRouter>
    );

    fireEvent.change(screen.getByLabelText(/institutional username or id/i), {
      target: { value: 'invalid user!' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: '123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/identifier cannot contain spaces\./i)).toBeInTheDocument();
    expect(screen.getByText(/password must be at least 6 characters\./i)).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();

    unmount();

    render(
      <BrowserRouter>
        <AuthProvider>
          <SignUpPage />
        </AuthProvider>
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Alpha University/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Alex99' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Rivera' } });
    fireEvent.change(screen.getByLabelText(/^username/i), { target: { value: 'alex_rivera' } });
    fireEvent.change(screen.getByLabelText(/institutional email/i), {
      target: { value: 'alex@alpha.edu' },
    });
    fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: 'abc12' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPassword123!' },
    });
    fireEvent.change(screen.getByLabelText(/confirm password/i), {
      target: { value: 'StrongPassword123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText(/phone number may only contain digits, spaces, \(\), \., -, and an optional leading \+\./i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/first name must start with a letter/i)
    ).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });
});
