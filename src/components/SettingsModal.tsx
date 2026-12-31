import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Moon, Shield, Sun, Upload, X } from 'lucide-react';
import {
  AIProviderId,
  AISettings,
  SchoolProfile,
  ThemeMode,
  UILang,
  WORD_AR_FONTS,
  WORD_BN_FONTS,
  WORD_EN_FONTS,
  WordFontSettings,
} from '../types';
import { AI_PROVIDERS, getProviderInfo } from '../ai/providers';
import { testAIConnection } from '../ai/client';
import { STRINGS } from '../i18n/strings';
import AdminConsoleTab from './AdminConsoleTab';
import NotificationBadge from './NotificationBadge';
import { useAdminSession } from '../support/AdminSessionContext';
import {
  createEmptyUserDefaults,
  loadUserDefaults,
  saveUserDefaults,
  UserDefaults,
} from '../domain/defaults';

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'ai' | 'school' | 'fonts' | 'lang' | 'admin';
  uiLang: UILang;
  theme: ThemeMode;
  aiSettings: AISettings;
  schoolProfile: SchoolProfile;
  wordFonts: WordFontSettings;
  onClose: () => void;
  onChangeUILang: (lang: UILang) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onSaveAISettings: (next: AISettings) => void;
  onSaveSchoolProfile: (next: SchoolProfile) => void;
  onSaveWordFonts: (next: WordFontSettings) => void;
  onApplySchoolToPaper: (profile: SchoolProfile) => void;
  builtInAiConfigured?: boolean;
  builtInAiModel?: string;
  builtInFallbackCount?: number;
  onModelsUpdated?: () => void;
}

export default function SettingsModal({
  open,
  initialTab = 'school',
  uiLang,
  theme,
  aiSettings,
  schoolProfile,
  wordFonts,
  onClose,
  onChangeUILang,
  onChangeTheme,
  onSaveAISettings,
  onSaveSchoolProfile,
  onSaveWordFonts,
  onApplySchoolToPaper,
  builtInAiConfigured = false,
  builtInAiModel = 'openrouter/free',
  builtInFallbackCount = 0,
  onModelsUpdated,
}: SettingsModalProps) {
  const { token: adminToken, summary: adminSummary } = useAdminSession();
  const s = STRINGS[uiLang];
  const [tab, setTab] = useState<'ai' | 'school' | 'fonts' | 'lang' | 'admin'>(initialTab);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [userDefaults, setUserDefaults] = useState<UserDefaults>(() => loadUserDefaults());
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setUserDefaults(loadUserDefaults());
    }
  }, [open, initialTab]);

  if (!open) return null;

  const providerInfo = getProviderInfo(aiSettings.provider);

  const handleProviderChange = (provider: AIProviderId) => {
    const info = getProviderInfo(provider);
    onSaveAISettings({
      ...aiSettings,
      provider,
      model: info.defaultModel,
    });
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testAIConnection(aiSettings);
      setTestResult({ ok: true, msg: `Connected successfully (${reply})` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Connection failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setLogoError('Please choose a PNG, JPEG, or WebP logo.');
      return;
    }
    if (file.size > 500_000) {
      setLogoError('Logo must be under 500 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      onSaveSchoolProfile({
        ...schoolProfile,
        logoDataUrl: String(reader.result ?? ''),
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-2.5 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={s.settingsBtn}
    >
      <div className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-3 sm:px-5 sm:py-3.5">
          <h2 className="font-display text-base font-semibold text-[#17202A] sm:text-lg">{s.settingsBtn}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6575] hover:bg-[#F1F4F9] hover:text-[#17202A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[#EEF1F5] bg-[#F8FAFC] px-3 py-2 sm:px-4">
          {(
            [
              { id: 'school', label: s.schoolProfile },
              { id: 'lang', label: uiLang === 'bn' ? 'ভাষা ও ডিফল্ট' : uiLang === 'ar' ? 'اللغة والافتراضيات' : 'Language & Defaults' },
              { id: 'fonts', label: uiLang === 'bn' ? 'Word ফন্ট' : uiLang === 'ar' ? 'خطوط Word' : 'Word Fonts' },
              { id: 'ai', label: uiLang === 'bn' ? 'AI প্রোভাইডার' : uiLang === 'ar' ? 'مزود الذكاء' : 'AI Providers' },
              { id: 'admin', label: uiLang === 'bn' ? 'অ্যাডমিন' : uiLang === 'ar' ? 'المشرف' : 'Admin' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                tab === item.id
                  ? 'bg-white text-[#17202A] shadow-xs ring-1 ring-[#DCE1E8]'
                  : 'text-[#5B6575] hover:text-[#17202A]'
              }`}
            >
              {item.id === 'admin' && <Shield className="h-3 w-3" />}
              {item.label}
              {item.id === 'admin' && adminToken && adminSummary && (
                adminSummary.unread > 0 ? (
                  <NotificationBadge
                    count={adminSummary.unread}
                    tone="unread"
                    label={`${adminSummary.unread} unread tickets`}
                  />
                ) : adminSummary.unresolved > 0 ? (
                  <NotificationBadge
                    count={adminSummary.unresolved}
                    tone="unresolved"
                    label={`${adminSummary.unresolved} unresolved tickets`}
                  />
                ) : null
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'ai' && (
            <div className="space-y-4">
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  builtInAiConfigured && !aiSettings.apiKey.trim()
                    ? 'border-[#0F5E4D]/30 bg-[#F0FDF9] text-[#0F5E4D]'
                    : 'border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]'
                }`}
              >
                {aiSettings.apiKey.trim() ? (
                  <span>
                    Currently using <strong>your personal key</strong> ({providerInfo.name}). Remove the key below anytime to switch back to the built-in free helper.
                  </span>
                ) : builtInAiConfigured ? (
                  <span>
                    <strong>Built-in Free Helper is ready</strong> (<code className="font-mono text-[11px]">{builtInAiModel}</code>
                    {builtInFallbackCount > 0 ? ` + ${builtInFallbackCount} fallback${builtInFallbackCount === 1 ? '' : 's'}` : ''}
                    ). Regular teachers need no API key. Only fill in the fields below if you want to use your own personal quota.
                  </span>
                ) : (
                  <span>
                    The built-in server helper is not configured yet. Configure a server-side AI provider (Gemini, xAI Grok, or OpenRouter) for everyone, or paste your own personal key below.
                  </span>
                )}
              </div>

              <div className="rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E]">
                {s.sharedKeyWarning}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#475569]">Provider (9 options)</label>
                <select
                  value={aiSettings.provider}
                  onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
                  className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                >
                  {AI_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.supportsVision ? '· Vision' : '· Text only'}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>{providerInfo.note}</span>
                  {providerInfo.keyUrl && (
                    <a
                      href={providerInfo.keyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#0F5E4D] hover:underline"
                    >
                      Get key
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              {aiSettings.provider === 'custom' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">
                    Custom Base URL (OpenAI-compatible)
                  </label>
                  <input
                    type="url"
                    value={aiSettings.customBaseUrl}
                    onChange={(e) =>
                      onSaveAISettings({ ...aiSettings, customBaseUrl: e.target.value })
                    }
                    placeholder="https://your-gateway.example.com/v1"
                    className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 font-mono text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#475569]">
                    {uiLang === 'bn' ? 'API কী' : uiLang === 'ar' ? 'مفتاح API' : 'API Key'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="text-xs font-medium text-[#0F5E4D] hover:underline"
                  >
                    {showKey
                      ? uiLang === 'bn'
                        ? 'লুকান'
                        : uiLang === 'ar'
                          ? 'إخفاء'
                          : 'Hide'
                      : uiLang === 'bn'
                        ? 'দেখান'
                        : uiLang === 'ar'
                          ? 'إظهار'
                          : 'Show'}
                  </button>
                </div>
                <input
                  type={showKey ? 'text' : 'password'}
                  value={aiSettings.apiKey}
                  onChange={(e) =>
                    onSaveAISettings({ ...aiSettings, apiKey: e.target.value })
                  }
                  placeholder={
                    uiLang === 'bn'
                      ? 'আপনার API কী পেস্ট করুন'
                      : uiLang === 'ar'
                        ? 'ألصق مفتاح API الخاص بك'
                        : 'Paste your provider API key'
                  }
                  autoComplete="off"
                  className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 font-mono text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#475569]">
                  {uiLang === 'bn' ? 'মডেল আইডি (পরিবর্তনযোগ্য)' : uiLang === 'ar' ? 'معرّف النموذج (قابل للتعديل)' : 'Model ID (editable)'}
                </label>
                <input
                  type="text"
                  value={aiSettings.model}
                  onChange={(e) =>
                    onSaveAISettings({ ...aiSettings, model: e.target.value })
                  }
                  placeholder={providerInfo.defaultModel || 'Enter model ID'}
                  className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 font-mono text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !aiSettings.apiKey.trim()}
                  className="rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0B473A] disabled:opacity-50"
                >
                  {testing
                    ? uiLang === 'bn'
                      ? 'পরীক্ষা হচ্ছে...'
                      : uiLang === 'ar'
                        ? 'جارٍ الاختبار...'
                        : 'Testing...'
                    : uiLang === 'bn'
                      ? 'সংযোগ পরীক্ষা করুন'
                      : uiLang === 'ar'
                        ? 'اختبار الاتصال'
                        : 'Test Connection'}
                </button>
                {aiSettings.apiKey && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveAISettings({ ...aiSettings, apiKey: '' });
                      setTestResult(null);
                    }}
                    className="text-xs font-medium text-[#B91C1C] hover:underline"
                  >
                    {uiLang === 'bn' ? 'সংরক্ষিত কী মুছুন' : uiLang === 'ar' ? 'حذف المفتاح المحفوظ' : 'Remove saved key'}
                  </button>
                )}
              </div>

              {testResult && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    testResult.ok
                      ? 'border-[#0F766E]/30 bg-[#F0FDFA] text-[#115E59]'
                      : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {testResult.msg}
                </p>
              )}
            </div>
          )}

          {tab === 'school' && (
            <div className="space-y-4">
              <p className="text-xs text-[#5B6575]">
                Save your school or madrasa details once and apply them to any new or existing paper.
              </p>

              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#DCE1E8] bg-[#F8FAFC]">
                  {schoolProfile.logoDataUrl ? (
                    <img
                      src={schoolProfile.logoDataUrl}
                      alt="School logo"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[11px] text-[#94A3B8]">Logo</span>
                  )}
                </div>
                <div className="space-y-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload logo
                    </button>
                    {schoolProfile.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => onSaveSchoolProfile({ ...schoolProfile, logoDataUrl: '' })}
                        className="text-xs text-[#B91C1C] hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {logoError && <p className="text-xs text-[#B91C1C]">{logoError}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[#475569]">Institution Name</label>
                  <input
                    type="text"
                    value={schoolProfile.schoolName}
                    onChange={(e) =>
                      onSaveSchoolProfile({ ...schoolProfile, schoolName: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[#475569]">
                    Arabic / Secondary Name (optional)
                  </label>
                  <input
                    type="text"
                    dir="auto"
                    value={schoolProfile.schoolNameAlt}
                    onChange={(e) =>
                      onSaveSchoolProfile({ ...schoolProfile, schoolNameAlt: e.target.value })
                    }
                    placeholder="e.g. اسم المدرسة / المعهد"
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[#475569]">Address</label>
                  <input
                    type="text"
                    value={schoolProfile.schoolAddress}
                    onChange={(e) =>
                      onSaveSchoolProfile({ ...schoolProfile, schoolAddress: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#475569]">Default Exam Title</label>
                  <input
                    type="text"
                    value={schoolProfile.examTitle}
                    onChange={(e) =>
                      onSaveSchoolProfile({ ...schoolProfile, examTitle: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#475569]">Default Time</label>
                  <input
                    type="text"
                    value={schoolProfile.defaultDuration}
                    onChange={(e) =>
                      onSaveSchoolProfile({ ...schoolProfile, defaultDuration: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[#475569]">Default Instructions</label>
                  <textarea
                    rows={2}
                    value={schoolProfile.defaultInstructions}
                    onChange={(e) =>
                      onSaveSchoolProfile({
                        ...schoolProfile,
                        defaultInstructions: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => onApplySchoolToPaper(schoolProfile)}
                className="rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B473A]"
              >
                Apply to current paper
              </button>
            </div>
          )}

          {tab === 'fonts' && (
            <div className="space-y-4">
              <p className="rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] px-3.5 py-2.5 text-xs leading-relaxed text-[#475569]">
                Word (.docx) files store font names only. Choose fonts installed on the computer opening the file. Default: <strong>Nirmala UI</strong> (Bangla), <strong>Sakkal Majalla</strong> (Arabic), <strong>Calibri</strong> (English).
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">Bangla Font</label>
                  <select
                    value={wordFonts.bnFont}
                    onChange={(e) => onSaveWordFonts({ ...wordFonts, bnFont: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  >
                    {WORD_BN_FONTS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">Arabic Font</label>
                  <select
                    value={wordFonts.arFont}
                    onChange={(e) => onSaveWordFonts({ ...wordFonts, arFont: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  >
                    {WORD_AR_FONTS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">English Font</label>
                  <select
                    value={wordFonts.enFont}
                    onChange={(e) => onSaveWordFonts({ ...wordFonts, enFont: e.target.value })}
                    className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  >
                    {WORD_EN_FONTS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {tab === 'lang' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#17202A]">
                  {uiLang === 'bn' ? 'থিম (আলো / অন্ধকার)' : uiLang === 'ar' ? 'المظهر' : 'Appearance'}
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-start transition-colors ${
                      theme === 'light'
                        ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                        : 'border-[#DCE1E8] bg-white text-[#17202A] hover:border-[#94A3B8]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Sun className="h-4 w-4 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold">
                          {uiLang === 'bn' ? 'হালকা মোড' : uiLang === 'ar' ? 'الوضع الفاتح' : 'Light Mode'}
                        </div>
                        <div className="text-xs text-[#64748B]">Crisp paper & emerald ink</div>
                      </div>
                    </div>
                    {theme === 'light' && <Check className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-start transition-colors ${
                      theme === 'dark'
                        ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                        : 'border-[#DCE1E8] bg-white text-[#17202A] hover:border-[#94A3B8]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Moon className="h-4 w-4 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold">
                          {uiLang === 'bn' ? 'আরামদায়ক ডার্ক' : uiLang === 'ar' ? 'الوضع الداكن الدافئ' : 'Soothing Dark'}
                        </div>
                        <div className="text-xs text-[#64748B]">Warm rosewood & muted wine</div>
                      </div>
                    </div>
                    {theme === 'dark' && <Check className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-[#EEF1F5] pt-5">
                <h3 className="text-xs font-semibold text-[#17202A]">
                  {uiLang === 'bn' ? 'ইন্টারফেসের ভাষা' : uiLang === 'ar' ? 'لغة الواجهة' : 'Interface Language'}
                </h3>
                <p className="text-xs text-[#5B6575]">
                  {uiLang === 'bn'
                    ? 'শুরুতে আপনার অঞ্চলের ভাষা (বাংলা বা আরবি) স্বয়ংক্রিয়ভাবে নির্বাচন হয়। যেকোনো সময় এখান থেকে পরিবর্তন করতে পারবেন।'
                    : uiLang === 'ar'
                      ? 'يتم تحديد لغة منطقتك تلقائياً ويمكنك تغييرها في أي وقت من هنا.'
                      : 'Defaults automatically to your region’s native language (Bangla or Arabic), or English otherwise. You can override it anytime here.'}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: 'bn',
                        label: 'বাংলা',
                        sub: uiLang === 'bn' ? 'বাংলা ইন্টারফেস' : uiLang === 'ar' ? 'واجهة بنغالية' : 'Bangla interface',
                      },
                      {
                        id: 'en',
                        label: 'English',
                        sub: uiLang === 'bn' ? 'বাম-থেকে-ডান (LTR)' : uiLang === 'ar' ? 'من اليسار لليمين' : 'LTR interface',
                      },
                      {
                        id: 'ar',
                        label: 'العربية',
                        sub: uiLang === 'bn' ? 'ডান-থেকে-বাম (RTL)' : uiLang === 'ar' ? 'من اليمين لليسار' : 'RTL interface',
                      },
                    ] as const
                  ).map((item) => {
                    const active = uiLang === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeUILang(item.id)}
                        className={`flex items-center justify-between rounded-lg border px-4 py-3 text-start transition-colors ${
                          active
                            ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                            : 'border-[#DCE1E8] bg-white text-[#17202A] hover:border-[#94A3B8]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{item.label}</div>
                          <div className="text-xs text-[#64748B]">{item.sub}</div>
                        </div>
                        {active && <Check className="h-4 w-4" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 border-t border-[#EEF1F5] pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-[#17202A]">
                      {uiLang === 'bn'
                        ? 'নতুন প্রশ্নের জন্য পছন্দের সেটিংস মনে রাখুন'
                        : uiLang === 'ar'
                        ? 'تذكّر الإعدادات الافتراضية للأسئلة الجديدة'
                        : 'Remember paper layout defaults'}
                    </h3>
                    <p className="mt-1 text-xs text-[#5B6575]">
                      {uiLang === 'bn'
                        ? 'চালু করলে শ্রেণি ও বিষয়ভেদে আপনার পেজ সাইজ, কলাম ও ফাঁকা জায়গার পছন্দ নতুন প্রশ্নপত্রে স্বয়ংক্রিয়ভাবে ব্যবহৃত হবে।'
                        : uiLang === 'ar'
                        ? 'عند التفعيل تُطبّق تفضيلاتك لحجم الورقة والأعمدة والتباعد تلقائياً على الأوراق الجديدة فقط.'
                        : 'Opt-in only. When enabled, your size, column, and spacing preferences apply to newly created papers without overwriting existing ones.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={userDefaults.remember}
                    onClick={() => {
                      const next: UserDefaults = {
                        ...userDefaults,
                        remember: !userDefaults.remember,
                      };
                      setUserDefaults(next);
                      saveUserDefaults(next);
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      userDefaults.remember ? 'bg-[#0F5E4D]' : 'bg-[#CBD5E1]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        userDefaults.remember ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {Object.keys(userDefaults.perContext).length > 0 && (
                  <div className="flex items-center justify-between rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                    <span>
                      {Object.keys(userDefaults.perContext).length} saved context preset(s)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const cleared: UserDefaults = {
                          ...createEmptyUserDefaults(),
                          remember: userDefaults.remember,
                        };
                        setUserDefaults(cleared);
                        saveUserDefaults(cleared);
                      }}
                      className="font-medium text-[#B91C1C] hover:underline"
                    >
                      {uiLang === 'bn' ? 'রিসেট করুন' : uiLang === 'ar' ? 'إعادة ضبط' : 'Reset'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'admin' && (
            <AdminConsoleTab uiLang={uiLang} onModelsUpdated={onModelsUpdated} />
          )}
        </div>
      </div>
    </div>
  );
}
