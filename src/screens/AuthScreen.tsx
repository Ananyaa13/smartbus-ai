import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Mail,
} from 'lucide-react';
import { SmartBusLogo } from '../components/SmartBusLogo';
import { useAuth } from '../context/AuthContext';
import type { CommuterType } from '../types/transit';

type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthScreenProps {
  initialMode: 'login' | 'signup';
  onBack: () => void;
}

function mapFirebaseAuthError(codeOrMsg: string): {
  message: string;
  showProviderHint?: boolean;
} {
  if (codeOrMsg.includes('auth/operation-not-allowed')) {
    return {
      message:
        'Email/Password sign-in is not enabled in this Firebase project yet. You can sign in immediately using "Continue with Google" below, or enable Email/Password under Firebase Console → Authentication → Sign-in method.',
      showProviderHint: true,
    };
  }
  if (codeOrMsg.includes('auth/invalid-credential') || codeOrMsg.includes('auth/wrong-password')) {
    return { message: 'Incorrect email or password. Please check your credentials and try again.' };
  }
  if (codeOrMsg.includes('auth/user-not-found')) {
    return { message: 'No account found with this email address. Please sign up first.' };
  }
  if (codeOrMsg.includes('auth/email-already-in-use')) {
    return { message: 'An account with this email already exists. Try logging in instead.' };
  }
  if (codeOrMsg.includes('auth/weak-password')) {
    return { message: 'Password must be at least 6 characters long.' };
  }
  if (codeOrMsg.includes('auth/popup-closed-by-user')) {
    return { message: 'Google sign-in popup was closed before completing.' };
  }
  return { message: codeOrMsg };
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode,
  onBack,
}) => {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword } =
    useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [commuterType, setCommuterType] = useState<CommuterType>('office');

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showProviderHint, setShowProviderHint] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowProviderHint(false);

    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        if (!password) {
          setErrorMsg('Please enter your password.');
          setSubmitting(false);
          return;
        }
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        if (!displayName.trim()) {
          setErrorMsg('Please enter your full name.');
          setSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setSubmitting(false);
          return;
        }
        const res = await signUpWithEmail({
          email,
          password,
          displayName,
          commuterType,
        });
        if (res.verificationSent) {
          setSuccessMsg(
            'Account created! A verification link has been sent to your email.'
          );
        }
      } else {
        await resetPassword(email);
        setSuccessMsg(
          'Password reset email sent! Check your inbox and spam folder for instructions.'
        );
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      const mapped = mapFirebaseAuthError(raw);
      setErrorMsg(mapped.message);
      setShowProviderHint(Boolean(mapped.showProviderHint));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(mapFirebaseAuthError(raw).message);
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col justify-center py-8 px-4 sm:px-6">
      <div className="w-full max-w-md mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <SmartBusLogo size="sm" />
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'signup'
                  ? 'Create your account'
                  : 'Reset password'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {mode === 'login'
                ? 'Sign in to access your saved Bangalore bus routes and journeys.'
                : mode === 'signup'
                  ? 'Save favourite BMTC routes and track your daily commute.'
                  : 'Enter your email address to receive a password reset link.'}
            </p>
          </div>

          {errorMsg && (
            <div className="mb-5 bg-red-50 border border-red-200 text-red-900 rounded-xl p-3.5 text-xs sm:text-sm leading-relaxed space-y-2">
              <p>{errorMsg}</p>
              {showProviderHint && (
                <p className="text-xs text-red-800 flex items-start gap-1.5 pt-1 border-t border-red-200">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Tip: Google Sign-In below works right away without extra setup.
                  </span>
                </p>
              )}
            </div>
          )}

          {successMsg && (
            <div className="mb-5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3.5 text-xs sm:text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Google Sign-In */}
          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={googleSubmitting || submitting}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
              </button>

              <div className="relative my-5 flex items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-400 font-medium">
                  or with email
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Ananya Rao"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Commuter Profile
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    {(
                      [
                        { id: 'student', label: 'Student' },
                        { id: 'office', label: 'Office' },
                        { id: 'daily', label: 'Daily Rider' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCommuterType(opt.id)}
                        className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          commuterType === opt.id
                            ? 'bg-white text-blue-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setSuccessMsg(null);
                        setMode('forgot');
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[46px] pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-500 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleSubmitting}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Please wait...
                </>
              ) : mode === 'login' ? (
                'Log In'
              ) : mode === 'signup' ? (
                'Create Account'
              ) : (
                <>
                  <Mail className="w-4 h-4" />
                  Send Reset Link
                </>
              )}
            </button>
          </form>

          {/* Switch Mode Footer */}
          <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-600">
            {mode === 'login' && (
              <span>
                New to SmartBus AI?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setMode('signup');
                  }}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Create an account
                </button>
              </span>
            )}
            {mode === 'signup' && (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setMode('login');
                  }}
                  className="font-semibold text-blue-700 hover:underline"
                >
                  Log in
                </button>
              </span>
            )}
            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setMode('login');
                }}
                className="font-semibold text-blue-700 hover:underline"
              >
                Return to Log In
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
