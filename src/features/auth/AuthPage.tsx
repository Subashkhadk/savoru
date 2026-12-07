import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  Globe,
  FileText,
  Camera,
  CheckCircle2,
  AlertCircle,
  Clock,
  KeyRound,
  ArrowLeft,
  Flame,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { authService, mediaService } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTranslation } from 'react-i18next';
import { signInWithPopup } from 'firebase/auth';
import { firebaseAuth, googleAuthProvider } from '../../lib/firebase';

type AuthMode = 'login' | 'register' | 'forgot';

export default function AuthPage({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { user, isAuthenticatedActive, isPendingApproval, setSession, refreshMe, logout } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login & Register fields
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [country, setCountry] = useState('Japan');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState('');

  // Recovery fields
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'verify'>('request');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');

  // If user becomes active while viewing AuthPage (e.g. admin just approved via WebSocket)
  useEffect(() => {
    if (isAuthenticatedActive && user) {
      // keep gentle banner or allow navigation
    }
  }, [isAuthenticatedActive, user]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingAvatar(true);
    setUploadProgress(0);
    try {
      const res = await mediaService.uploadAvatar(file, (pct) => setUploadProgress(pct));
      if (res.data?.file?.url) {
        setAvatar(res.data.file.url);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authService.login({ identifier: identifier.trim(), password });
      if (res.data?.token && res.data?.user) {
        setSession(res.data.token, res.data.user);
        navigate('/');
      }
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.token && data?.user && data?.accountStatus === 'pending') {
        setSession(data.token, data.user);
        setInfoMsg(data.error);
      } else {
        setError(data?.error || 'Sign in failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const idToken = await result.user.getIdToken();
      const res = await authService.googleLogin(idToken);
      if (res.data?.token && res.data?.user) {
        setSession(res.data.token, res.data.user);
        navigate('/');
      }
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        return;
      }
      setError(
        err.response?.data?.error ||
          err?.message ||
          'Google sign-in failed. You can also sign in or register with email and password.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    if (!name.trim() || !username.trim() || !email.trim() || !password || !country.trim()) {
      setError('Please complete all required fields: full name, username, email, country, and password.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.register({
        name: name.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        password,
        country: country.trim() || 'Global',
        bio: bio.trim(),
        avatar: avatar || undefined,
        preferredLanguage: language,
      });

      if (res.data?.token && res.data?.user) {
        setSession(res.data.token, res.data.user);
        navigate('/');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Registration failed. Please verify your inputs.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authService.forgotPassword(recoveryEmail.trim());
      setInfoMsg(res.data?.message || 'Recovery request submitted.');
      setRecoveryStep('verify');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to initiate recovery.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authService.resetPassword({
        email: recoveryEmail.trim(),
        code: resetCode.trim(),
        newPassword: resetNewPassword,
      });
      setInfoMsg(res.data?.message || 'Password reset successfully!');
      setMode('login');
      setIdentifier(recoveryEmail.trim());
      setPassword('');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Invalid or expired recovery code.');
    } finally {
      setLoading(false);
    }
  };

  // Pending approval status screen
  if (user && isPendingApproval) {
    return (
      <div className="min-h-dvh w-full bg-[var(--color-brand-background,#fdfaf6)] flex flex-col items-center justify-center p-4 sm:p-8">
        <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-xl w-full max-w-lg border border-amber-200 space-y-5 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <Clock size={32} />
          </div>
          <div>
            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-black uppercase tracking-wider">
              Status: Pending Approval
            </span>
            <h1 className="text-2xl font-black text-gray-900 mt-3">Awaiting Administrator Approval</h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-2 leading-relaxed">
              Welcome, <strong>{user.name || user.username}</strong> (@{user.username}). Your registration is in the admin review queue. Protected social actions (posting, liking, commenting) are locked until an administrator approves your account.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-100 text-left text-xs space-y-1.5 text-amber-900">
            <div><strong>Email:</strong> {user.email}</div>
            <div><strong>Country:</strong> {user.country || 'Global'}</div>
            <div><strong>Live Sync:</strong> This page automatically unlocks when approved.</div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => refreshMe()}
              className="px-4 py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#122a24] transition"
            >
              <RefreshCw size={14} />
              <span>Check Approval Status</span>
            </button>
            <Link
              to="/"
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition"
            >
              Browse Feed (Read-Only)
            </Link>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2.5 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 transition"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Already active logged-in banner
  if (user && isAuthenticatedActive) {
    return (
      <div className="min-h-dvh w-full bg-[var(--color-brand-background,#fdfaf6)] flex flex-col items-center justify-center p-4 sm:p-8">
        <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-xl w-full max-w-md border border-emerald-200 text-center space-y-4">
          <img
            src={user.avatar}
            alt={user.username}
            className="w-20 h-20 rounded-2xl object-cover mx-auto ring-4 ring-emerald-50"
          />
          <div>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
              <ShieldCheck size={12} /> Approved Member
            </span>
            <h2 className="text-xl font-black text-gray-900 mt-2">{user.name || user.username}</h2>
            <p className="text-xs text-gray-500">@{user.username} • {user.email}</p>
          </div>
          <div className="flex flex-col gap-2 pt-2">
            <Link
              to="/"
              className="w-full py-2.5 rounded-xl bg-[var(--color-brand-primary)] text-white text-xs font-bold hover:bg-[#122a24] transition"
            >
              {t('auth.goToFeed')}
            </Link>
            <Link
              to="/profile"
              className="w-full py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition"
            >
              {t('auth.openMyProfile')}
            </Link>
            <button
              type="button"
              onClick={logout}
              className="w-full py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition"
            >
              {t('auth.signOutSwitch')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full bg-[var(--color-brand-background,#fdfaf6)] flex flex-col justify-between p-4 sm:p-8 overflow-x-clip">
      <div className="w-full flex items-center justify-between max-w-3xl mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900 px-3 py-2 rounded-xl bg-white border border-gray-200 shadow-2xs transition"
        >
          <ArrowLeft size={14} />
          <span>{t('common.backToFeed')}</span>
        </Link>

        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[var(--color-brand-primary)] flex items-center justify-center text-white">
            <Flame size={16} className="text-amber-300" />
          </div>
          <span className="font-black text-sm text-[var(--color-brand-primary)]">{t('brand.name')}</span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center py-6">
        <div className="bg-white p-4 sm:p-8 rounded-3xl shadow-xl w-full max-w-lg border border-amber-100/80 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 bg-gray-100 rounded-2xl text-[11px] sm:text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfoMsg(null);
              }}
              className={`min-h-[40px] py-2 px-1.5 rounded-xl transition flex items-center justify-center text-center leading-tight ${
                mode === 'login' ? 'bg-white text-[var(--color-brand-primary)] shadow-xs' : 'text-gray-500'
              }`}
            >
              {t('auth.loginTab')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setInfoMsg(null);
              }}
              className={`min-h-[40px] py-2 px-1.5 rounded-xl transition flex items-center justify-center text-center leading-tight ${
                mode === 'register' ? 'bg-white text-[var(--color-brand-primary)] shadow-xs' : 'text-gray-500'
              }`}
            >
              {t('auth.registerTab')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError(null);
                setInfoMsg(null);
              }}
              className={`min-h-[40px] py-2 px-1.5 rounded-xl transition flex items-center justify-center text-center leading-tight ${
                mode === 'forgot' ? 'bg-white text-[var(--color-brand-primary)] shadow-xs' : 'text-gray-500'
              }`}
            >
              {t('auth.forgotPassword')}
            </button>
          </div>

          <div className="text-center">
            <h1 className="text-xl sm:text-2xl font-black text-[var(--color-brand-primary)] leading-tight">
              {mode === 'login'
                ? t('auth.welcomeBack')
                : mode === 'register'
                ? t('auth.joinTitle')
                : t('auth.resetTitle')}
            </h1>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              {mode === 'login'
                ? t('auth.identifierLabel')
                : mode === 'register'
                ? t('auth.autoApprovedNote')
                : t('auth.resetTitle')}
            </p>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  {t('auth.identifierLabel')}
                </label>
                <div className="relative">
                  <User className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={t('auth.identifierPlaceholder')}
                    className="w-full ps-10 pe-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  {t('auth.passwordLabel')}
                </label>
                <div className="relative">
                  <Lock className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-10 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 focus:border-[var(--color-brand-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[var(--color-brand-primary)] text-white font-bold text-sm py-3 rounded-xl hover:bg-[#122a24] transition disabled:opacity-50"
              >
                {loading ? t('auth.signingIn') : t('auth.submitLogin')}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-gray-200" />
                <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {t('auth.orDivider')}
                </span>
                <div className="flex-grow border-t border-gray-200" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-sm flex items-center justify-center gap-2.5 transition disabled:opacity-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                </svg>
                <span>{t('auth.continueGoogle')}</span>
              </button>

              <div className="flex items-center justify-between text-xs text-gray-500 pt-1">
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-[var(--color-brand-accent)] font-semibold hover:underline"
                >
                  {t('auth.forgotPassword')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="text-[var(--color-brand-primary)] font-semibold hover:underline"
                >
                  {t('auth.needAccount')}
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              {/* Avatar Upload */}
              <div className="flex items-center gap-4 p-3 bg-gray-50 rounded-2xl border border-gray-100">
                <img
                  src={avatar || `https://i.pravatar.cc/150?u=${username || 'new_explorer'}`}
                  alt="Profile Preview"
                  className="w-14 h-14 rounded-2xl object-cover bg-gray-200 flex-shrink-0 border border-gray-200"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-gray-800">{t('auth.profilePicture')}</div>
                  <div className="text-[11px] text-gray-500 mb-1.5">
                    {uploadingAvatar ? t('auth.uploadingPercent', { percent: uploadProgress }) : t('auth.uploadHint')}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer transition">
                    <Camera size={13} />
                    <span>{avatar ? t('auth.changePhoto') : t('auth.uploadPhoto')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleAvatarFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.fullNameLabel')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Kenji Sato"
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.usernameLabel')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s+/g, '_').toLowerCase())}
                    placeholder="kenji_eats"
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.emailLabel')} *
                  </label>
                  <div className="relative">
                    <Mail className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.countryLabel')} *
                  </label>
                  <div className="relative">
                    <Globe className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                    <input
                      type="text"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder={t('auth.countryPlaceholder')}
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.passwordLabel')} (6+) *
                  </label>
                  <div className="relative">
                    <Lock className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full ps-9 pe-9 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-gray-400"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                    {t('auth.confirmPasswordLabel')} *
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  {t('auth.bioLabel')}
                </label>
                <div className="relative">
                  <FileText className="absolute start-3 top-3 text-gray-400" size={15} />
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={t('auth.bioPlaceholder')}
                    className="w-full ps-9 pe-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || uploadingAvatar}
                className="w-full bg-gradient-to-r from-[var(--color-brand-primary)] to-amber-600 text-white font-bold text-sm py-3 rounded-xl hover:opacity-95 transition disabled:opacity-50"
              >
                {loading ? t('auth.creatingAccount') : t('auth.submitRegister')}
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-gray-200" />
                <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {t('auth.orDivider')}
                </span>
                <div className="flex-grow border-t border-gray-200" />
              </div>

              <button
                type="button"
                disabled={loading || uploadingAvatar}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-sm flex items-center justify-center gap-2.5 transition disabled:opacity-50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                </svg>
                <span>{t('auth.continueGoogle')}</span>
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              {recoveryStep === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      {t('auth.emailLabel')}
                    </label>
                    <div className="relative">
                      <Mail className="absolute start-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                      <input
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full ps-10 pe-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-[var(--color-brand-primary)]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-[var(--color-brand-primary)] text-white font-bold text-sm py-3 rounded-xl hover:bg-[#122a24] transition flex items-center justify-center gap-2"
                  >
                    <KeyRound size={15} />
                    <span>{loading ? t('auth.sendingRequest') : t('auth.requestCodeBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecoveryStep('verify')}
                    className="w-full text-xs font-semibold text-gray-500 hover:text-gray-800"
                  >
                    {t('auth.haveCodeBtn')}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      {t('auth.emailLabel')}
                    </label>
                    <input
                      type="email"
                      required
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      {t('auth.recoveryCodeLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 text-sm tracking-widest font-mono border border-gray-200 rounded-xl focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                      {t('auth.newPasswordLabel')}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-3 rounded-xl transition"
                  >
                    {loading ? t('auth.resettingPassword') : t('auth.confirmResetBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecoveryStep('request')}
                    className="w-full text-xs font-semibold text-gray-500 hover:text-gray-800"
                  >
                    {t('auth.backToRequest')}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="text-center text-[11px] text-gray-400">
        {t('auth.footerTagline')}
      </div>
    </div>
  );
}
