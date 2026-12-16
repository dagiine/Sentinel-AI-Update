import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, LogIn, Play, ShieldCheck, UserPlus, X } from 'lucide-react';
import {
  AuthActionResult,
  registerWithCredentials,
  signInWithCredentials,
} from '../lib/firebase';
import { useLang } from '../lib/i18n';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  googleLoading: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<AuthActionResult>;
  onContinueDemo: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  googleLoading,
  onClose,
  onGoogleSignIn,
  onContinueDemo,
}) => {
  const { lang } = useLang();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    msg: string;
    needsProviderEnable?: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setFeedback(null);
    }
  }, [open, initialMode]);

  if (!open || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res =
      mode === 'register'
        ? await registerWithCredentials(identifier, password, displayName)
        : await signInWithCredentials(identifier, password);
    setSubmitting(false);
    setFeedback(res);
    if (res.ok) {
      setPassword('');
      onClose();
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 }}
      className="z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'en' ? 'Sign in and sign up' : 'Нэвтрэх болон бүртгүүлэх'}
    >
      <div className="w-full max-w-[440px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] p-4 sm:p-5 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-[#e7e4de] dark:border-[#262523]">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#161616] dark:text-[#efece6]">
            <ShieldCheck className="w-4 h-4 text-[#237a4b] dark:text-[#5fb477]" />
            <span>{lang === 'en' ? 'SENTINEL AI Account' : 'SENTINEL AI Бүртгэл'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#65635e] dark:text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6] hover:bg-[#f7f5f0] dark:hover:bg-[#161616] cursor-pointer"
            aria-label={lang === 'en' ? 'Close' : 'Хаах'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Login | Register Switch Tabs */}
        <div className="flex border-b border-[#e7e4de] dark:border-[#262523]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setFeedback(null);
            }}
            className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              mode === 'login'
                ? 'border-[#161616] text-[#161616] dark:border-[#efece6] dark:text-[#efece6]'
                : 'border-transparent text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6]'
            }`}
          >
            {lang === 'en' ? 'Sign In' : 'Нэвтрэх'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setFeedback(null);
            }}
            className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              mode === 'register'
                ? 'border-[#161616] text-[#161616] dark:border-[#efece6] dark:text-[#efece6]'
                : 'border-transparent text-[#8e8c87] hover:text-[#161616] dark:hover:text-[#efece6]'
            }`}
          >
            {lang === 'en' ? 'Sign Up' : 'Шинэ бүртгэл үүсгэх'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1">
                {lang === 'en' ? 'Full name (optional)' : 'Таны нэр (заавал биш)'}
              </label>
              <input
                type="text"
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Alex Morgan' : 'Жишээ: Батбаяр'}
                className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1">
              {lang === 'en' ? 'Username or email' : 'Нэвтрэх нэр эсвэл имэйл'}
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={
                lang === 'en' ? 'manager01 or you@store.com' : 'manager01 эсвэл name@example.com'
              }
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#65635e] dark:text-[#8e8c87] mb-1">
              {lang === 'en' ? 'Password (6+ characters)' : 'Нууц үг (6+ тэмдэгт)'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full px-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-[12px] bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
            />
          </div>

          {feedback && (
            <div
              className={`rounded-[12px] px-3 py-2.5 text-xs space-y-1.5 border ${
                feedback.ok
                  ? 'bg-[#237a4b]/10 border-[#237a4b]/30 text-[#237a4b] dark:bg-[#5fb477]/10 dark:border-[#5fb477]/35 dark:text-[#5fb477]'
                  : 'bg-[#ba3d2c]/10 border-[#ba3d2c]/30 text-[#ba3d2c] dark:bg-[#ed5145]/10 dark:border-[#ed5145]/35 dark:text-[#ed5145]'
              }`}
            >
              <div className="flex items-start gap-2">
                {feedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="leading-snug">{feedback.msg}</span>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:opacity-90 py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            {mode === 'register' ? (
              <UserPlus className="w-3.5 h-3.5" />
            ) : (
              <LogIn className="w-3.5 h-3.5" />
            )}
            <span>
              {submitting
                ? lang === 'en'
                  ? mode === 'register'
                    ? 'Creating account...'
                    : 'Signing in...'
                  : 'Шалгаж байна...'
                : mode === 'register'
                  ? lang === 'en'
                    ? 'Create Account'
                    : 'Нэвтрэх нэр, нууц үг үүсгэх'
                  : lang === 'en'
                    ? 'Sign In'
                    : 'Нэвтрэх'}
            </span>
          </button>
        </form>

        <div className="flex items-center gap-3 text-[11px] text-[#8e8c87]">
          <div className="h-px flex-1 bg-[#e7e4de] dark:bg-[#262523]" />
          <span>{lang === 'en' ? 'or' : 'эсвэл'}</span>
          <div className="h-px flex-1 bg-[#e7e4de] dark:bg-[#262523]" />
        </div>

        <button
          type="button"
          disabled={googleLoading}
          onClick={async () => {
            setFeedback(null);
            const res = await onGoogleSignIn();
            if (res.ok) {
              onClose();
            } else {
              setFeedback(res);
            }
          }}
          className="capital-glow-btn w-full cursor-pointer"
        >
          <span className="capital-glow-ring" aria-hidden="true" />
          <span className="capital-glow-inner bg-[#f7f5f0] text-[#161616] dark:bg-[#161616] dark:text-[#efece6] border border-[#d7d3ca] dark:border-[#302f2f] py-2.5 px-4 text-xs font-semibold">
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.14H1.03v3.14C3.04 21.16 7.19 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.03 14.03A7.2 7.2 0 0 1 4.65 12c0-.7.13-1.39.38-2.03V6.83H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.17l4-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.83c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.04 2.84 1.03 6.83l4 3.14c.98-2.95 3.73-5.14 6.97-5.14Z"
              />
            </svg>
            <span>
              {googleLoading
                ? lang === 'en'
                  ? 'Connecting with Google...'
                  : 'Google-тэй холбогдож байна...'
                : lang === 'en'
                  ? 'Sign in with Google'
                  : 'Google-ээр нэвтрэх'}
            </span>
          </span>
        </button>

        <div className="pt-1 border-t border-[#e7e4de] dark:border-[#262523]">
          <button
            type="button"
            onClick={() => {
              onContinueDemo();
              onClose();
            }}
            className="w-full rounded-full border border-[#d7d3ca] dark:border-[#302f2f] bg-transparent hover:border-[#8e8c87] py-2 px-4 text-xs font-medium text-[#5e5c57] dark:text-[#bfbcb7] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>
              {lang === 'en'
                ? 'Try Demo Mode without an account'
                : 'Нэвтрэхгүйгээр Демо горимоор турших'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
