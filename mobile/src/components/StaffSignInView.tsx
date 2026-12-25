'use client';

import { FormEvent, useState } from 'react';
import {
  Delete,
  ExternalLink,
  KeyRound,
  Lock,
  MonitorPlay,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import { DEMO_SHARED_PASSWORD } from '../data/restaurantData';
import { useI18n } from '../lib/i18n';
import { Spinner } from '../lib/useBusy';
import { WaiterStaff } from '../types/pos';
import { DisplayControls } from './DisplayControls';
import { FullscreenButton } from './FullscreenButton';
import { LanguageToggle } from './LanguageToggle';

interface StaffSignInViewProps {
  staff: WaiterStaff[];
  apiBaseUrl: string;
  webAppUrl: string;
  onLivePinLogin: (username: string, pin: string) => Promise<void>;
  onLivePasswordLogin: (username: string, password: string) => Promise<void>;
  onEnterDemoMode: (waiter: WaiterStaff) => void;
}

export function StaffSignInView({
  staff,
  apiBaseUrl,
  webAppUrl,
  onLivePinLogin,
  onLivePasswordLogin,
  onEnterDemoMode,
}: StaffSignInViewProps) {
  const { t, tv } = useI18n();
  const [authMode, setAuthMode] = useState<'pin' | 'password'>('pin');
  const [username, setUsername] = useState('waiter');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handlePinSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!username.trim()) {
      setError(t('Enter your RMS-BMC username.'));
      return;
    }
    if (pin.length !== 4) {
      setError(t('Enter a 4-digit PIN.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onLivePinLogin(username.trim(), pin);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('PIN login failed.'));
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError(t('Enter both username and password.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onLivePasswordLogin(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Sign-in failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (busy || pin.length >= 4) return;
    const nextPin = pin + digit;
    setPin(nextPin);
    setError('');
    if (nextPin.length === 4 && username.trim()) {
      setBusy(true);
      void onLivePinLogin(username.trim(), nextPin)
        .catch((err) => {
          setError(err instanceof Error ? err.message : t('PIN login failed.'));
          setPin('');
        })
        .finally(() => setBusy(false));
    }
  };

  return (
    <div className="min-h-screen bg-[var(--pos-bg)] flex flex-col">
      <header className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-emerald-900 text-white flex items-center justify-center shadow-xs">
            <UtensilsCrossed className="w-4 h-4" />
          </span>
          <div className="leading-tight">
            <span className="block font-display text-sm font-bold text-zinc-950">
              RMS-BMC
            </span>
            <span className="block text-[11px] font-medium text-zinc-500">
              {t('Waiter Tablet')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <LanguageToggle />
          <DisplayControls />
          <FullscreenButton />
          <a
            href={webAppUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex min-h-[40px] px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700 items-center gap-1.5 transition-colors shadow-2xs"
          >
            <span>{t('Back Office')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
          </a>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-4xl bg-white border border-zinc-200/90 rounded-3xl shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <section className="md:col-span-5 bg-zinc-50/80 border-b md:border-b-0 md:border-r border-zinc-200 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold">
                  <KeyRound className="w-3 h-3" />
                  <span>{t('Staff Terminal')}</span>
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950 mt-3">
                  {t('Staff Sign In')}
                </h1>
                <p className="text-sm text-zinc-600 mt-1.5 leading-relaxed">
                  {t(
                    'Sign in with your RMS-BMC staff account to open floor tables, take orders, and track kitchen pass tickets.',
                  )}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-zinc-700">
                    {t('Quick Fill (.demo_credential)')}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {DEMO_SHARED_PASSWORD}
                  </span>
                </div>
                <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-2xl bg-white overflow-hidden max-h-72 overflow-y-auto">
                  {staff.map((member) => {
                    const selected = username === member.username;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => {
                          setUsername(member.username);
                          setPassword(DEMO_SHARED_PASSWORD);
                          setError('');
                          if (member.pin) {
                            setAuthMode('pin');
                            setPin(member.pin);
                          } else {
                            setAuthMode('password');
                          }
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors hover:bg-zinc-50 ${
                          selected ? 'bg-emerald-50/70' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 truncate">
                            {member.username}{' '}
                            <span className="font-normal text-zinc-500">
                              · {tv(member.role)}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                          {member.pin ? `PIN ${member.pin}` : t('Password')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-zinc-200/80">
              <button
                type="button"
                onClick={() => onEnterDemoMode(staff[0])}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-700 flex items-center justify-center gap-2 transition-colors"
              >
                <MonitorPlay className="w-4 h-4 text-zinc-500" />
                <span>{t('Preview Offline Demo Mode')}</span>
              </button>
              <p className="font-mono text-[11px] text-zinc-400 text-center">
                {apiBaseUrl}
              </p>
            </div>
          </section>

          <section className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-5">
            <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('pin');
                  setError('');
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'pin'
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {t('Username + PIN')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('password');
                  setError('');
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'password'
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {t('Username + Password')}
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-zinc-700">
                {t('Username')}
              </span>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="waiter, sysadmin, admin"
                className="mt-1.5 w-full min-h-[46px] px-3.5 py-2.5 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-950 focus:outline-none focus:ring-2 focus:ring-emerald-800"
              />
            </label>

            {error && (
              <div
                role="alert"
                className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              >
                {error}
              </div>
            )}

            {authMode === 'pin' ? (
              <form onSubmit={handlePinSubmit} className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-zinc-500 text-center mb-2.5">
                    {t('Enter 4-Digit Personal PIN')}
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`w-12 h-12 rounded-xl border flex items-center justify-center font-mono text-lg font-semibold transition-colors ${
                          pin.length > idx
                            ? 'border-emerald-800 bg-emerald-900 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-400'
                        }`}
                      >
                        {pin.length > idx ? '•' : ''}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDigit(digit)}
                      className="min-h-[52px] rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 active:scale-[0.98] font-mono text-xl font-semibold text-zinc-900 transition-all tabular-nums shadow-2xs"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPin('');
                      setError('');
                    }}
                    className="min-h-[52px] rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-semibold text-zinc-700 transition-colors"
                  >
                    {t('Clear')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDigit('0')}
                    className="min-h-[52px] rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 active:scale-[0.98] font-mono text-xl font-semibold text-zinc-900 transition-all tabular-nums shadow-2xs"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPin((prev) => prev.slice(0, -1));
                      setError('');
                    }}
                    aria-label={t('Backspace')}
                    className="min-h-[52px] rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 flex items-center justify-center text-zinc-700 transition-colors"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy || pin.length !== 4}
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 disabled:text-white/85 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                >
                  {busy ? <Spinner /> : <Wifi className="w-4 h-4" />}
                  <span>
                    {busy ? t('Signing In...') : t('Sign In with PIN')}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <label className="block">
                  <span className="text-xs font-semibold text-zinc-700">
                    {t('Password')}
                  </span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('Enter your RMS-BMC password')}
                    className="mt-1.5 w-full min-h-[46px] px-3.5 py-2.5 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-950 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 disabled:text-white/85 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
                >
                  {busy ? <Spinner /> : <Lock className="w-4 h-4" />}
                  <span>
                    {busy ? t('Signing In...') : t('Sign In with Password')}
                  </span>
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
