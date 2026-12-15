import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateRegisterField(field, value, allValues) {
  if (field === 'name') {
    const trimmed = value.trim();
    if (!trimmed) return 'Full name is required';
    if (trimmed.length < 2) return 'Full name must be at least 2 characters';
    if (trimmed.length > 100) return 'Full name must be 100 characters or less';
    return '';
  }

  if (field === 'email') {
    const trimmed = value.trim();
    if (!trimmed) return 'Email is required';
    if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address';
    return '';
  }

  if (field === 'password') {
    if (!value) return 'Password is required';
    if (value.length < 8) return 'Password must be at least 8 characters';
    if (value.length > 128) return 'Password must be 128 characters or less';
    return '';
  }

  if (field === 'confirmPassword') {
    if (!value) return 'Please confirm your password';
    if (value !== allValues.password) return 'Passwords do not match';
    return '';
  }

  return '';
}

export default function Register() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [values, setValues] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
  });
  const [fieldErrors, setFieldErrors] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [isDuplicateEmail, setIsDuplicateEmail] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleBlur = (field, value) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setFieldErrors((prev) => ({
      ...prev,
      [field]: validateRegisterField(field, value, values),
    }));
  };

  const handleChange = (field, value) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);

    if (formError) setFormError('');
    if (field === 'email' && isDuplicateEmail) setIsDuplicateEmail(false);

    if (touched[field]) {
      setFieldErrors((prev) => ({
        ...prev,
        [field]: validateRegisterField(field, value, nextValues),
      }));
    }

    if (field === 'password' && touched.confirmPassword) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword: validateRegisterField(
          'confirmPassword',
          nextValues.confirmPassword,
          nextValues
        ),
      }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setIsDuplicateEmail(false);

    const nextErrors = {
      name: validateRegisterField('name', values.name, values),
      email: validateRegisterField('email', values.email, values),
      password: validateRegisterField('password', values.password, values),
      confirmPassword: validateRegisterField(
        'confirmPassword',
        values.confirmPassword,
        values
      ),
    };

    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
    });
    setFieldErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        name: values.name,
        email: values.email,
        password: values.password,
      });

      showToast({
        title: 'Account created',
        message: 'You can now log in with your email and password.',
        variant: 'success',
      });

      navigate('/login', {
        replace: true,
        state: {
          registeredEmail: values.email.trim().toLowerCase(),
          registeredMessage: 'Account created. Please log in to continue.',
        },
      });
    } catch (error) {
      if (!error.response) {
        setFormError("Can't reach the server, try again.");
      } else if (error.response.status === 409) {
        setIsDuplicateEmail(true);
        setFieldErrors((prev) => ({
          ...prev,
          email: 'This email is already registered',
        }));
      } else if (
        error.response.status === 422 &&
        Array.isArray(error.response.data?.detail)
      ) {
        const apiFieldErrors = {};
        for (const item of error.response.data.detail) {
          const fieldName = item.loc?.[item.loc.length - 1];
          if (fieldName && ['name', 'email', 'password'].includes(fieldName)) {
            apiFieldErrors[fieldName] = item.msg;
          }
        }
        if (Object.keys(apiFieldErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...apiFieldErrors }));
        } else {
          setFormError('Please check your details and try again.');
        }
      } else {
        const detail = error.response.data?.detail;
        setFormError(
          typeof detail === 'string'
            ? detail
            : 'Unable to create account right now. Please try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-serif text-[28px] font-semibold text-ink tracking-tight leading-tight">
            Create an account
          </h2>
          <p className="text-sm text-ink-secondary">
            Start writing on Studio Paper in seconds.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Full name"
            name="name"
            type="text"
            autoComplete="name"
            leftIcon={User}
            placeholder="Hirva Patel"
            value={values.name}
            onChange={(e) => handleChange('name', e.target.value)}
            onBlur={(e) => handleBlur('name', e.target.value)}
            error={fieldErrors.name}
            disabled={isSubmitting}
          />

          <div className="space-y-1">
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              leftIcon={Mail}
              placeholder="you@example.com"
              value={values.email}
              onChange={(e) => handleChange('email', e.target.value)}
              onBlur={(e) => handleBlur('email', e.target.value)}
              error={fieldErrors.email}
              disabled={isSubmitting}
            />
            {isDuplicateEmail ? (
              <p className="text-xs text-ink-secondary">
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="font-medium text-accent hover:text-accent-hover underline underline-offset-2"
                >
                  Log in instead
                </Link>
              </p>
            ) : null}
          </div>

          <Input
            label="Password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            leftIcon={Lock}
            placeholder="Create a password"
            hint="At least 8 characters"
            value={values.password}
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

          <Input
            label="Confirm password"
            name="confirmPassword"
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            leftIcon={Lock}
            placeholder="Re-enter your password"
            value={values.confirmPassword}
            onChange={(e) => handleChange('confirmPassword', e.target.value)}
            onBlur={(e) => handleBlur('confirmPassword', e.target.value)}
            error={fieldErrors.confirmPassword}
            disabled={isSubmitting}
            rightElement={
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? 'Hide confirm password'
                    : 'Show confirm password'
                }
                className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
              >
                {showConfirmPassword ? (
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
              className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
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
            fullWidth
            loading={isSubmitting}
          >
            Create account
          </Button>
        </form>

        <p className="text-center text-sm text-ink-secondary">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-accent hover:text-accent-hover underline underline-offset-2"
          >
            Log in
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
