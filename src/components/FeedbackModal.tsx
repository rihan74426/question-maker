import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Copy, Send, Upload, X } from 'lucide-react';
import { QuestionPaper, UILang } from '../types';
import { STRINGS } from '../i18n/strings';

interface FeedbackModalProps {
  open: boolean;
  uiLang: UILang;
  activePaper: QuestionPaper | null;
  onClose: () => void;
}

export default function FeedbackModal({
  open,
  uiLang,
  activePaper,
  onClose,
}: FeedbackModalProps) {
  const s = STRINGS[uiLang];
  const [type, setType] = useState<'bug' | 'idea' | 'wrong-content' | 'pattern' | 'other'>('bug');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [includePaper, setIncludePaper] = useState(false);
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [screenshot, setScreenshot] = useState('');
  const [openedAt, setOpenedAt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string; smtpMissing?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setOpenedAt(Date.now());
      setStatus(null);
      setCopied(false);
    }
  }, [open]);

  if (!open) return null;

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setStatus({
        ok: false,
        msg:
          uiLang === 'bn'
            ? 'PNG, JPEG বা WebP স্ক্রিনশট ব্যবহার করুন।'
            : uiLang === 'ar'
              ? 'استخدم لقطة شاشة بصيغة PNG أو JPEG أو WebP.'
              : 'Use a PNG, JPEG, or WebP screenshot.',
      });
      return;
    }
    if (file.size > 1_200_000) {
      setStatus({
        ok: false,
        msg:
          uiLang === 'bn'
            ? 'স্ক্রিনশটটি ১.২ MB-এর ছোট হতে হবে।'
            : uiLang === 'ar'
              ? 'يجب أن يكون حجم لقطة الشاشة أقل من 1.2 ميجابايت.'
              : 'Screenshot must be under 1.2 MB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setScreenshot(String(reader.result ?? ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const buildDiagnostics = () => ({
    appVersion: '2.0.0',
    uiLang,
    screen: `${window.innerWidth}x${window.innerHeight}`,
    userAgent: navigator.userAgent,
    patternId: activePaper?.patternId ?? null,
    paperSettings: activePaper?.settings ?? null,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          message,
          contact,
          consent,
          includePaper,
          paperSnapshot: includePaper ? activePaper : null,
          diagnostics: buildDiagnostics(),
          screenshot,
          website: honeypot,
          elapsedMs: Date.now() - openedAt,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const codeText =
          typeof data.ticketCode === 'string' && data.ticketCode ? ` (${data.ticketCode})` : '';
        const msg = data.sent
          ? uiLang === 'bn'
            ? `ধন্যবাদ! আপনার বার্তা${codeText} ইমেইলে পাঠানো হয়েছে এবং অ্যাডমিনের জন্য সংরক্ষিত হয়েছে।`
            : uiLang === 'ar'
              ? `شكراً لك! تم إرسال بلاغك${codeText} بالبريد الإلكتروني وحفظه للمسؤول.`
              : `Thank you! Your report${codeText} was sent by email and saved for the admin.`
          : uiLang === 'bn'
            ? `ধন্যবাদ! আপনার বার্তা${codeText} অ্যাডমিনের পর্যালোচনার জন্য সংরক্ষিত হয়েছে।`
            : uiLang === 'ar'
              ? `شكراً لك! تم حفظ بلاغك${codeText} كتذكرة لمراجعة المسؤول.`
              : `Thank you! Your report${codeText} was saved as a ticket for admin review.`;
        setStatus({ ok: true, msg });
        setMessage('');
        setScreenshot('');
        setIncludePaper(false);
      } else {
        setStatus({
          ok: false,
          smtpMissing: Boolean(data.smtpMissing),
          msg:
            data.error ||
            (uiLang === 'bn'
              ? 'মতামত পাঠানো যায়নি।'
              : uiLang === 'ar'
                ? 'تعذر إرسال الملاحظات.'
                : 'Could not submit feedback.'),
        });
      }
    } catch {
      setStatus({
        ok: false,
        msg:
          uiLang === 'bn'
            ? 'নেটওয়ার্ক সমস্যা। নিচের বাটন থেকে বার্তাটি কপি করে রাখতে পারেন।'
            : uiLang === 'ar'
              ? 'خطأ في الشبكة. يمكنك نسخ البلاغ من الأسفل.'
              : 'Network error while reaching /api/feedback. You can copy your report below.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReport = async () => {
    const text = `[${type}] ${message}\nContact: ${contact || 'N/A'}\nDiagnostics: ${JSON.stringify(buildDiagnostics())}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-2.5 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={s.feedbackBtn}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[94dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-5 py-3.5">
          <h2 className="font-display text-lg font-semibold text-[#17202A]">{s.feedbackBtn}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={uiLang === 'bn' ? 'বন্ধ করুন' : uiLang === 'ar' ? 'إغلاق' : 'Close'}
            className="rounded-lg p-1.5 text-[#5B6575] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
          {/* Honeypot */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#475569]">
              {uiLang === 'bn' ? 'ধরন' : uiLang === 'ar' ? 'النوع' : 'Type'}
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
            >
              <option value="bug">
                {uiLang === 'bn' ? 'ত্রুটি / সমস্যা' : uiLang === 'ar' ? 'عطل / خطأ' : 'Bug / Error'}
              </option>
              <option value="idea">
                {uiLang === 'bn' ? 'নতুন প্রস্তাব' : uiLang === 'ar' ? 'فكرة ميزة' : 'Feature Idea'}
              </option>
              <option value="wrong-content">
                {uiLang === 'bn' ? 'ভুল প্রশ্ন বা উত্তর' : uiLang === 'ar' ? 'سؤال أو إجابة خاطئة' : 'Wrong Question or Answer'}
              </option>
              <option value="pattern">
                {uiLang === 'bn' ? 'প্যাটার্ন সংশোধন' : uiLang === 'ar' ? 'تصحيح نموذج' : 'Pattern Correction'}
              </option>
              <option value="other">
                {uiLang === 'bn' ? 'অন্যান্য' : uiLang === 'ar' ? 'أخرى' : 'Other'}
              </option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#475569]">
              {uiLang === 'bn' ? 'বার্তা *' : uiLang === 'ar' ? 'الرسالة *' : 'Message *'}
            </label>
            <textarea
              required
              minLength={5}
              maxLength={4000}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                uiLang === 'bn'
                  ? 'সমস্যা, মতামত বা প্যাটার্ন সংশোধনের কথা লিখুন...'
                  : uiLang === 'ar'
                  ? 'صف المشكلة أو الفكرة أو تعديل النموذج...'
                  : 'Describe the issue, idea, or pattern correction...'
              }
              className="w-full resize-y rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#475569]">
              {uiLang === 'bn'
                ? 'যোগাযোগ (ইমেইল বা ফোন, ঐচ্ছিক)'
                : uiLang === 'ar'
                ? 'التواصل (بريد إلكتروني أو هاتف، اختياري)'
                : 'Contact (email or phone, optional)'}
            </label>
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="teacher@school.edu.bd"
              className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA]"
            >
              <Upload className="h-3.5 w-3.5" />
              {screenshot
                ? uiLang === 'bn' ? 'স্ক্রিনশট বদলান' : uiLang === 'ar' ? 'تغيير الصورة' : 'Change screenshot'
                : uiLang === 'bn' ? 'স্ক্রিনশট যুক্ত করুন' : uiLang === 'ar' ? 'إرفاق لقطة شاشة' : 'Attach screenshot'}
            </button>
            {screenshot && (
              <button
                type="button"
                onClick={() => setScreenshot('')}
                className="text-xs text-[#B91C1C] hover:underline"
              >
                {uiLang === 'bn' ? 'মুছুন' : uiLang === 'ar' ? 'إزالة' : 'Remove'}
              </button>
            )}
          </div>

          <div className="space-y-2 border-t border-[#EEF1F5] pt-3 text-xs text-[#475569]">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={includePaper}
                onChange={(e) => setIncludePaper(e.target.checked)}
                className="mt-0.5 accent-[#0F5E4D]"
              />
              <span>
                {uiLang === 'bn'
                  ? 'আমার বর্তমান প্রশ্নপত্রটিও সাথে পাঠান (তা না হলে শুধু স্ক্রিনের আকার ও সেটিংস যাবে)।'
                  : uiLang === 'ar'
                  ? 'إرفاق ورقة الأسئلة الحالية (وإلا سيُرسل حجم الشاشة والإعدادات فقط).'
                  : 'Include my current question paper (otherwise only screen size, browser, and paper settings are attached).'}
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 accent-[#0F5E4D]"
              />
              <span>
                {uiLang === 'bn'
                  ? 'অ্যাপটি উন্নত করতে এই মতামত ও সাধারণ ডিভাইস তথ্য পাঠাতে সম্মত আছি।'
                  : uiLang === 'ar'
                  ? 'أوافق على مشاركة هذه الملاحظة ومعلومات الجهاز الأساسية لتحسين التطبيق.'
                  : 'I agree to share this feedback and basic device diagnostics to help improve the app.'}
              </span>
            </label>
          </div>

          {status && (
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                status.ok
                  ? 'border-[#0F766E]/30 bg-[#F0FDFA] text-[#115E59]'
                  : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              <p>{status.msg}</p>
              {!status.ok && (
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="mt-2 inline-flex items-center gap-1 font-medium underline"
                >
                  <Copy className="h-3 w-3" />
                  {copied
                    ? uiLang === 'bn' ? 'কপি হয়েছে' : uiLang === 'ar' ? 'تم النسخ' : 'Copied report text'
                    : uiLang === 'bn' ? 'রিপোর্ট কপি করুন' : uiLang === 'ar' ? 'نسخ نص البلاغ' : 'Copy report text'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E6EC] bg-[#F8FAFC] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#DCE1E8] bg-white px-3.5 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F4F9]"
          >
            {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting
              ? uiLang === 'bn' ? 'পাঠানো হচ্ছে...' : uiLang === 'ar' ? 'جاري الإرسال...' : 'Sending...'
              : uiLang === 'bn' ? 'মতামত পাঠান' : uiLang === 'ar' ? 'إرسال الملاحظة' : 'Send feedback'}
          </button>
        </div>
      </form>
    </div>
  );
}
