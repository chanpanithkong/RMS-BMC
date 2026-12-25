'use client';

import { FormEvent, useState } from 'react';
import { Delete, KeyRound, Lock, LogOut, Wifi, X } from 'lucide-react';
import { DEMO_SHARED_PASSWORD } from '../data/restaurantData';
import { useI18n } from '../lib/i18n';
import { Spinner } from '../lib/useBusy';
import { WaiterStaff } from '../types/pos';

interface WaiterPinModalProps {
  isOpen: boolean;
  staff: WaiterStaff[];
  activeWaiter: WaiterStaff;
  isLiveMode: boolean;
  apiBaseUrl: string;
  onLivePinLogin: (username: string, pin: string) => Promise<void>;
  onLivePasswordLogin: (username: string, password: string) => Promise<void>;
  onSwitchToDemoWaiter: (waiter: WaiterStaff) => void;
  onLiveLogout: () => Promise<void>;
  onClose: () => void;
}

export function WaiterPinModal({
  isOpen,
  staff,
  activeWaiter,
  isLiveMode,
  apiBaseUrl,
  onLivePinLogin,
  onLivePasswordLogin,
  onSwitchToDemoWaiter,
  onLiveLogout,
  onClose,
}: WaiterPinModalProps) {
  const { t, tv } = useI18n();
  const [authMode, setAuthMode] = useState<'pin' | 'password'>('pin');
  const [username, setUsername] = useState(activeWaiter.username || 'waiter');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const submitPin = async (targetUser: string, targetPin: string) => {
    if (!targetUser.trim()) {
      setError(t('Enter your RMS-BMC username first.'));
      return;
    }
    if (targetPin.length !== 4) {
      setError(t('Enter a 4-digit PIN.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onLivePinLogin(targetUser.trim(), targetPin);
      setPin('');
      onClose();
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
      setPassword('');
      onClose();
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
      void submitPin(username, nextPin);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="pin-modal-title"
                className="text-base font-bold text-zinc-950"
              >
                {t('Staff Sign-In & Waiter Switch')}
              </h2>
              <p className="text-xs text-zinc-500 font-mono">
                {apiBaseUrl} · {isLiveMode ? t('Live') : t('Demo Mode')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff sign-in dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zinc-200 overflow-y-auto">
          <div className="p-6 flex flex-col justify-between bg-zinc-50/70 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold text-zinc-700">
                  {t('Preset Accounts (.demo_credential)')}
                </p>
                <span className="font-mono text-[11px] text-zinc-500">
                  {DEMO_SHARED_PASSWORD}
                </span>
              </div>
              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl bg-white overflow-hidden max-h-64 overflow-y-auto">
                {staff.map((member) => {
                  const isCurrent =
                    member.username === activeWaiter.username ||
                    member.id === activeWaiter.id;
                  return (
                    <div
                      key={member.id}
                      className={`py-2.5 px-3 flex items-center justify-between gap-2 ${
                        isCurrent ? 'bg-emerald-50/70' : ''
                      }`}
                    >
                      <button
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
                        className="text-left flex-1 min-w-0 hover:opacity-80"
                      >
                        <p className="text-sm font-semibold text-zinc-900 truncate">
                          {member.username}{' '}
                          <span className="font-normal text-xs text-zinc-500">
                            · {tv(member.role)}
                          </span>
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                          {member.pin ? `PIN ${member.pin}` : t('Password only')}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSwitchToDemoWaiter(member);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-[11px] font-medium text-zinc-700 whitespace-nowrap"
                      >
                        {t('Offline Demo')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 text-xs text-zinc-500 leading-relaxed">
              <p>
                {t(
                  'Tap an account to pre-fill Live Sign-In, or choose Offline Demo to preview with local sample data.',
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  void onLiveLogout().then(onClose);
                }}
                className={`mt-2 w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  isLiveMode
                    ? 'border-red-200 bg-red-50 hover:bg-red-100 text-red-800'
                    : 'border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {isLiveMode
                    ? t('Sign Out to Staff Sign-In')
                    : t('Back to Staff Sign-In')}
                </span>
              </button>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('pin');
                  setError('');
                }}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'pin'
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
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
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-all ${
                  authMode === 'password'
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {t('Username + Password')}
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-zinc-600">
                {t('Username')}
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="waiter, sysadmin, admin"
                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
              />
            </label>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            {authMode === 'pin' ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-zinc-500 text-center mb-2">
                    {t('Enter 4-Digit PIN')}
                  </p>
                  <div className="flex items-center justify-center gap-2.5">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`w-11 h-11 rounded-xl border flex items-center justify-center font-mono text-base font-semibold ${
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

                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDigit(digit)}
                      className="min-h-[46px] rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 active:scale-[0.98] font-mono text-lg font-medium text-zinc-900 transition-all tabular-nums"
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
                    className="min-h-[46px] rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-700 transition-colors"
                  >
                    {t('Clear')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDigit('0')}
                    className="min-h-[46px] rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 active:scale-[0.98] font-mono text-lg font-medium text-zinc-900 transition-all tabular-nums"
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
                    className="min-h-[46px] rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 flex items-center justify-center text-zinc-700 transition-colors"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy || pin.length !== 4}
                  onClick={() => void submitPin(username, pin)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 disabled:text-white/85 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? <Spinner /> : <Wifi className="w-4 h-4" />}
                  <span>{busy ? t('Signing In...') : t('Connect with PIN')}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-zinc-600">
                    {t('Password')}
                  </span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('Enter your RMS-BMC password')}
                    className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm border border-zinc-200 rounded-xl bg-zinc-50 focus:bg-white text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                  />
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 disabled:text-white/85 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? <Spinner /> : <Lock className="w-4 h-4" />}
                  <span>
                    {busy ? t('Signing In...') : t('Sign In with Password')}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
