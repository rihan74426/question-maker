import { useState } from 'react';
import { X } from 'lucide-react';
import { UILang } from '../types';

interface TourOverlayProps {
  open: boolean;
  uiLang: UILang;
  onFinish: () => void;
}

const STEPS = {
  bn: [
    {
      title: '১। প্যাটার্ন বাছুন বা প্রশ্ন লিখুন',
      body: 'প্যাটার্ন বাটনে ক্লিক করে রেডি স্কুল/মাদ্রাসা ফরম্যাট লোড করুন, অথবা সরাসরি সেকশন, MCQ, সৃজনশীল (CQ), শূন্যস্থান ও লেখার ঘর যোগ করুন।',
    },
    {
      title: '২। গণিত ও আরবি সাপোর্ট',
      body: 'সমীকরণের জন্য $...$ (যেমন $\\frac{2}{3}$) লিখুন অথবা সিম্বল বার ব্যবহার করুন। আরবি পেপারে ডান-থেকে-বাম (RTL) এবং হরকত বাটন পাওয়া যাবে।',
    },
    {
      title: '৩। AI সহায়ক (আপনার নিজের Key)',
      body: 'সেটিংসে OpenRouter বা Gemini API key দিয়ে এক ক্লিকে প্রশ্ন তৈরি করুন বা বইয়ের ছবি থেকে প্রশ্ন বানান।',
    },
    {
      title: '৪। PDF ও Word (.docx) এক্সপোর্ট',
      body: 'PDF / প্রিন্ট বাটনে চাপলে ভেক্টর PDF হবে এবং Word বাটনে আসল সমীকরণসহ এডিটযোগ্য .docx ফাইল ডাউনলোড হবে।',
    },
  ],
  en: [
    {
      title: '1. Start with a Pattern or Add Questions',
      body: 'Pick one of the 13+ school & madrasa patterns or build your own sections, MCQs, CQs, fill-in-the-blanks, and Play–Class 1 tracing boxes.',
    },
    {
      title: '2. Maths & Arabic RTL Built In',
      body: 'Wrap LaTeX formulas in $...$ or click the symbol bar. Switch paper language to Arabic for instant RTL layout and harakat buttons.',
    },
    {
      title: '3. AI Assist (BYOK)',
      body: 'Add your OpenRouter, Gemini, OpenAI, or Claude key in Settings to generate papers from prompts or chapter photos.',
    },
    {
      title: '4. Print-ready PDF & Word Export',
      body: 'Use PDF / Print for crisp vector printing, or download an editable Word (.docx) file with real equations and script-specific fonts.',
    },
  ],
  ar: [
    {
      title: '١. اختر نموذجاً أو أضف أسئلتك',
      body: 'اختر نموذجاً جاهزاً أو أضف الأقسام وأسئلة الاختيار من متعدد والأسئلة القصيرة ومربعات الكتابة.',
    },
    {
      title: '٢. دعم الرياضيات والعربية',
      body: 'استخدم $...$ للمعادلات الرياضية وشريط التشكيل للحركات العربية مع دعم RTL الكامل.',
    },
    {
      title: '٣. مساعد الذكاء الاصطناعي',
      body: 'أضف مفتاح API الخاص بك في الإعدادات لإنشاء أسئلة من وصف نصي أو صورة صفحة.',
    },
    {
      title: '٤. تصدير PDF و Word',
      body: 'اطبع ملف PDF واضحاً أو حمّل ملف Word (.docx) قابل للتعديل مع معادلات حقيقية.',
    },
  ],
};

export default function TourOverlay({ open, uiLang, onFinish }: TourOverlayProps) {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const list = STEPS[uiLang];
  const current = list[step];

  const labels =
    uiLang === 'bn'
      ? { skip: 'বাদ দিন', back: 'পিছনে', next: 'পরবর্তী', done: 'শুরু করুন', close: 'বন্ধ করুন', aria: 'দ্রুত নির্দেশিকা' }
      : uiLang === 'ar'
      ? { skip: 'تخطي', back: 'رجوع', next: 'التالي', done: 'ابدأ التعديل', close: 'إغلاق', aria: 'جولة سريعة' }
      : { skip: 'Skip', back: 'Back', next: 'Next', done: 'Start editing', close: 'Close tour', aria: 'Quick tour' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={labels.aria}
    >
      <div className="w-full max-w-md rounded-xl border border-[#DCE1E8] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <span className="font-mono text-xs text-[#0F5E4D]">
            {step + 1} / {list.length}
          </span>
          <button
            type="button"
            onClick={onFinish}
            aria-label={labels.close}
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mt-2 font-display text-xl font-semibold text-[#17202A]">{current.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#475569]">{current.body}</p>

        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={onFinish}
            className="text-xs font-medium text-[#64748B] hover:text-[#17202A]"
          >
            {labels.skip}
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs font-medium text-[#334155]"
              >
                {labels.back}
              </button>
            )}
            {step < list.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0B473A]"
              >
                {labels.next}
              </button>
            ) : (
              <button
                type="button"
                onClick={onFinish}
                className="rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0B473A]"
              >
                {labels.done}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
