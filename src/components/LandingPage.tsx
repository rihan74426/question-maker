import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Languages,
  LayoutGrid,
  ListChecks,
  Printer,
  Sigma,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { PaperPattern, QuestionPaper, UILang } from '../types';
import { STRINGS } from '../i18n/strings';
import { parseTeacherIntent } from '../ai/intent';
import InteractiveGridBackground from './InteractiveGridBackground';

interface LandingPageProps {
  uiLang: UILang;
  patterns: PaperPattern[];
  recentPapers?: QuestionPaper[];
  onOpenEditor: () => void;
  onStartFromPattern: (pattern: PaperPattern) => void;
  onQuickStart?: (mode: 'wizard' | 'blank', query: string) => void;
  onResumePaper?: (paperId: string) => void;
  onOpenLegal: (page: 'privacy' | 'terms') => void;
  onOpenFeedback: () => void;
}

type ConsoleMode = 'wizard' | 'blank' | 'pattern';
type PreviewScript = 'bn' | 'en' | 'ar';

const SAMPLE_PROMPTS: Record<UILang, string[]> = {
  bn: [
    '৬ষ্ঠ শ্রেণি · গণিত · ভগ্নাংশ ও শতকরা',
    '৮ম শ্রেণি · বিজ্ঞান · বল ও গতি (সৃজনশীল)',
    'প্লে · বাংলা · বর্ণমালা ও চিত্রাঙ্কন',
  ],
  en: [
    'Class 8 · Science · Force & Motion',
    'Class 5 · Math · Fractions & Decimals',
    'SSC · Physics · Optics MCQ Sheet',
  ],
  ar: [
    'الصف الرابع · اللغة العربية · النحو',
    'الصف السادس · القرآن والتجويد',
    'الصف الثاني · الفقه والعقيدة',
  ],
};

function useRevealObserver() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = root.querySelectorAll<HTMLElement>('.qpm-reveal');
    if (targets.length === 0) return;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -30px 0px' }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return ref;
}

export default function LandingPage({
  uiLang,
  patterns,
  recentPapers = [],
  onOpenEditor,
  onStartFromPattern,
  onQuickStart,
  onResumePaper,
  onOpenLegal,
  onOpenFeedback,
}: LandingPageProps) {
  const s = STRINGS[uiLang];
  const shellRef = useRevealObserver();
  const [mode, setMode] = useState<ConsoleMode>('wizard');
  const [query, setQuery] = useState('');
  const [previewScript, setPreviewScript] = useState<PreviewScript>(uiLang);
  const featuredPatterns = patterns.slice(0, 6);
  const liveIntent = parseTeacherIntent(query, uiLang);

  useEffect(() => {
    setPreviewScript(uiLang);
  }, [uiLang]);

  const copy =
    uiLang === 'bn'
      ? {
          eyebrow: 'স্কুল, মাদ্রাসা ও কোচিং সেন্টারের জন্য বিনামূল্যে · কোনো লগইন নেই',
          heroTitle: 'একটি জীবন্ত ড্যাশবোর্ডে তৈরি করুন প্রিন্ট-রেডি প্রশ্নপত্র',
          heroSub:
            'বাংলা, ইংরেজি ও আরবি (RTL), সৃজনশীল (CQ), MCQ, গণিত সমীকরণ এবং সরাসরি Word (.docx) ও ভেক্টর PDF — মোবাইল বা কম্পিউটার থেকেই।',
          promptLabel: 'যে বিষয় বা শ্রেণির প্রশ্নপত্র তৈরি করতে চান লিখুন',
          placeholder: 'যেমন: ৮ম শ্রেণি বিজ্ঞান — বল ও গতি',
          modeWizard: 'গাইডেড সেটআপ',
          modeBlank: 'খালি কাগজ',
          modePattern: 'রেডি প্যাটার্ন',
          modeHintWizard: 'ধাপে ধাপে ভাষা, শ্রেণি, ধরন ও নম্বর বণ্টন ঠিক করে শুরু করবে।',
          modeHintBlank: 'সরাসরি খালি কাগজে খুলে Add+ বা ড্র্যাগ করে প্রশ্ন সাজান।',
          modeHintPattern: 'নিচের প্রস্তুত স্কুল ও কোচিং কাঠামোগুলোতে নিয়ে যাবে।',
          ctaSecondary: 'গাইডেড সেটআপ শুরু',
          railLabel: 'যেসব কাজের জন্য তৈরি',
          showcaseTitle: 'তিন ভাষায় নির্ভুল প্রিন্ট আউটপুট',
          showcaseSub: 'সম্পূর্ণ পাতা ডার্ক মোডে থাকলেও প্রশ্নপত্রটি সবসময় সাদা ও প্রিন্ট-রেডি থাকে।',
          capsHeading: 'প্রশ্নপত্র নির্মাণের প্রতিটি ধাপ এক জায়গায়',
          patternsHeading: 'এক ক্লিকেই প্রস্তুত প্যাটার্ন থেকে শুরু',
          patternsSub: 'বিভাগ, নম্বর বণ্টন, কলাম ও ক্রমিক নম্বর স্বয়ংক্রিয়ভাবে বসে যাবে।',
          seeAll: 'এডিটরে সব প্যাটার্ন দেখুন',
          bottomTitle: 'পরবর্তী পরীক্ষার প্রশ্নপত্র আজই তৈরি করুন',
          bottomSub: 'সব ডেটা আপনার ব্রাউজারেই সুরক্ষিত থাকে — কোনো অ্যাকাউন্ট বা ফি নেই।',
        }
      : uiLang === 'ar'
      ? {
          eyebrow: 'مجاني للمدارس والمعاهد ومراكز التدريب · بدون تسجيل دخول',
          heroTitle: 'صمّم أوراق اختبار جاهزة للطباعة بسرعة ودقة',
          heroSub:
            'يدعم البنغالية والإنجليزية والعربية (من اليمين لليسار)، معادلات الرياضيات، التخطيط المزدوج وتصدير Word (.docx) و PDF.',
          promptLabel: 'اكتب المادة أو الصف الذي تريد إعداد اختباره',
          placeholder: 'مثال: الصف الرابع — اللغة العربية',
          modeWizard: 'إعداد موجه',
          modeBlank: 'ورقة فارغة',
          modePattern: 'نماذج جاهزة',
          modeHintWizard: 'يمرّ معك خطوة بخطوة لضبط اللغة والصف ونوع الورقة والدرجات.',
          modeHintBlank: 'يفتح ورقة فارغة مباشرة مع زر Add+ وسحب الأسئلة وترتيبها.',
          modeHintPattern: 'ينقلك مباشرة إلى النماذج الجاهزة في الأسفل.',
          ctaSecondary: 'بدء الإعداد الموجه',
          railLabel: 'مصمم ليدعم',
          showcaseTitle: 'معاينة طباعة دقيقة بثلاث لغات',
          showcaseSub: 'تبقى ورقة الاختبار بيضاء وواضحة للطباعة دائمًا حتى في الوضع الداكن.',
          capsHeading: 'كل ما تحتاجه لإعداد ورقة اختبار متكاملة',
          patternsHeading: 'ابدأ من نموذج جاهز بنقرة واحدة',
          patternsSub: 'تُحمَّل الأقسام والدرجات والأعمدة والترقيم تلقائيًا.',
          seeAll: 'عرض جميع النماذج في المحرر',
          bottomTitle: 'أعدّ اختبارك القادم الآن',
          bottomSub: 'تبقى بياناتك محفوظة في متصفحك مباشرة دون الحاجة لحساب.',
        }
      : {
          eyebrow: 'Free for schools, madrasas & coaching centres · No login needed',
          heroTitle: 'Exam papers built with precision and speed',
          heroSub:
            'Create print-ready Bangla, English, and Arabic (RTL) papers with live preview, CQ & MCQ layouts, math equations, and editable Word (.docx) export.',
          promptLabel: 'Type a class, subject, or chapter to start',
          placeholder: 'e.g. Class 8 Science — Force & Motion',
          modeWizard: 'Setup Wizard',
          modeBlank: 'Blank Sheet',
          modePattern: 'Ready Patterns',
          modeHintWizard: 'Guides you step by step through language, paper type, class, and marks.',
          modeHintBlank: 'Opens straight onto a blank sheet with Add+ and drag-to-reorder.',
          modeHintPattern: 'Jumps directly to ready NCTB, madrasa, and coaching layouts below.',
          ctaSecondary: 'Start Guided Setup',
          railLabel: 'Built natively for',
          showcaseTitle: 'Print-true output across every script',
          showcaseSub: 'Your workspace stays calm and focused while the paper sheet always prints crisp white.',
          capsHeading: 'Every tool behind a clean exam sheet',
          patternsHeading: 'Launch from a ready layout',
          patternsSub: 'Sections, marks distribution, columns, and numbering load in one click.',
          seeAll: 'Browse all patterns in Editor',
          bottomTitle: 'Ready for your next exam paper?',
          bottomSub: 'Everything saves locally in your browser — fast, private, and free.',
        };

  const modeHint =
    mode === 'wizard'
      ? copy.modeHintWizard
      : mode === 'blank'
      ? copy.modeHintBlank
      : copy.modeHintPattern;

  const handleConsoleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'pattern') {
      document.getElementById('ready-patterns')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (onQuickStart) {
      onQuickStart(mode, query.trim());
    } else {
      onOpenEditor();
    }
  };

  const capabilities =
    uiLang === 'bn'
      ? [
          {
            num: '০১.',
            icon: Languages,
            title: 'বাংলা · English · العربية',
            desc: 'আরবিতে সম্পূর্ণ RTL লেআউট, স্থানীয় বা ইংরেজি সংখ্যা বাছাই, হরকত টুলবার এবং মিশ্র ভাষার গণিত সমর্থন।',
          },
          {
            num: '০২.',
            icon: BookOpen,
            title: '১১টি আসল প্রশ্ন ফরম্যাট',
            desc: 'MCQ গ্রিড, NCTB সৃজনশীল (CQ), বহুপদী উদ্দীপক, অনুচ্ছেদ, মিলকরণ ছক, বক্স গ্রিড ও আঁকার ছবি।',
          },
          {
            num: '০৩.',
            icon: Printer,
            title: 'নির্ভুল কলাম PDF প্রিন্ট',
            desc: 'দুই কলামের পেপারে প্রথম কলাম পূর্ণ হয়ে দ্বিতীয় কলাম শুরু হয়; A4/A5/B5/Legal ও ২-আপ প্রিন্ট।',
          },
          {
            num: '০৪.',
            icon: FileText,
            title: 'এডিটযোগ্য Word (.docx)',
            desc: 'প্রতিষ্ঠানের লোগো, আসল Word সমীকরণ, ডানদিকে সাজানো নম্বর ও ভাষার উপযোগী ফন্টসহ ডাউনলোড।',
          },
        ]
      : uiLang === 'ar'
      ? [
          {
            num: '٠١.',
            icon: Languages,
            title: 'বাংলা · English · العربية',
            desc: 'دعم كامل للاتجاه من اليمين لليسار (RTL) مع اختيار الأرقام وشريط التشكيل وعزل معادلات الرياضيات.',
          },
          {
            num: '٠٢.',
            icon: BookOpen,
            title: '١١ نمط سؤال حقيقي',
            desc: 'اختيار من متعدد، أسئلة مقالية مركبة (CQ)، نصوص قراءة، جداول مطابقة، شبكات مربعات ورسوم.',
          },
          {
            num: '٠٣.',
            icon: Printer,
            title: 'طباعة PDF دقيقة بعمودين',
            desc: 'يُملأ العمود الأول بالكامل قبل الانتقال للثاني، مع أحجام A4/A5/B5/Legal وطباعة نسختين بالصفحة.',
          },
          {
            num: '٠٤.',
            icon: FileText,
            title: 'تصدير Word (.docx) قابل للتعديل',
            desc: 'تصدير الشعار ومعادلات Word الأصلية والدرجات المحاذاة والخطوط المخصصة لكل لغة.',
          },
        ]
      : [
          {
            num: '01.',
            icon: Languages,
            title: 'বাংলা · English · العربية',
            desc: 'Full container-level RTL Arabic layout, local or Western digits toggle, harakat toolbar, and mixed-script math isolation.',
          },
          {
            num: '02.',
            icon: BookOpen,
            title: '11 Authentic Formats',
            desc: 'MCQ auto-fit grids, NCTB creative (CQ) parts, multi-statement stems, passages, matching tables, box grids, and SVG drawing shapes.',
          },
          {
            num: '03.',
            icon: Printer,
            title: 'Sequential Column PDF',
            desc: 'Two-column papers fill the first column to the page end before moving across, with A4/A5/B5/Legal and 2-up half-sheet printing.',
          },
          {
            num: '04.',
            icon: FileText,
            title: 'Editable Word (.docx)',
            desc: 'Exports your school logo, native OMML Word equations, right-aligned marks, hanging indents, and script-specific fonts.',
          },
        ];

  const nativeItems = [
    { icon: Languages, label: 'বাংলা · EN · العربية' },
    { icon: GraduationCap, label: uiLang === 'bn' ? 'NCTB বোর্ড' : uiLang === 'ar' ? 'المنهج الوطني' : 'NCTB Board' },
    { icon: BookOpen, label: uiLang === 'bn' ? 'মাদ্রাসা' : uiLang === 'ar' ? 'المدارس الدينية' : 'Madrasa' },
    { icon: ListChecks, label: uiLang === 'bn' ? 'কোচিং MCQ / CQ' : uiLang === 'ar' ? 'اختبارات MCQ / CQ' : 'Coaching MCQ / CQ' },
    { icon: Sigma, label: uiLang === 'bn' ? 'KaTeX গণিত' : uiLang === 'ar' ? 'معادلات KaTeX' : 'KaTeX Math' },
    { icon: Printer, label: uiLang === 'bn' ? 'ভেক্টর PDF' : uiLang === 'ar' ? 'طباعة PDF' : 'Vector PDF' },
    { icon: FileCode2, label: 'Word .docx' },
  ];

  return (
    <div
      ref={shellRef}
      className="qpm-landing-shell relative min-h-[calc(100vh-4rem)] overflow-x-clip"
    >
      {/* Living interactive grid backdrop spanning the entire landing page */}
      <InteractiveGridBackground />

      <div className="relative z-10">
        {/* Hero Section — Cinematic centered layout with glowing command console */}
        <section className="mx-auto flex max-w-[1160px] flex-col items-center px-4 pb-16 pt-14 text-center sm:px-6 sm:pb-24 sm:pt-20 lg:px-8">
          <p className="text-xs font-medium tracking-wide text-[#0F5E4D]">
            {copy.eyebrow}
          </p>

          <h1
            className="mt-4 max-w-4xl font-display font-semibold leading-[1.09] tracking-tight text-[#17202A]"
            style={{ fontSize: 'clamp(2.2rem, 4.4vw, 3.6rem)' }}
          >
            {copy.heroTitle}
          </h1>

          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-[#475569] sm:text-base">
            {copy.heroSub}
          </p>

          {/* Command-style interactive launcher */}
          <div className="mt-10 w-full max-w-[680px] text-start">
            <p className="mb-2 px-1 text-xs text-[#64748B]">
              {copy.promptLabel}
            </p>

            <form onSubmit={handleConsoleSubmit} className="qpm-command-box rounded-sm">
              <div className="qpm-command-sweep" aria-hidden="true" />

              {/* Input Row */}
              <div className="flex items-center gap-3 border-b border-[#DCE1E8] px-4 py-3.5 sm:px-5 sm:py-4">
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#64748B]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={copy.placeholder}
                  aria-label={copy.promptLabel}
                  className="w-full border-0 bg-transparent p-0 text-sm text-[#17202A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-0 sm:text-[15px]"
                />
              </div>

              {/* Mode Selector + Chamfered Submit Arrow */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'wizard', label: copy.modeWizard, icon: ListChecks },
                      { id: 'blank', label: copy.modeBlank, icon: FileText },
                      { id: 'pattern', label: copy.modePattern, icon: LayoutGrid },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMode(item.id)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xs px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#F0FDF9] text-[#0F5E4D] ring-1 ring-[#0F5E4D]/35'
                            : 'text-[#5B6575] hover:bg-[#F1F4F9] hover:text-[#17202A]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  aria-label={copy.modeWizard}
                  className="qpm-chamfer-btn inline-flex h-10 w-12 shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>

            {/* Live parsed intent confirmation + sample prompts */}
            <div className="mt-3 flex flex-col items-center gap-2 text-center">
              {liveIntent.matchedAnything ? (
                <p className="inline-flex flex-wrap items-center justify-center gap-x-2 text-xs font-medium text-[#0F5E4D]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {uiLang === 'bn'
                      ? 'যা বুঝলাম:'
                      : uiLang === 'ar'
                      ? 'ما تم فهمه:'
                      : 'Understood:'}
                  </span>
                  <span className="text-[#17202A]">
                    {[
                      liveIntent.className,
                      liveIntent.subject,
                      liveIntent.fullMarks ? `${liveIntent.fullMarks} marks` : undefined,
                      liveIntent.duration,
                      liveIntent.suggestedTypes.length > 0
                        ? liveIntent.suggestedTypes.map((tp) => tp.toUpperCase()).join(' + ')
                        : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-[#64748B]">{modeHint}</p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11.5px] text-[#64748B]">
                {SAMPLE_PROMPTS[uiLang].map((sample, i) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setQuery(sample);
                      setMode('wizard');
                    }}
                    className="transition-colors hover:text-[#0F5E4D] hover:underline"
                  >
                    {i > 0 && (
                      <span className="me-3 text-[#94A3B8] no-underline" aria-hidden="true">
                        ·
                      </span>
                    )}
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary & Secondary CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenEditor}
              className="qpm-chamfer-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap px-7 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
            >
              {s.openEditor}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (onQuickStart) onQuickStart('wizard', query.trim());
                else onOpenEditor();
              }}
              className="qpm-outline-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap px-6 py-2.5 text-sm font-medium text-[#17202A]"
            >
              <ListChecks className="h-4 w-4 text-[#0F5E4D]" />
              {copy.ctaSecondary}
            </button>
          </div>

          {/* Outcome-First 3 Starting Paths */}
          <div className="mt-14 grid w-full max-w-[960px] grid-cols-1 gap-4 text-start md:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                if (onQuickStart) onQuickStart('wizard', query.trim());
                else onOpenEditor();
              }}
              className="qpm-glow-card group flex flex-col rounded-sm p-5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
            >
              <div className="flex items-center justify-between">
                <ListChecks className="h-4.5 w-4.5 text-[#0F5E4D]" />
                <span className="text-[11px] font-medium text-[#0F5E4D]">
                  {uiLang === 'bn' ? 'প্রস্তাবিত' : uiLang === 'ar' ? 'مُوصى به' : 'Recommended'}
                </span>
              </div>
              <span className="mt-3 text-base font-semibold text-[#17202A]">
                {uiLang === 'bn'
                  ? 'ধাপে ধাপে তৈরি করুন'
                  : uiLang === 'ar'
                  ? 'إنشاء موجه بالخطوات'
                  : 'Create with Setup'}
              </span>
              <span className="mt-1 text-xs leading-relaxed text-[#5B6575]">
                {uiLang === 'bn'
                  ? 'নতুনদের জন্য — ভাষা, শ্রেণি ও নম্বর বণ্টন ঠিক করে সহজেই শুরু করুন।'
                  : uiLang === 'ar'
                  ? 'للمبتدئين — يضبط اللغة والصف وتوزيع الدرجات تلقائيًا.'
                  : 'Best for beginners — picks defaults, structure, and marks distribution.'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('ready-patterns')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="qpm-glow-card group flex flex-col rounded-sm p-5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
            >
              <div className="flex items-center justify-between">
                <LayoutGrid className="h-4.5 w-4.5 text-[#0F5E4D]" />
                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                  {patterns.length}
                </span>
              </div>
              <span className="mt-3 text-base font-semibold text-[#17202A]">
                {uiLang === 'bn'
                  ? 'রেডি প্যাটার্ন ব্যবহার'
                  : uiLang === 'ar'
                  ? 'استخدام نموذج جاهز'
                  : 'Use a Template'}
              </span>
              <span className="mt-1 text-xs leading-relaxed text-[#5B6575]">
                {uiLang === 'bn'
                  ? 'স্কুল, মাদ্রাসা ও কোচিং সেন্টারের তৈরি কাঠামো দিয়ে শুরু করুন।'
                  : uiLang === 'ar'
                  ? 'ابدأ بإطار جاهز للمدارس أو المعاهد أو مراكز التدريب.'
                  : 'Start with ready NCTB, madrasa, or coaching exam layouts.'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onQuickStart) onQuickStart('blank', query.trim());
                else onOpenEditor();
              }}
              className="qpm-glow-card group flex flex-col rounded-sm p-5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
            >
              <div className="flex items-center justify-between">
                <FileText className="h-4.5 w-4.5 text-[#0F5E4D]" />
                <ArrowRight className="h-3.5 w-3.5 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F5E4D]" />
              </div>
              <span className="mt-3 text-base font-semibold text-[#17202A]">
                {uiLang === 'bn'
                  ? 'খালি কাগজে শুরু'
                  : uiLang === 'ar'
                  ? 'البدء من الصفر'
                  : 'Start from Scratch'}
              </span>
              <span className="mt-1 text-xs leading-relaxed text-[#5B6575]">
                {uiLang === 'bn'
                  ? 'সরাসরি Add+ এবং ড্র্যাগ করে নিজের মতো প্রশ্নপত্র সাজান।'
                  : uiLang === 'ar'
                  ? 'افتح ورقة فارغة مع زر Add+ والسحب لإعادة الترتيب.'
                  : 'Jump onto a blank sheet with Add+ and drag-to-reorder.'}
              </span>
            </button>
          </div>

          {/* Continue Previous Work strip */}
          {recentPapers.length > 0 && onResumePaper && (
            <div className="mt-8 w-full max-w-[960px] text-start">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
                <Clock className="h-3.5 w-3.5 text-[#0F5E4D]" />
                <span>
                  {uiLang === 'bn'
                    ? 'আগের কাজ চালিয়ে যান'
                    : uiLang === 'ar'
                    ? 'متابعة أعمالك السابقة'
                    : 'Continue your previous work'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {recentPapers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onResumePaper(p.id)}
                    className="qpm-glow-card flex flex-col items-start rounded-sm px-3.5 py-2.5 text-start"
                  >
                    <span className="w-full truncate text-xs font-semibold text-[#17202A]">
                      {p.title || p.subject || 'Untitled paper'}
                    </span>
                    <span className="mt-0.5 text-[11px] text-[#64748B]">
                      {p.className} · {p.fullMarks} marks
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quiet Capability Rail matching screenshot bottom rail */}
          <div className="mt-14 w-full max-w-[960px]">
            <div className="flex items-center gap-4">
              <div className="qpm-divider h-px flex-1" />
              <span className="text-[11.5px] font-medium text-[#64748B]">
                {copy.railLabel}
              </span>
              <div className="qpm-divider h-px flex-1" />
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-7 gap-y-3 text-xs font-medium text-[#475569]">
              {nativeItems.map((item) => {
                const Icon = item.icon;
                return (
                  <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Icon className="h-3.5 w-3.5 text-[#0F5E4D]" />
                    {item.label}
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive Print-True Paper Preview Section */}
        <section className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="qpm-reveal qpm-glow-card rounded-sm p-6 sm:p-10">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E6EC] pb-5">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#17202A] sm:text-3xl">
                  {copy.showcaseTitle}
                </h2>
                <p className="mt-1.5 text-sm text-[#5B6575]">{copy.showcaseSub}</p>
              </div>
              <div className="flex items-center gap-1 rounded-xs border border-[#DCE1E8] bg-[#F8FAFC] p-1">
                {(
                  [
                    { id: 'bn', label: 'বাংলা' },
                    { id: 'en', label: 'English' },
                    { id: 'ar', label: 'العربية' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewScript(tab.id)}
                    className={`min-h-[34px] whitespace-nowrap rounded-xs px-3 py-1 text-xs font-medium transition-colors ${
                      previewScript === tab.id
                        ? 'bg-[#0F5E4D] text-white'
                        : 'text-[#475569] hover:text-[#17202A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <div className="border-t border-[#E2E6EC] pt-4">
                  <p className="text-xs font-medium text-[#0F5E4D]">
                    {uiLang === 'bn'
                      ? '০১. আলাদা উত্তরপত্র মানদণ্ড'
                      : uiLang === 'ar'
                      ? '٠١. معيار ورقة الإجابة المنفصلة'
                      : '01. Separate Answer Script Standard'}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                    {uiLang === 'bn'
                      ? 'উচ্চতর শ্রেণির প্রশ্নপত্রে শুধু প্রশ্ন থাকে। ফাঁকা লেখার লাইন ও নাম-রোল বক্স শুধু কিন্ডারগার্টেন ওয়ার্কশিটে চালু হয়।'
                      : uiLang === 'ar'
                      ? 'تبقى أوراق الصفوف العليا للأسئلة فقط، بينما تظهر أسطر الكتابة وخانات الاسم لرياض الأطفال فقط.'
                      : 'Higher-class exam papers stay crisp question-only sheets. Blank writing lines and Name/Roll boxes turn on only for Kindergarten worksheets.'}
                  </p>
                </div>
                <div className="border-t border-[#E2E6EC] pt-4">
                  <p className="text-xs font-medium text-[#0F5E4D]">
                    {uiLang === 'bn'
                      ? '০২. সরাসরি কাগজে এডিট ও ড্র্যাগ'
                      : uiLang === 'ar'
                      ? '٠٢. تحرير وسحب مباشر على الورقة'
                      : '02. Direct Canvas Editing & Drag'}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                    {uiLang === 'bn'
                      ? 'যেকোনো লাইনে ক্লিক করে ঘরে যান, ডাবল ক্লিকে সরাসরি কাগজেই এডিট করুন, অথবা মাউস/টাচ দিয়ে টেনে সাজান।'
                      : uiLang === 'ar'
                      ? 'انقر على أي سطر للتركيز على حقله، أو انقر مرتين للتعديل مباشرة، أو اسحب الأسئلة لترتيبها.'
                      : 'Click any line to focus its editor field, double-click to edit right on the paper, or drag questions and sections directly into place.'}
                  </p>
                </div>
                <div className="border-t border-[#E2E6EC] pt-4">
                  <p className="text-xs font-medium text-[#0F5E4D]">
                    {uiLang === 'bn'
                      ? '০৩. সহজ সেটআপ উইজার্ড'
                      : uiLang === 'ar'
                      ? '٠٣. معالج إعداد مبسّط'
                      : '03. Built-in Setup Wizard'}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                    {uiLang === 'bn'
                      ? 'নতুন প্রশ্নপত্রের ভাষা, শ্রেণি, ধরন ও নম্বর বণ্টন ধাপে ধাপে ঠিক করে নিন — প্রতিটি ধাপে বাদ দেওয়ার সুবিধা আছে।'
                      : uiLang === 'ar'
                      ? 'يرشدك خطوة بخطوة لاختيار اللغة ونوع الورقة والصف وتوزيع الدرجات مع إمكانية التخطي.'
                      : 'New papers guide non-technical teachers through language, paper type, class, exam title, and marks distribution — with Skip on every step.'}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div
                  dir={previewScript === 'ar' ? 'rtl' : 'ltr'}
                  className={`keep-paper-white rounded-xs border border-[#CBD5E1] bg-white p-6 shadow-md sm:p-8 ${
                    previewScript === 'bn'
                      ? 'paper-font-bn'
                      : previewScript === 'ar'
                      ? 'paper-font-ar'
                      : 'paper-font-en'
                  }`}
                >
                  {previewScript === 'bn' && (
                    <>
                      <div className="border-b-2 border-double border-[#1E293B] pb-3 text-center">
                        <div className="text-lg font-bold text-[#0F172A]">আদর্শ মাধ্যমিক বিদ্যালয়</div>
                        <div className="text-xs text-[#334155]">অর্ধবার্ষিক পরীক্ষা — ২০২৬</div>
                        <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-[#94A3B8] pt-2 text-[12px] font-medium">
                          <span>শ্রেণি: ৮ম</span>
                          <span>বিষয়: গণিত</span>
                          <span>সময়: ২ ঘণ্টা ৩০ মিনিট</span>
                          <span>পূর্ণমান: ৩০</span>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-5 text-[12px] leading-relaxed text-[#1E293B] sm:grid-cols-2">
                        <div>
                          <p className="font-bold">ক-বিভাগ: বহুনির্বাচনি (MCQ)</p>
                          <p className="mt-1.5">১। √144 + 3² এর মান কত?</p>
                          <p className="text-[#475569]">(ক) ১৫ &nbsp; (খ) ২১ &nbsp; (গ) ২৪ &nbsp; (ঘ) ২৭</p>
                          <p className="mt-2.5">২। ত্রিভুজের তিন কোণের সমষ্টি কত?</p>
                          <p className="text-[#475569]">(ক) 90° &nbsp; (খ) 180° &nbsp; (গ) 270° &nbsp; (ঘ) 360°</p>
                        </div>
                        <div className="border-t border-[#CBD5E1] pt-3 sm:border-s sm:border-t-0 sm:ps-4 sm:pt-0">
                          <p className="font-bold">খ-বিভাগ: সৃজনশীল (CQ)</p>
                          <p className="mt-1.5">একটি শ্রেণিতে ৬০ জন শিক্ষার্থী আছে। ৩/৫ অংশ ছাত্র হলে—</p>
                          <p className="mt-1.5 text-[#475569]">(ক) ছাত্র সংখ্যা নির্ণয় করো। [২]</p>
                          <p className="text-[#475569]">(খ) ছাত্রী সংখ্যা ও অনুপাত নির্ণয় করো। [৪]</p>
                          <p className="text-[#475569]">(গ) নতুন ১২ জন ভর্তি হলে শতকরা হার কত? [৪]</p>
                        </div>
                      </div>
                    </>
                  )}
                  {previewScript === 'en' && (
                    <>
                      <div className="border-b-2 border-double border-[#1E293B] pb-3 text-center">
                        <div className="text-lg font-bold text-[#0F172A]">Model High School & College</div>
                        <div className="text-xs text-[#334155]">Half-Yearly Examination — 2026</div>
                        <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-[#94A3B8] pt-2 text-[12px] font-medium">
                          <span>Class: 8</span>
                          <span>Subject: Science</span>
                          <span>Time: 2 hrs 30 min</span>
                          <span>Full Marks: 50</span>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-5 text-[12px] leading-relaxed text-[#1E293B] sm:grid-cols-2">
                        <div>
                          <p className="font-bold">Section A: Multiple Choice</p>
                          <p className="mt-1.5">1. Which SI unit measures force?</p>
                          <p className="text-[#475569]">(a) Joule &nbsp; (b) Newton &nbsp; (c) Watt &nbsp; (d) Pascal</p>
                          <p className="mt-2.5">2. Formula for kinetic energy is—</p>
                          <p className="text-[#475569]">(a) mgh &nbsp; (b) ½mv² &nbsp; (c) mv &nbsp; (d) F·d</p>
                        </div>
                        <div className="border-t border-[#CBD5E1] pt-3 sm:border-s sm:border-t-0 sm:ps-4 sm:pt-0">
                          <p className="font-bold">Section B: Creative Questions</p>
                          <p className="mt-1.5">A bicycle of mass 12 kg accelerates uniformly from rest to 6 m/s in 3 seconds.</p>
                          <p className="mt-1.5 text-[#475569]">(a) Define acceleration. [1]</p>
                          <p className="text-[#475569]">(b) Why does friction slow moving objects? [2]</p>
                          <p className="text-[#475569]">(c) Calculate the net force applied. [3]</p>
                        </div>
                      </div>
                    </>
                  )}
                  {previewScript === 'ar' && (
                    <>
                      <div className="border-b-2 border-double border-[#1E293B] pb-3 text-center">
                        <div className="text-lg font-bold text-[#0F172A]">المدرسة الإسلامية النموذجية</div>
                        <div className="text-xs text-[#334155]">الامتحان النصفي — 2026</div>
                        <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-[#94A3B8] pt-2 text-[12px] font-medium">
                          <span>الصف: الرابع</span>
                          <span>المادة: اللغة العربية</span>
                          <span>الوقت: ساعتان</span>
                          <span>الدرجة: 50</span>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-5 text-[12.5px] leading-relaxed text-[#1E293B] sm:grid-cols-2">
                        <div>
                          <p className="font-bold">أولاً: اختر الإجابة الصحيحة</p>
                          <p className="mt-1.5">1. جمع كلمة «كِتَاب» هو:</p>
                          <p className="text-[#475569]">(أ) كَاتِب &nbsp; (ب) كُتُب &nbsp; (ج) مَكْتَب &nbsp; (د) كِتَابَة</p>
                          <p className="mt-2.5">2. مضاد كلمة «سَرِيع»:</p>
                          <p className="text-[#475569]">(أ) بَطِيء &nbsp; (ب) كَبِير &nbsp; (ج) قَرِيب</p>
                        </div>
                        <div className="border-t border-[#CBD5E1] pt-3 sm:border-s sm:border-t-0 sm:ps-4 sm:pt-0">
                          <p className="font-bold">ثانياً: أكمل الفراغ بما يناسب</p>
                          <p className="mt-1.5">1. الْعِلْمُ ___ فِي الظَّلَامِ. [2]</p>
                          <p className="mt-2">2. يُشْرِقُ الشَّمْسُ مِنَ ___. [2]</p>
                          <p className="mt-2 text-[#475569]">ملاحظة: أجب عن جميع الأسئلة في دفتر منفصل.</p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities — Interactive Glow Grid Blocks */}
        <section className="mx-auto max-w-[1160px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="qpm-reveal mb-8 max-w-2xl">
            <h2 className="font-display text-2xl font-semibold text-[#17202A] sm:text-3xl">
              {copy.capsHeading}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {capabilities.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.num}
                  className="qpm-reveal qpm-glow-card flex flex-col rounded-sm p-6"
                  style={{ transitionDelay: `${idx * 65}ms` }}
                >
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-[#0F5E4D]" />
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">{cap.num}</span>
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-[#17202A]">{cap.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#475569]">{cap.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* One-tap Pattern Starters — Glowing interactive blocks */}
        <section id="ready-patterns" className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="qpm-reveal flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#17202A] sm:text-3xl">
                {copy.patternsHeading}
              </h2>
              <p className="mt-1.5 text-sm text-[#5B6575]">{copy.patternsSub}</p>
            </div>
            <button
              type="button"
              onClick={onOpenEditor}
              className="text-sm font-medium text-[#0F5E4D] hover:underline"
            >
              {copy.seeAll}
            </button>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredPatterns.map((pat, idx) => (
              <button
                key={pat.id}
                type="button"
                onClick={() => onStartFromPattern(pat)}
                style={{ transitionDelay: `${idx * 45}ms` }}
                className="qpm-reveal qpm-glow-card group flex flex-col items-start rounded-sm p-5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D]"
              >
                <span className="text-xs text-[#64748B]">
                  {pat.classRange} · {pat.subject}
                </span>
                <span className="mt-2 font-display text-lg font-semibold text-[#17202A]">
                  {uiLang === 'bn' ? pat.name : pat.nameEn}
                </span>
                <div className="mt-4 flex w-full items-center justify-between border-t border-[#E2E6EC] pt-3">
                  <span className="font-mono text-xs font-medium text-[#0F5E4D] tabular-nums">
                    {uiLang === 'bn'
                      ? `${pat.totalMarks} নম্বর · ${pat.sections.length} বিভাগ`
                      : uiLang === 'ar'
                      ? `${pat.totalMarks} درجة · ${pat.sections.length} أقسام`
                      : `${pat.totalMarks} marks · ${pat.sections.length} sections`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#64748B] transition-transform group-hover:translate-x-1 group-hover:text-[#0F5E4D]" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Bottom Conversion Band */}
        <section className="mx-auto max-w-[1160px] px-4 pb-20 pt-8 sm:px-6 lg:px-8">
          <div className="qpm-reveal qpm-command-box rounded-sm px-6 py-12 text-center sm:px-10">
            <div className="qpm-command-sweep" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold text-[#17202A] sm:text-3xl">
              {copy.bottomTitle}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#475569]">
              {copy.bottomSub}
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenEditor}
                className="qpm-chamfer-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap px-7 py-2.5 text-sm font-semibold"
              >
                {s.openEditor}
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenFeedback}
                className="qpm-outline-btn inline-flex min-h-[44px] items-center whitespace-nowrap px-6 py-2.5 text-sm font-medium text-[#17202A]"
              >
                {s.feedbackBtn}
              </button>
            </div>
          </div>
        </section>

        {/* Quiet Footer */}
        <footer className="border-t border-[#E2E6EC]">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 py-7 text-xs text-[#5B6575] sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#0F5E4D]" />
              <span>
                {s.brand} ·{' '}
                {uiLang === 'bn'
                  ? 'নিরাপদ লোকাল এডিটর'
                  : uiLang === 'ar'
                  ? 'محرر محلي خاص'
                  : 'Private local-first editor'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-[#17202A]">
                {s.navPrivacy}
              </button>
              <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-[#17202A]">
                {s.navTerms}
              </button>
              <button type="button" onClick={onOpenFeedback} className="hover:text-[#17202A]">
                {s.feedbackBtn}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
