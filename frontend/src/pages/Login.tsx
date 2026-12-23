import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { MessageSquare, LogIn, Key, Mail, ShieldAlert, CheckCircle2, UserPlus, ArrowRight } from 'lucide-react';

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [error, setError] = useState('');
  const [notRegistered, setNotRegistered] = useState(false);
  const [loading, setLoading] = useState(false);

  const { user, login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate(user.role === 'ADMIN' ? '/admin' : '/chat', { replace: true });
    }
  }, [user, navigate]);

  const handleCheckEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotRegistered(false);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;

    setLoading(true);
    try {
      const checkRes = await api.post('/auth/check-email', { email: cleanEmail });
      if (checkRes.data?.registered) {
        setStep('password');
      } else {
        setNotRegistered(true);
        setError('You are not registered yet. Please register first to log in.');
      }
    } catch (err: any) {
      if (err.response?.status === 404) {
        // Fallback if backend route isn't updated yet: proceed to password step
        setStep('password');
      } else {
        setError(err.response?.data?.error || 'Unable to verify email with the server. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotRegistered(false);
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const res = await api.post('/auth/login', { email: cleanEmail, password });
      login(res.data.token, res.data.user);
      if (res.data.user.role === 'ADMIN') {
        navigate('/admin');
      } else {
        navigate('/chat');
      }
    } catch (err: any) {
      const status = err.response?.status;
      const code = err.response?.data?.code;

      if (code === 'NOT_REGISTERED' || (status === 404 && err.response?.data?.error)) {
        setStep('email');
        setNotRegistered(true);
        setError('You are not registered yet. Please register first to log in.');
      } else if (status === 401) {
        setError(err.response?.data?.error || 'Incorrect password. Please try again.');
      } else {
        setError(err.response?.data?.error || 'Unable to connect to the server. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-main flex items-center justify-center p-4">
      <div className="max-w-md w-full saas-card p-8 rounded-2xl shadow-sm border border-subtle">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-xl hero-gradient mx-auto flex items-center justify-center shadow-md mb-4 text-white">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-heading tracking-tight">College AI Assistant</h1>
          <p className="text-xs text-body mt-1">
            {step === 'email'
              ? 'Enter your email to check your account'
              : 'Account verified — enter your password to sign in'}
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs space-y-2">
            <div className="flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
            {notRegistered && (
              <div>
                <Link
                  to={`/register?email=${encodeURIComponent(email.trim())}`}
                  className="inline-flex items-center space-x-1.5 font-semibold text-primary hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Please register with this email →</span>
                </Link>
              </div>
            )}
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleCheckEmail} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-heading mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-muted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                    setNotRegistered(false);
                  }}
                  placeholder="Enter your email"
                  className="w-full saas-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !email.trim()}
              className="w-full py-3 px-4 rounded-xl btn-primary flex items-center justify-center space-x-2 shadow-sm transition-all disabled:opacity-50 mt-2"
            >
              <span>{loading ? 'Checking Account...' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span className="font-semibold text-heading truncate">{email.trim().toLowerCase()}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setPassword('');
                  setError('');
                }}
                className="text-primary font-semibold hover:underline flex-shrink-0 ml-2"
              >
                Change
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-heading mb-1.5">Password</label>
              <div className="relative">
                <Key className="w-4 h-4 absolute left-3.5 top-3.5 text-muted" />
                <input
                  type="password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full saas-input pl-10 pr-4 py-2.5 rounded-xl text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl btn-primary flex items-center justify-center space-x-2 shadow-sm transition-all disabled:opacity-50 mt-2"
            >
              <LogIn className="w-4 h-4" />
              <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>
        )}

        <div className="mt-6 text-center text-xs text-body">
          Don't have an account?{' '}
          <Link
            to={email.trim() ? `/register?email=${encodeURIComponent(email.trim())}` : '/register'}
            className="text-primary font-semibold hover:underline"
          >
            Register here
          </Link>
        </div>
      </div>
    </div>
  );
};
