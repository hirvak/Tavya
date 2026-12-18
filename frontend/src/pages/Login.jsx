import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';
import TavyaSplash, { shouldPlayIntroSplash } from '../components/layout/TavyaSplash';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { useAuth } from '../context/AuthContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLoginField(field, value) {
  const trimmed = value.trim();
  if (field === 'email') {
    if (!trimmed) return 'Email is required';
    if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address';
    return '';
  }
  if (field === 'password') {
    if (!value) return 'Password is required';
    return '';
  }
  return '';
}

function resolvePostLoginTarget(fromLocation, loggedInUser) {
  const isUserAdmin = loggedInUser?.role === 'ADMIN';
  const defaultTarget = isUserAdmin ? '/admin' : '/';
  const pathname =
    typeof fromLocation?.pathname === 'string' ? fromLocation.pathname : '';

  if (
    !pathname ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    pathname === '/login' ||
    pathname === '/register'
  ) {
    return defaultTarget;
  }

  // Visiting `/` while logged out should still send an ADMIN to `/admin` by default.
  if (isUserAdmin && pathname === '/') {
    return '/admin';
  }

  if (!isUserAdmin && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    return '/';
  }

  const search = typeof fromLocation?.search === 'string' ? fromLocation.search : '';
  const hash = typeof fromLocation?.hash === 'string' ? fromLocation.hash : '';
  return `${pathname}${search}${hash}`;
}

export default function Login() {
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const registeredEmail = location.state?.registeredEmail || '';
  const registeredMessage = location.state?.registeredMessage || '';
  const redirectFrom = location.state?.from;

  const [email, setEmail] = useState(registeredEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [heroReady, setHeroReady] = useState(() => !shouldPlayIntroSplash());

  const handleRevealHero = useCallback(() => {
    setHeroReady(true);
  }, []);

  useEffect(() => {
    if (registeredEmail) {
      setEmail(registeredEmail);
    }
  }, [registeredEmail]);

  const handleBlur = (field, value) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setFieldErrors((prev) => ({
      ...prev,
      [field]: validateLoginField(field, value),
    }));
  };

  const handleChange = (field, value) => {
    if (field === 'email') setEmail(value);
    if (field === 'password') setPassword(value);
    if (formError) setFormError('');
    if (sessionMessage) clearSessionMessage();

    if (touched[field]) {
      setFieldErrors((prev) => ({
        ...prev,
        [field]: validateLoginField(field, value),
      }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (sessionMessage) clearSessionMessage();

    const nextErrors = {
      email: validateLoginField('email', email),
      password: validateLoginField('password', password),
    };
    setTouched({ email: true, password: true });
    setFieldErrors(nextErrors);

    if (nextErrors.email || nextErrors.password) {
      return;
    }

    setIsSubmitting(true);
    try {
      const currentUser = await login({ email, password });
      const targetPath = resolvePostLoginTarget(redirectFrom, currentUser);
      navigate(targetPath, { replace: true });
    } catch (error) {
      if (!error.response) {
        setFormError("Can't reach the server, try again.");
      } else if (error.response.status === 401) {
        setFormError('Incorrect email or password');
      } else {
        const detail = error.response.data?.detail;
        setFormError(
          typeof detail === 'string'
            ? detail
            : 'Unable to log in right now. Please try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <TavyaSplash onRevealHero={handleRevealHero} />
      <AuthSplitLayout animateHero={heroReady}>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="type-page-title text-ink">
            Welcome back
          </h2>
          <p className="type-body-sm text-ink-secondary">
            Sign in to open your notes and audio workspace.
          </p>
        </div>

        {registeredMessage ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[12px] border border-success/30 bg-success-soft px-3.5 py-2.5 text-xs text-success-ink"
          >
            <CheckCircle2
              size={18}
              strokeWidth={1.75}
              className="text-success shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{registeredMessage}</span>
          </div>
        ) : null}

        {sessionMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-ink"
          >
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{sessionMessage}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            leftIcon={Mail}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => handleChange('email', e.target.value)}
            onBlur={(e) => handleBlur('email', e.target.value)}
            error={fieldErrors.email}
            disabled={isSubmitting}
          />

          <Input
            label="Password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            leftIcon={Lock}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => handleChange('password', e.target.value)}
            onBlur={(e) => handleBlur('password', e.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            }
          />

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-ink"
            >
              <AlertCircle
                size={16}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{formError}</span>
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
          >
            Log in
          </Button>
        </form>

        <p className="text-center text-sm text-ink-secondary">
          New to Tavya?{' '}
          <Link
            to="/register"
            className="font-medium text-accent hover:text-accent-hover underline underline-offset-2"
          >
            Create an account
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
    </>
  );
}
