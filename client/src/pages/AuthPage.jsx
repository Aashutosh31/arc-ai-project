// client/src/pages/AuthPage.jsx

import React, { useEffect, useState } from 'react';
import Icon from '../components/ui/Icon';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { API_URL } from '../config';

const PageWrapper = styled.main`
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: clamp(24px, 6vw, 72px) clamp(16px, 5vw, 48px);
  background: var(--background);
  color: var(--foreground);
`;

const AuthLayout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
  align-items: start;
  gap: clamp(32px, 8vw, 104px);
  width: min(100%, 880px);

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    width: min(100%, 400px);
    gap: 24px;
  }
`;

const Intro = styled.header`
  padding-top: 24px;

  @media (max-width: 720px) { padding-top: 0; }
`;

const Title = styled.p`
  margin: 0;
  font-size: var(--text-display);
  font-weight: 700;
  letter-spacing: -0.055em;
  line-height: 1.05;
`;

const Subtitle = styled.p`
  max-width: 29ch;
  margin: 16px 0 0;
  color: var(--foreground-muted);
  font-size: 16px;
  line-height: 1.55;
`;

const AuthContainer = styled.section`
  color: var(--foreground);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: clamp(20px, 5vw, 36px);
`;

const FormTitle = styled.h1`
  margin: 0 0 22px;
  font-size: var(--text-title);
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.25;
`;

const Form = styled.form`
  display: grid;
  gap: 16px;
`;

const InputGroup = styled.div`
  display: grid;
  gap: 7px;
`;

const InputLabel = styled.label`
  font-size: 14px;
  font-weight: 600;
`;

const InputWrapper = styled.div`
  position: relative;
`;

const Input = styled.input`
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  padding-right: ${({ $password }) => ($password ? '76px' : '12px')};
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--background);
  color: var(--foreground);
  font-size: 16px;
`;

const PasswordToggle = styled.button`
  position: absolute;
  top: 4px;
  right: 4px;
  bottom: 4px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  color: var(--foreground-muted);
  font-size: 13px;
  cursor: pointer;

  &:hover { color: var(--foreground); background: var(--surface-elevated); }
`;

const strengthColor = (strength) =>
  strength < 33 ? 'var(--destructive)' : strength < 66 ? 'var(--warning)' : 'var(--success)';

const PasswordStrengthBar = styled.div`
  height: 3px;
  background: var(--border-strong);
  border-radius: 2px;
  overflow: hidden;

  &::after {
    content: '';
    display: block;
    height: 100%;
    width: ${({ $strength }) => $strength}%;
    background: ${({ $strength }) => strengthColor($strength)};
  }
`;

const PasswordStrengthText = styled.span`
  font-size: 13px;
  color: var(--foreground-muted);
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 9px;
  width: fit-content;
  min-height: 28px;
  color: var(--foreground-muted);
  font-size: 14px;
  cursor: pointer;
`;

const Checkbox = styled.input`
  width: 17px;
  height: 17px;
  accent-color: var(--primary);
  cursor: pointer;
`;

const ErrorMessage = styled.div`
  border-inline-start: 2px solid var(--destructive);
  margin-bottom: 16px;
  padding: 8px 12px;
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  background: var(--error-surface);
  svg { flex: none; margin-top: 2px; }
  color: var(--foreground);
  font-size: 14px;
  overflow-wrap: anywhere;
`;

const ButtonGroup = styled.div`
  display: grid;
  gap: 9px;
`;

const Button = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: var(--radius-sm);
  background: var(--primary);
  color: var(--primary-foreground);
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) { filter: brightness(1.08); }
  &:disabled { opacity: 0.65; cursor: not-allowed; }
`;

const GoogleButton = styled(Button)`
  border: 1px solid var(--border-strong);
  background: transparent;
  color: var(--foreground);

  &:hover:not(:disabled) { background: var(--background); }
`;

const SecondaryButton = styled(Button)`
  background: transparent;
  color: var(--foreground-muted);

  &:hover:not(:disabled) { color: var(--foreground); }
`;

const ToggleText = styled.p`
  margin: 16px 0 0;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  font-size: 14px;
  color: var(--foreground-muted);
`;

const ToggleLink = styled(Link)`
  color: var(--accent-soft);
  text-decoration: underline;
  text-underline-offset: 3px;
`;

const AuthPage = ({ isRegister }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [passwordStrength, setPasswordStrength] = useState(0);
  
  const navigate = useNavigate();
  // Same-origin /api proxy in production; direct backend in dev. See config.js.
  // (API_URL is imported at the top of this file.)

  // Calculate password strength
  const calculatePasswordStrength = (pass) => {
    let strength = 0;
    if (pass.length >= 8) strength += 25;
    if (pass.length >= 12) strength += 15;
    if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) strength += 20;
    if (/\d/.test(pass)) strength += 20;
    if (/[^a-zA-Z0-9]/.test(pass)) strength += 20;
    return Math.min(strength, 100);
  };

  const handlePasswordChange = (e) => {
    const newPassword = e.target.value;
    setPassword(newPassword);
    if (isRegister && newPassword) {
      setPasswordStrength(calculatePasswordStrength(newPassword));
    }
  };

  const getPasswordStrengthLabel = () => {
    if (passwordStrength < 33) return 'Weak';
    if (passwordStrength < 66) return 'Medium';
    return 'Strong';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const endpoint = isRegister ? 'register' : 'login';
    const data = { email, password };
    if (isRegister) data.username = username;

    try {
      const res = await axios.post(`${API_URL}/api/auth/${endpoint}`, data, { withCredentials: true });
      const { _id, authType, authProvider, googleLinked, creditsRemaining, username: returnedUsername } = res.data;
      
      localStorage.setItem('userId', _id);
      localStorage.setItem('authType', authType || 'user');
      localStorage.setItem('authProvider', authProvider || 'local');
      localStorage.setItem('googleLinked', String(Boolean(googleLinked)));
      localStorage.setItem('creditsRemaining', String(creditsRemaining ?? 0));
      if (returnedUsername) {
        localStorage.setItem('username', returnedUsername);
      }
      
      if (rememberMe) {
        localStorage.setItem('rememberMe', 'true');
      }
      
      navigate('/dashboard');
      window.location.reload();
    } catch (err) {
      setError(err.response?.data?.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestAccess = async () => {
    setError('');
    setLoading(true);

    try {
      const res = await axios.post(`${API_URL}/api/auth/guest`, {}, { withCredentials: true });
      const { _id, authType, creditsRemaining, username } = res.data;

      localStorage.setItem('userId', _id);
      localStorage.setItem('authType', authType || 'guest');
      localStorage.setItem('authProvider', 'guest');
      localStorage.setItem('googleLinked', 'false');
      localStorage.setItem('creditsRemaining', String(creditsRemaining || 0));
      localStorage.setItem('username', username || 'Guest');

      navigate('/dashboard');
      window.location.reload();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to start guest session.');
    } finally {
      setLoading(false);
    }
  };

  const persistAuthSession = (authPayload) => {
    const responsePayload = authPayload?.payload || authPayload;
    const user = responsePayload?.user || responsePayload;

    if (!user?._id) return;

    localStorage.setItem('userId', user._id);
    localStorage.setItem('authType', user.authType || 'user');
    localStorage.setItem('authProvider', user.authProvider || 'google');
    localStorage.setItem('googleLinked', String(Boolean(user.googleLinked)));
    localStorage.setItem('creditsRemaining', String(user.creditsRemaining ?? 0));
    localStorage.setItem('username', user.username || 'User');
  };

  useEffect(() => {
    const finishGoogleLogin = () => {
      // Hard navigation (not SPA navigate + reload): guarantees the reload
      // lands on /dashboard and the SocketProvider re-bootstraps against the
      // new first-party session cookie instead of stale guest/user state.
      window.location.assign('/dashboard');
    };

    const handleGoogleMessage = (event) => {
      // Fast path when the popup's opener survived (postMessage origin is
      // this frontend origin — the popup lands on /auth/callback here).
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== 'arc-ai-google-auth-success') return;

      persistAuthSession(event.data.payload);
      finishGoogleLogin();
    };

    // PRIMARY path: Google's pages send Cross-Origin-Opener-Policy, which
    // severs window.opener — the popup's postMessage often never arrives.
    // localStorage is shared same-origin across windows; when the popup
    // finishes the ticket exchange it writes the session here, firing this
    // `storage` event in THIS window.
    const handleStorage = (event) => {
      if (event.key !== 'authProvider' && event.key !== 'userId') return;
      const authProvider = localStorage.getItem('authProvider');
      const authType = localStorage.getItem('authType');
      // Only treat as a completed Google sign-in — not the guest bootstrap
      // that also writes userId/authType on page load.
      if (authProvider === 'google' || (authType === 'user' && authProvider !== 'guest')) {
        finishGoogleLogin();
      }
    };

    window.addEventListener('message', handleGoogleMessage);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('message', handleGoogleMessage);
      window.removeEventListener('storage', handleStorage);
    };
  }, [navigate]);

  const handleGoogleAuth = async () => {
    setError('');
    setLoading(true);

    try {
      const res = await axios.get(`${API_URL}/api/auth/google/url`, { withCredentials: true });
      const { url } = res.data;

      if (!url) {
        throw new Error('Google auth URL missing.');
      }

      const popup = window.open(url, 'arc-ai-google-auth', 'width=520,height=720');
      if (!popup) {
        throw new Error('Popup blocked by the browser. Please allow popups and try again.');
      }

      setLoading(false);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to start Google sign-in.');
      setLoading(false);
    }
  };

  return (
    <PageWrapper className="arc-auth-screen">
      <AuthLayout>
        <Intro>
          <Title>ARC-AI</Title>
          <Subtitle>An AI workspace for research, writing, and everyday tasks.</Subtitle>
        </Intro>
        <AuthContainer aria-labelledby="auth-title">
          <FormTitle id="auth-title">{isRegister ? 'Create an account' : 'Sign in'}</FormTitle>
          {error && <ErrorMessage role="alert"><Icon name="alert" />{error}</ErrorMessage>}

          <Form onSubmit={handleSubmit} aria-busy={loading}>
            {isRegister && (
              <InputGroup>
                <InputLabel htmlFor="username">Username</InputLabel>
                <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" />
              </InputGroup>
            )}

            <InputGroup>
              <InputLabel htmlFor="email">Email</InputLabel>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </InputGroup>

            <InputGroup>
              <InputLabel htmlFor="password">Password</InputLabel>
              <InputWrapper>
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={handlePasswordChange}
                  required
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  $password
                />
                <PasswordToggle
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-controls="password"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </PasswordToggle>
              </InputWrapper>
              {isRegister && password && (
                <>
                  <PasswordStrengthBar $strength={passwordStrength} />
                  <PasswordStrengthText>Password strength: {getPasswordStrengthLabel()}</PasswordStrengthText>
                </>
              )}
            </InputGroup>

            {!isRegister && (
              <CheckboxLabel htmlFor="rememberMe">
                <Checkbox
                  type="checkbox"
                  id="rememberMe"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Remember this device
              </CheckboxLabel>
            )}

            <ButtonGroup>
              <Button type="submit" disabled={loading}>
                {loading ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
              </Button>
              <GoogleButton type="button" onClick={handleGoogleAuth} disabled={loading}>Continue with Google</GoogleButton>
              <SecondaryButton type="button" onClick={handleGuestAccess} disabled={loading}>Continue as guest</SecondaryButton>
            </ButtonGroup>
          </Form>

          <ToggleText>
            {isRegister ? 'Already have an account? ' : 'New to ARC-AI? '}
            {loading ? (isRegister ? 'Sign in' : 'Create an account') : (
              <ToggleLink to={isRegister ? '/login' : '/register'}>
                {isRegister ? 'Sign in' : 'Create an account'}
              </ToggleLink>
            )}
          </ToggleText>
        </AuthContainer>
      </AuthLayout>
    </PageWrapper>
  );
};

export default AuthPage;
