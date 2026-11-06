import React, { useState, useEffect } from 'react';
import {
  Mail,
  Lock,
  User as UserIcon,
  LogOut,
  Check,
  Sparkles,
  Loader2,
  KeyRound,
  AlertCircle,
  Copy,
  ShieldCheck,
  Library,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Modal } from '../ui/Modal';
import { AnimateHeight } from '../ui/AnimateHeight';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import {
  TravelerAvatar,
  AVATAR_STYLE_OPTIONS,
  type AvatarPresetId,
  type AvatarStyleId,
  normalizeAvatarPreset,
  getDeterministicAvatarPreset,
  parseAvatarPreset,
  formatAvatarPreset,
} from '../common/TravelerAvatar';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import {
  signInWithGoogleAccount,
  signInWithEmailAccount,
  signUpWithEmailAccount,
  resetAccountPassword,
  updateAccountProfile,
  signOutFromAccount,
  getFriendlyAuthErrorMessage,
  resolveUserPhotoUrl,
  resolveUserEmail,
  sendVerificationEmailSafe,
  getVerificationCooldownRemaining,
  detectPrimaryProvider,
  refreshEmailVerificationStatus,
  linkGuestLibraryAndUids,
} from '../../lib/authSync';
import { tabCrossfade } from '../../lib/motionPresets';
import { validateTravelerName, deriveNameFromAuth } from '../../lib/nameGuard';
import { showToast, copyToClipboard } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';

type AuthTab = 'login' | 'register';
type ErrorSource = 'oauth' | 'email' | null;

const AUTH_TABS: { value: AuthTab; label: string }[] = [
  { value: 'login', label: 'Вход по Email' },
  { value: 'register', label: 'Регистрация' },
];

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.275c0-.85-.075-1.675-.215-2.475H12v4.685h6.445c-.28 1.5-1.125 2.775-2.395 3.625v3.015h3.875c2.265-2.085 3.565-5.16 3.565-8.85z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.955-1.075 7.94-2.91l-3.875-3.015c-1.075.72-2.45 1.15-4.065 1.15-3.125 0-5.775-2.11-6.72-4.945H1.275v3.11C3.25 21.305 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.28A7.21 7.21 0 0 1 4.9 12c0-.795.14-1.565.38-2.28V6.61H1.275A11.99 11.99 0 0 0 0 12c0 1.935.465 3.765 1.275 5.39l4.005-3.11z"
    />
    <path
      fill="#EA4335"
      d="M12 4.775c1.76 0 3.34.605 4.585 1.795l3.435-3.435C17.95 1.19 15.235 0 12 0 7.31 0 3.25 2.695 1.275 6.61l4.005 3.11C6.225 6.885 8.875 4.775 12 4.775z"
    />
  </svg>
);

export const AuthModal: React.FC = () => {
  const showAuthModal = useUiStore((s) => s.isAuthModalOpen);
  const closeAuthModal = useUiStore((s) => s.closeAuthModal);

  const {
    userUid,
    userName,
    userEmail,
    userPhotoUrl,
    userAvatarPreset,
    authProvider,
    emailVerified,
    isAnonymous,
    libraryCode,
  } = useAppStore();

  const effectivePhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);
  const effectiveEmail = userEmail || resolveUserEmail(auth.currentUser);
  // Уникальный крипто-ключ (UID) пользователя, по которому процедурно строятся его персональные аватары
  const uniqueUidSeed = userUid || auth.currentUser?.uid || effectiveEmail || userName || 'nomad';

  const savedPreset: AvatarPresetId = userAvatarPreset
    ? normalizeAvatarPreset(userAvatarPreset, uniqueUidSeed)
    : effectivePhotoUrl
      ? 'photo'
      : getDeterministicAvatarPreset(uniqueUidSeed);
  const parsedSaved = parseAvatarPreset(savedPreset, uniqueUidSeed);

  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [registerName, setRegisterName] = useState(userName || '');

  // Черновики профиля (сохраняются в Firestore только по нажатию «Сохранить изменения»)
  const [draftName, setDraftName] = useState(userName || '');
  const [draftStyle, setDraftStyle] = useState<'photo' | AvatarStyleId>(parsedSaved.style);
  const [draftVariant, setDraftVariant] = useState<number>(parsedSaved.variant);
  const draftPreset: AvatarPresetId = formatAvatarPreset(draftStyle, draftVariant);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorSource, setErrorSource] = useState<ErrorSource>(null);
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Гостевая синхронизация по 6-значному коду библиотеки с другого устройства
  const [showLinkCodeForm, setShowLinkCodeForm] = useState(false);
  const [guestCodeInput, setGuestCodeInput] = useState('');
  const [isLinkingCode, setIsLinkingCode] = useState(false);
  const [linkCodeError, setLinkCodeError] = useState<string | null>(null);

  const applyPresetToDraft = (preset: string | null | undefined, seedFallback: string) => {
    const parsed = parseAvatarPreset(preset, seedFallback);
    setDraftStyle(parsed.style);
    setDraftVariant(parsed.variant);
  };

  // Синхронный сброс черновиков и вкладки при открытии модального окна (Monolithic Spring Pattern)
  const [prevOpen, setPrevOpen] = useState(showAuthModal);
  if (showAuthModal !== prevOpen) {
    setPrevOpen(showAuthModal);
    if (showAuthModal) {
      setActiveTab('login');
      setErrorMessage(null);
      setErrorSource(null);
      setResetSentMessage(null);
      setProfileError(null);
      setShowPassword(false);
      setPassword('');
      setConfirmPassword('');
      setShowLinkCodeForm(false);
      setGuestCodeInput('');
      setLinkCodeError(null);
      setRegisterName(userName || '');
      setDraftName(userName || '');
      setDraftStyle(parsedSaved.style);
      setDraftVariant(parsedSaved.variant);
    }
  }

  useEffect(() => {
    if (!showAuthModal) {
      setDraftName(userName || '');
      setDraftStyle(parsedSaved.style);
      setDraftVariant(parsedSaved.variant);
    }
  }, [userName, parsedSaved.style, parsedSaved.variant, showAuthModal]);

  // Cooldown повторной отправки письма подтверждения email (тикает, пока открыта модалка)
  const [verificationCooldown, setVerificationCooldown] = useState(0);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const showVerifyBanner = !isAnonymous && authProvider === 'email' && emailVerified !== true;

  useEffect(() => {
    if (!showAuthModal || !showVerifyBanner) return;
    const tick = () =>
      setVerificationCooldown(Math.ceil(getVerificationCooldownRemaining() / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);

    // Если пользователь подтвердил email в соседней вкладке/почтовом клиенте,
    // при открытии профиля или возврате фокуса обновляем статус без перезагрузки страницы
    const syncVerification = () => {
      refreshEmailVerificationStatus()
        .then((verified) => {
          if (verified) {
            showToast('Email успешно подтверждён!');
          }
        })
        .catch(() => {});
    };
    syncVerification();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncVerification();
      }
    };
    window.addEventListener('focus', syncVerification);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncVerification);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [showAuthModal, showVerifyBanner]);

  const handleResendVerification = async () => {
    if (isSendingVerification || verificationCooldown > 0) return;
    vibrate(8);
    setIsSendingVerification(true);
    try {
      const sent = await sendVerificationEmailSafe();
      showToast(
        sent
          ? `Письмо для подтверждения отправлено на ${effectiveEmail}`
          : 'Письмо недавно уже отправлялось — проверьте почту и папку «Спам»'
      );
      setVerificationCooldown(Math.ceil(getVerificationCooldownRemaining() / 1000));
    } finally {
      setIsSendingVerification(false);
    }
  };

  const clearErrors = () => {
    if (errorMessage) setErrorMessage(null);
    if (errorSource) setErrorSource(null);
    if (resetSentMessage) setResetSentMessage(null);
  };

  const handleGoogleSignIn = async () => {
    if (isSubmitting || oauthLoading) return;
    vibrate(10);
    clearErrors();
    setOauthLoading('google');
    try {
      const profile = await signInWithGoogleAccount();
      if (profile?.userName) {
        setDraftName(profile.userName);
      }
      if (profile?.avatarPreset) {
        applyPresetToDraft(profile.avatarPreset, profile.uid);
      }
      showToast(
        profile?.userName
          ? `Добро пожаловать, ${profile.userName}! Поездки синхронизированы`
          : 'Аккаунт Google успешно подключён'
      );
    } catch (err: any) {
      if (
        err?.code !== 'auth/popup-closed-by-user' &&
        err?.code !== 'auth/cancelled-popup-request'
      ) {
        setErrorSource('oauth');
        setErrorMessage(getFriendlyAuthErrorMessage(err, 'google'));
      }
    } finally {
      setOauthLoading(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || oauthLoading) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorSource('email');
      setErrorMessage('Введите корректный адрес электронной почты.');
      return;
    }
    if (password.length < 6) {
      setErrorSource('email');
      setErrorMessage('Пароль должен содержать минимум 6 символов.');
      return;
    }

    let finalRegisterName = '';
    if (activeTab === 'register') {
      if (password !== confirmPassword) {
        setErrorSource('email');
        setErrorMessage('Введённые пароли не совпадают. Проверьте оба поля.');
        return;
      }
      if (registerName.trim()) {
        const nameCheck = validateTravelerName(registerName);
        if (!nameCheck.valid) {
          setErrorSource('email');
          setErrorMessage(nameCheck.error || 'Укажите корректное имя путешественника.');
          return;
        }
        finalRegisterName = nameCheck.cleaned;
      } else {
        finalRegisterName = deriveNameFromAuth(null, cleanEmail, 'Путешественник');
      }
    }

    vibrate(10);
    clearErrors();
    setIsSubmitting(true);

    try {
      if (activeTab === 'login') {
        const profile = await signInWithEmailAccount(cleanEmail, password);
        if (profile?.userName) {
          setDraftName(profile.userName);
        }
        if (profile?.avatarPreset) {
          applyPresetToDraft(profile.avatarPreset, profile.uid);
        }
        const current = auth.currentUser;
        if (
          current &&
          !current.emailVerified &&
          detectPrimaryProvider(current) === 'email'
        ) {
          showToast('Подтвердите email — письмо можно отправить в профиле аккаунта');
        } else {
          showToast(
            profile?.userName
              ? `С возвращением, ${profile.userName}!`
              : 'Вход выполнен, библиотека синхронизирована'
          );
        }
      } else {
        const { profile } = await signUpWithEmailAccount(
          cleanEmail,
          password,
          finalRegisterName
        );
        if (profile?.userName) {
          setDraftName(profile.userName);
        }
        if (profile?.avatarPreset) {
          applyPresetToDraft(profile.avatarPreset, profile.uid);
        }
        // Отправляем письмо подтверждения и показываем единый тост без наложения двух уведомлений подряд
        const sent = await sendVerificationEmailSafe().catch(() => false);
        setVerificationCooldown(Math.ceil(getVerificationCooldownRemaining() / 1000));
        if (sent) {
          showToast(`Аккаунт создан! Письмо подтверждения отправлено на ${cleanEmail}`);
        } else {
          showToast(
            profile?.userName
              ? `Аккаунт создан для ${profile.userName}!`
              : 'Аккаунт создан и синхронизирован'
          );
        }
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setErrorSource('email');
      setErrorMessage(getFriendlyAuthErrorMessage(err, 'email'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    if (isSubmitting || oauthLoading) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorSource('email');
      setErrorMessage('Укажите ваш Email в поле выше, чтобы получить ссылку для сброса пароля.');
      return;
    }
    vibrate(8);
    clearErrors();
    setIsSubmitting(true);
    try {
      await resetAccountPassword(cleanEmail);
      setResetSentMessage(`Письмо для сброса пароля отправлено на ${cleanEmail}`);
    } catch (err: any) {
      setErrorSource('email');
      setErrorMessage(getFriendlyAuthErrorMessage(err, 'email'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasProfileChanges =
    draftPreset !== savedPreset || draftName.trim() !== (userName || '').trim();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfile || !hasProfileChanges) return;

    const nameCheck = validateTravelerName(draftName);
    if (!nameCheck.valid) {
      vibrate(12);
      setProfileError(nameCheck.error || 'Укажите корректное имя');
      return;
    }

    vibrate(10);
    setProfileError(null);
    setIsSavingProfile(true);
    try {
      const savedName = await updateAccountProfile({
        name: nameCheck.cleaned,
        avatarPreset: draftPreset,
      });
      setDraftName(savedName);
      showToast('Профиль и заметки синхронизированы');
    } catch (err: any) {
      setProfileError(err?.message || 'Не удалось сохранить профиль');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSignOut = async () => {
    if (isSubmitting) return;
    vibrate(12);
    setIsSubmitting(true);
    try {
      await signOutFromAccount();
      showToast('Вы вышли из аккаунта');
      closeAuthModal();
    } catch {
      showToast('Не удалось выйти из аккаунта');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getProviderLabel = () => {
    if (authProvider === 'google') return 'Google';
    return 'Email';
  };

  const isEmailError = Boolean(errorMessage && errorSource === 'email');
  const passwordsMismatch =
    activeTab === 'register' && confirmPassword.length > 0 && password !== confirmPassword;
  const passwordsMatch =
    activeTab === 'register' && password.length >= 6 && password === confirmPassword;

  return (
    <Modal
      isOpen={showAuthModal}
      onClose={closeAuthModal}
      title={isAnonymous ? 'Вход и синхронизация' : 'Профиль путешественника'}
      subtitle={
        isAnonymous
          ? 'Синхронизация поездок и заметок'
          : 'Аккаунт и облачная синхронизация'
      }
      icon={
        isAnonymous ? (
          <KeyRound className="w-5 h-5" />
        ) : (
          <ShieldCheck className="w-5 h-5 text-emerald-500" />
        )
      }
      maxWidth="md"
    >
      <AnimateHeight>
        <div className="py-1">
          {!isAnonymous ? (
            /* ================= ПРОФИЛЬ АВТОРИЗОВАННОГО ПОЛЬЗОВАТЕЛЯ ================= */
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Единый паспорт профиля и облачной библиотеки (с live-превью выбранного аватара и имени) */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--highlight-bg)]/25 overflow-hidden">
                {/* Верхний этаж: Аватар + Имя + Провайдер + Email */}
                <div className="p-4 flex items-center gap-3.5">
                  <TravelerAvatar
                    photoUrl={effectivePhotoUrl}
                    preset={draftPreset}
                    seed={uniqueUidSeed}
                    alt={draftName || userName || 'Аватар'}
                    className="w-13 h-13 sm:w-14 sm:h-14 shadow-xs"
                    roundedClassName="rounded-2xl"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-base sm:text-[17px] text-[var(--text-color)] truncate max-w-[180px] sm:max-w-[220px]">
                        {draftName.trim() || userName || 'Путешественник'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 border ${
                          showVerifyBanner
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/25'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            showVerifyBanner ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                        />
                        {getProviderLabel()}
                      </span>
                    </div>

                    {effectiveEmail && (
                      <p className="text-xs sm:text-[13px] text-[var(--text-muted)] truncate mt-0.5">
                        {effectiveEmail}
                      </p>
                    )}
                  </div>
                </div>

                {/* Заземлённый подвал карточки: Облачная библиотека и код */}
                {libraryCode && (
                  <div className="px-4 py-3 border-t border-[var(--border-color)]/70 bg-[var(--highlight-bg)]/45 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[var(--surface-color)] border border-[var(--border-color)] flex items-center justify-center text-[var(--accent-color)] shrink-0">
                        <Library className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] leading-tight">
                          Облачная библиотека
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-color)] leading-snug mt-0.5">
                          Синхронизирована
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(libraryCode, `Код библиотеки скопирован: ${libraryCode}`)
                      }
                      className="h-8 px-2.5 rounded-xl bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] hover:border-[var(--accent-color)]/40 text-xs font-mono font-bold tracking-[0.12em] text-[var(--text-color)] inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shrink-0 shadow-2xs"
                      title="Скопировать код библиотеки"
                    >
                      <span>{libraryCode}</span>
                      <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    </button>
                  </div>
                )}
              </div>

              {/* Баннер неподтверждённого email (только для email-провайдера) */}
              {showVerifyBanner && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-400 leading-snug">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Email{' '}
                      <span className="font-semibold break-all">{effectiveEmail}</span>{' '}
                      ещё не подтверждён. Без подтверждения мы не сможем восстановить
                      доступ, если вы забудете пароль.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isSendingVerification || verificationCooldown > 0}
                    className="w-full h-[42px] px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-700 dark:text-amber-400 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-default transition-all active:scale-[0.99] box-border"
                  >
                    {isSendingVerification ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Mail className="w-4 h-4" />
                    )}
                    <span>
                      {verificationCooldown > 0
                        ? `Повторно через ${verificationCooldown} с`
                        : 'Отправить письмо подтверждения'}
                    </span>
                  </button>
                </div>
              )}

              {/* Выбор уникального персонального аватара (по 1 уникальному варианту из каждой категории на основе UID + перебор вариантов) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Ваш персональный аватар
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      vibrate(8);
                      setDraftVariant((prev) => (prev + 1) % 48);
                      if (draftStyle === 'photo') {
                        setDraftStyle(getDeterministicAvatarPreset(uniqueUidSeed));
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--highlight-bg)] hover:bg-[var(--border-color)]/60 border border-[var(--border-color)] text-[11px] font-semibold text-[var(--accent-color)] transition-all cursor-pointer active:scale-95 select-none"
                    title="Сгенерировать другой вариант образов и цветовой палитры"
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>Другой вариант</span>
                  </button>
                </div>

                <div
                  className={`grid gap-2 ${
                    effectivePhotoUrl ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
                  }`}
                >
                  {effectivePhotoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        vibrate(6);
                        setDraftStyle('photo');
                      }}
                      className={`group p-2 sm:p-2.5 rounded-2xl border flex items-center sm:flex-col gap-2.5 sm:gap-1.5 text-left sm:text-center cursor-pointer transition-all active:scale-95 min-w-0 ${
                        draftStyle === 'photo'
                          ? 'bg-[var(--highlight-bg)] border-[var(--accent-color)] shadow-xs'
                          : 'bg-[var(--bg-color)] border-[var(--border-color)] hover:border-[var(--border-hover)]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <TravelerAvatar
                          photoUrl={effectivePhotoUrl}
                          preset="photo"
                          seed={uniqueUidSeed}
                          alt="Фото Google"
                          className="w-10 h-10 sm:w-11 sm:h-11"
                          roundedClassName="rounded-xl"
                        />
                        {draftStyle === 'photo' && (
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent-color)] text-white flex items-center justify-center shadow-xs">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 sm:w-full">
                        <div
                          className={`text-xs sm:text-[11px] leading-tight truncate ${
                            draftStyle === 'photo'
                              ? 'text-[var(--text-color)] font-semibold'
                              : 'text-[var(--text-muted)] font-medium'
                          }`}
                        >
                          Фото Google
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]/75 leading-tight truncate mt-0.5 sm:hidden">
                          Из аккаунта
                        </div>
                      </div>
                    </button>
                  )}

                  {AVATAR_STYLE_OPTIONS.map((item) => {
                    const isSelected = draftStyle === item.id;
                    const itemPreset = formatAvatarPreset(item.id, draftVariant);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          vibrate(6);
                          setDraftStyle(item.id);
                        }}
                        className={`group p-2 sm:p-2.5 rounded-2xl border flex items-center ${
                          effectivePhotoUrl
                            ? 'sm:flex-col gap-2.5 sm:gap-1.5 text-left sm:text-center'
                            : 'flex-col gap-1.5 text-center'
                        } cursor-pointer transition-all active:scale-95 min-w-0 ${
                          isSelected
                            ? 'bg-[var(--highlight-bg)] border-[var(--accent-color)] shadow-xs'
                            : 'bg-[var(--bg-color)] border-[var(--border-color)] hover:border-[var(--border-hover)]'
                        }`}
                        title={`${item.label} — ${item.shortDesc}`}
                      >
                        <div className="relative shrink-0">
                          <TravelerAvatar
                            preset={itemPreset}
                            seed={uniqueUidSeed}
                            alt={item.label}
                            className={effectivePhotoUrl ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-11 h-11'}
                            roundedClassName="rounded-xl"
                          />
                          {isSelected && (
                            <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent-color)] text-white flex items-center justify-center shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 sm:w-full">
                          <div
                            className={`${
                              effectivePhotoUrl ? 'text-xs sm:text-[11px]' : 'text-[11px]'
                            } leading-tight truncate ${
                              isSelected
                                ? 'text-[var(--text-color)] font-semibold'
                                : 'text-[var(--text-muted)] font-medium'
                            }`}
                          >
                            {item.label}
                          </div>
                          {effectivePhotoUrl && (
                            <div className="text-[10px] text-[var(--text-muted)]/75 leading-tight truncate mt-0.5 sm:hidden">
                              {item.shortDesc}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Редактирование отображаемого имени автора с валидацией */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Ваше имя в заметках и путеводителях
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="Например, Антон"
                    maxLength={28}
                    className={`w-full h-[42px] pl-10 pr-3.5 rounded-xl bg-[var(--bg-color)] border ${
                      profileError
                        ? 'border-red-500/60 focus:border-red-500'
                        : 'border-[var(--border-color)] focus:border-[var(--accent-color)]'
                    } text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none transition-colors box-border`}
                  />
                </div>
                {profileError && (
                  <p className="text-xs text-red-500 font-medium leading-snug pt-0.5 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{profileError}</span>
                  </p>
                )}
              </div>

              {/* Кнопки действий: Сохранить изменения (активна только при наличии правок) и Выйти */}
              <div className="space-y-2 pt-0.5">
                <button
                  type="submit"
                  disabled={isSavingProfile || !hasProfileChanges}
                  className="w-full h-[42px] px-4 rounded-xl bg-[var(--accent-color)] hover:opacity-95 disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-default transition-all active:scale-[0.99] box-border border-none shadow-2xs"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Сохранение…</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Сохранить изменения</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSubmitting || isSavingProfile}
                  className="w-full h-[42px] rounded-xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/25 text-red-600 dark:text-red-400 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors active:scale-[0.99] box-border"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  <span>Выйти из аккаунта</span>
                </button>
              </div>
            </form>
          ) : (
            /* ================= ЭКРАН ВХОДА И РЕГИСТРАЦИИ ================= */
            <div className="space-y-3.5">
              {/* Паспорт гостевой библиотеки + предупреждение о сохранении кода или входе в аккаунт */}
              {libraryCode && (
                <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--highlight-bg)]/45 border border-[var(--border-color)] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                        <Library className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] leading-none whitespace-nowrap">
                          Код библиотеки
                        </div>
                        <div className="text-xs sm:text-[13px] font-bold font-mono tracking-[0.15em] text-[var(--text-color)] leading-none mt-1">
                          {libraryCode}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(libraryCode, `Код библиотеки скопирован: ${libraryCode}`)
                      }
                      className="h-8 px-2.5 rounded-xl bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] hover:border-[var(--accent-color)]/40 text-xs font-semibold text-[var(--text-color)] inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shrink-0 shadow-2xs whitespace-nowrap"
                      title="Скопировать код библиотеки"
                    >
                      <Copy className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span>Скопировать</span>
                    </button>
                  </div>

                  <p className="text-[11.5px] sm:text-xs text-[var(--text-muted)] leading-snug m-0">
                    Сохраните код для доступа с других устройств или войдите ниже, чтобы закрепить
                    библиотеку за аккаунтом.
                  </p>

                  {!showLinkCodeForm ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkCodeForm(true);
                        setLinkCodeError(null);
                      }}
                      className="self-start text-xs font-semibold text-[var(--accent-color)] hover:underline cursor-pointer bg-transparent border-none p-0 inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>У меня уже есть код с другого устройства</span>
                    </button>
                  ) : (
                    <div className="pt-1 border-t border-[var(--border-color)]/70 flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={guestCodeInput}
                          onChange={(e) => {
                            setGuestCodeInput(
                              e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                            );
                            if (linkCodeError) setLinkCodeError(null);
                          }}
                          placeholder="Код (6 символов)"
                          maxLength={6}
                          className="min-w-0 flex-1 h-[42px] bg-[var(--surface-color)] border border-[var(--border-color)] focus:border-[var(--accent-color)] rounded-xl px-3.5 text-left font-mono text-sm font-semibold tracking-[0.15em] uppercase text-[var(--text-color)] placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none transition-colors box-border"
                        />
                        <button
                          type="button"
                          disabled={isLinkingCode || guestCodeInput.trim().length < 6}
                          onClick={async () => {
                            const code = guestCodeInput.trim().toUpperCase();
                            if (code.length < 6) return;
                            if (code === libraryCode) {
                              setLinkCodeError('Эта библиотека уже подключена на этом устройстве.');
                              return;
                            }
                            setIsLinkingCode(true);
                            setLinkCodeError(null);
                            try {
                              const snap = await getDoc(doc(db, 'libraries', code));
                              if (!snap.exists()) {
                                setLinkCodeError('Библиотека с таким кодом не найдена.');
                                setIsLinkingCode(false);
                                return;
                              }
                              await linkGuestLibraryAndUids(code, userName);
                              showToast(`Библиотека ${code} и ваши заметки синхронизированы`);
                              setShowLinkCodeForm(false);
                              setGuestCodeInput('');
                              closeAuthModal();
                            } catch {
                              setLinkCodeError('Не удалось подключить библиотеку.');
                            } finally {
                              setIsLinkingCode(false);
                            }
                          }}
                          className="shrink-0 h-[42px] px-3.5 rounded-xl bg-[var(--accent-color)] hover:opacity-90 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer border-none transition-opacity box-border whitespace-nowrap"
                        >
                          {isLinkingCode ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Связать'}
                        </button>
                      </div>
                      {linkCodeError && (
                        <p className="text-xs text-red-500 m-0 leading-snug">{linkCodeError}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Быстрый вход через Google */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={Boolean(oauthLoading) || isSubmitting}
                className="w-full h-[42px] px-4 rounded-xl bg-[var(--bg-color)] hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] hover:border-[var(--accent-color)]/40 text-[var(--text-color)] text-sm font-semibold flex items-center justify-center gap-2.5 cursor-pointer transition-all active:scale-[0.99] disabled:opacity-50 box-border shadow-2xs"
              >
                {oauthLoading === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)]" />
                ) : (
                  <GoogleIcon className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">Продолжить с Google</span>
              </button>

              {/* Контекстная ошибка OAuth (сразу под кнопкой Google) */}
              {errorMessage && errorSource === 'oauth' && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-600 dark:text-red-400 leading-snug">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Разделитель */}
              <div className="relative flex items-center">
                <div className="flex-grow border-t border-[var(--border-color)]" />
                <span className="shrink-0 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  или по почте
                </span>
                <div className="flex-grow border-t border-[var(--border-color)]" />
              </div>

              {/* Переключатель Вход / Регистрация */}
              <SegmentedTabs
                options={AUTH_TABS}
                value={activeTab}
                onChange={(val) => {
                  setActiveTab(val);
                  clearErrors();
                }}
                size="sm"
              />

              {/* Форма Email + Пароль */}
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.form
                  key={activeTab}
                  {...tabCrossfade}
                  onSubmit={handleEmailSubmit}
                  className="space-y-3"
                >
                  {activeTab === 'register' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Ваше имя в поездках
                        </label>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          только буквы
                        </span>
                      </div>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={registerName}
                          onChange={(e) => {
                            setRegisterName(e.target.value);
                            clearErrors();
                          }}
                          placeholder="Например, Антон (или заполнится из почты)"
                          maxLength={28}
                          className="w-full h-[42px] pl-10 pr-3.5 rounded-xl bg-[var(--bg-color)] border border-[var(--border-color)] focus:border-[var(--accent-color)] text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none transition-colors box-border"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                      Электронная почта
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearErrors();
                        }}
                        placeholder="you@example.com"
                        className={`w-full h-[42px] pl-10 pr-3.5 rounded-xl bg-[var(--bg-color)] border ${
                          isEmailError
                            ? 'border-red-500/50 focus:border-red-500'
                            : 'border-[var(--border-color)] focus:border-[var(--accent-color)]'
                        } text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none transition-colors box-border`}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {activeTab === 'login' ? 'Пароль' : 'Придумайте пароль'}
                      </label>
                      {activeTab === 'login' && (
                        <button
                          type="button"
                          onClick={handlePasswordReset}
                          className="text-[11px] font-semibold text-[var(--accent-color)] hover:underline cursor-pointer bg-transparent border-none p-0"
                        >
                          Забыли пароль?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={activeTab === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          clearErrors();
                        }}
                        placeholder={
                          activeTab === 'login' ? 'Ваш пароль' : 'Минимум 6 символов'
                        }
                        className={`w-full h-[42px] pl-10 pr-10 rounded-xl bg-[var(--bg-color)] border ${
                          isEmailError
                            ? 'border-red-500/50 focus:border-red-500'
                            : 'border-[var(--border-color)] focus:border-[var(--accent-color)]'
                        } text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none transition-colors box-border`}
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer bg-transparent border-none"
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Поле подтверждения пароля при регистрации */}
                  {activeTab === 'register' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Подтвердите пароль
                        </label>
                        {passwordsMatch && (
                          <span className="text-[11px] font-semibold text-emerald-500 inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Совпадает
                          </span>
                        )}
                        {passwordsMismatch && (
                          <span className="text-[11px] font-semibold text-red-500">
                            Не совпадает
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            clearErrors();
                          }}
                          placeholder="Повторите пароль ещё раз"
                          className={`w-full h-[42px] pl-10 pr-10 rounded-xl bg-[var(--bg-color)] border ${
                            passwordsMismatch
                              ? 'border-red-500/60 focus:border-red-500'
                              : passwordsMatch
                                ? 'border-emerald-500/60 focus:border-emerald-500'
                                : 'border-[var(--border-color)] focus:border-[var(--accent-color)]'
                          } text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none transition-colors box-border`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Контекстная ошибка или уведомление о сбросе пароля прямо над кнопкой действия */}
                  {errorMessage && errorSource === 'email' && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-600 dark:text-red-400 leading-snug">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {resetSentMessage && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs text-emerald-600 dark:text-emerald-400 leading-snug">
                      <Check className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{resetSentMessage}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting || Boolean(oauthLoading)}
                    className="w-full h-[42px] px-4 rounded-xl bg-[var(--accent-color)] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99] shadow-sm box-border border-none mt-1"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <span>
                        {activeTab === 'login' ? 'Войти в аккаунт' : 'Создать аккаунт'}
                      </span>
                    )}
                  </button>
                </motion.form>
              </AnimatePresence>
            </div>
          )}
        </div>
      </AnimateHeight>
    </Modal>
  );
};
