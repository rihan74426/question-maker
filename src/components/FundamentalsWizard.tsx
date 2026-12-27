import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, FastForward, Sparkles, X } from 'lucide-react';
import {
  ExamStyle,
  PaperLang,
  PaperPurpose,
  QuestionPaper,
  UILang,
} from '../types';
import { ContractQuestionType } from '../ai/contract';
import { applyLanguageDefaults, isKindergartenClass } from '../data/patterns';

export interface FundamentalsResult {
  paper: QuestionPaper;
  selectedTypes: ContractQuestionType[];
  counts: Record<ContractQuestionType, number>;
  marksPerQ: Record<ContractQuestionType, number>;
  goToAI: boolean;
}

interface FundamentalsWizardProps {
  open: boolean;
  uiLang: UILang;
  paper: QuestionPaper;
  initialTypes?: ContractQuestionType[];
  initialCounts?: Record<ContractQuestionType, number>;
  initialMarksPerQ?: Record<ContractQuestionType, number>;
  understoodSummary?: string | null;
  onSkipAll: () => void;
  onComplete: (result: FundamentalsResult) => void;
}

const CLASS_CHIPS: Record<PaperLang, string[]> = {
  bn: ['প্লে', 'নার্সারি', '১ম শ্রেণি', '২য় শ্রেণি', '৩য় শ্রেণি', '৪র্থ শ্রেণি', '৫ম শ্রেণি', '৬ষ্ঠ শ্রেণি', '৭ম শ্রেণি', '৮ম শ্রেণি', '৯ম–১০ম / SSC'],
  en: ['Play', 'Nursery', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'SSC / Class 9–10'],
  ar: ['التمهيدي', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن'],
};

const SUBJECT_CHIPS: Record<PaperLang, string[]> = {
  bn: ['বাংলা', 'গণিত', 'ইংরেজি', 'বিজ্ঞান', 'বাংলাদেশ ও বিশ্বপরিচয়', 'আরবি', 'কুরআন ও তাজবীদ', 'ইসলাম ও ফিকহ'],
  en: ['Mathematics', 'English', 'Science', 'Bangla', 'BGS', 'Arabic', 'Islamic Studies'],
  ar: ['اللغة العربية', 'القرآن الكريم', 'الفقه والعقيدة', 'الرياضيات', 'العلوم', 'الإنجليزية'],
};

const EXAM_CHIPS: Record<PaperLang, string[]> = {
  bn: ['১ম সাময়িক পরীক্ষা’২৬', '২য় সাময়িক পরীক্ষা’২৬', 'বার্ষিক পরীক্ষা’২৬', 'অর্ধ-বার্ষিক পরীক্ষা’২৬', 'মডেল টেস্ট’২৬', 'সাপ্তাহিক / ক্লাস টেস্ট'],
  en: ['1st Term Exam 2026', '2nd Term Exam 2026', 'Half-Yearly Exam 2026', 'Annual Exam 2026', 'Model Test 2026', 'Class Test'],
  ar: ['الامتحان الأول 2026', 'الامتحان الثاني 2026', 'الامتحان النهائي 2026', 'اختبار تجريبي'],
};

const COPY = {
  bn: {
    stepOf: (cur: number, total: number) => `ধাপ ${cur} / ${total}`,
    skipAll: 'এড়িয়ে যান',
    skipStep: 'এই ধাপ বাদ দিন',
    back: 'পিছনে',
    next: 'পরবর্তী',
    finish: 'প্রশ্ন তৈরি শুরু করুন',
    headerTitle: 'প্রশ্নপত্রের মূল তথ্য আগে ঠিক করুন',
    s1Title: 'প্রশ্নপত্রটি কোন ভাষায় হবে?',
    s1Desc: 'এটি প্রশ্নপত্রের ডিফল্ট লেখা, নম্বর এবং বিন্যাস ঠিক করে দেবে।',
    s2Title: 'এটি কি শুধু প্রশ্নপত্র নাকি উত্তরপত্রও?',
    s2Desc: 'উচ্চতর শ্রেণির শিক্ষার্থীরা আলাদা খাতায়/OMR-এ লেখে। শুধু কিন্ডারগার্টেনের জন্য লেখার লাইন ও নাম-রোল বক্স থাকে।',
    paperOnly: 'শুধু প্রশ্নপত্র',
    paperOnlyDesc: 'আলাদা উত্তরপত্র / OMR শীট (৩য় শ্রেণি ও তার উপরে)',
    writeSheet: 'প্রশ্নপত্রেই উত্তর লিখবে',
    writeSheetDesc: 'প্লে / নার্সারি / কেজি — লেখার লাইন ও নাম-রোল বক্সসহ',
    s3Title: 'কোন শ্রেণি ও কোন বিষয়?',
    s3Desc: 'নিচের বাটন থেকে বাছাই করুন অথবা নিজে লিখুন।',
    clsLabel: 'শ্রেণি',
    subLabel: 'বিষয়',
    s4Title: 'কোন পরীক্ষা ও প্রতিষ্ঠানের নাম?',
    s4Desc: 'প্রশ্নপত্রের উপরের শিরোনাম ও ধরন এখানে ঠিক করুন।',
    examLabel: 'পরীক্ষার নাম',
    schoolLabel: 'প্রতিষ্ঠানের নাম',
    styleLabel: 'প্রশ্নের ধরন (স্ট্যান্ডার্ড)',
    s5Title: 'নম্বর বণ্টন ও সময়',
    s5Desc: 'পূর্ণমান, সময় এবং কোন ধরনের কয়টি প্রশ্ন থাকবে তা ঠিক করে নিন।',
    fullMarks: 'পূর্ণমান',
    duration: 'সময়',
    plannedSum: 'পরিকল্পিত মোট',
    count: 'সংখ্যা',
    each: 'প্রতিটি',
    typeMcq: 'বহুনির্বাচনি (MCQ)',
    typeShort: 'সংক্ষিপ্ত প্রশ্ন',
    typeFill: 'শূন্যস্থান পূরণ',
    typeCq: 'সৃজনশীল (CQ)',
    sInstitution: 'নিজ প্রতিষ্ঠান',
    sNctb: 'NCTB বোর্ড',
    sMadrasa: 'মাদ্রাসা',
    sCoachingMcq: 'কোচিং MCQ',
    sCoachingCq: 'কোচিং CQ',
    sKg: 'কিন্ডারগার্টেন',
  },
  en: {
    stepOf: (cur: number, total: number) => `Step ${cur} of ${total}`,
    skipAll: 'Skip setup',
    skipStep: 'Skip',
    back: 'Back',
    next: 'Next',
    finish: 'Start Adding Questions',
    headerTitle: 'Set up your question fundamentals first',
    s1Title: 'Which language is the question paper in?',
    s1Desc: 'This sets the default labels, numbering, and layout automatically.',
    s2Title: 'Is this a Question Paper or a Write-on Answer Sheet?',
    s2Desc: 'Higher classes write on a separate script or OMR sheet. Blank answer lines and Name/Roll boxes are only for Kindergarten.',
    paperOnly: 'Question Paper Only',
    paperOnlyDesc: 'Separate answer script / OMR (Class 3 and above)',
    writeSheet: 'Write-on Worksheet',
    writeSheetDesc: 'Play / Nursery / KG — includes Name/Roll box & writing lines',
    s3Title: 'Which Class and Subject?',
    s3Desc: 'Pick a quick option or type your own.',
    clsLabel: 'Class',
    subLabel: 'Subject',
    s4Title: 'Which Exam and Institution?',
    s4Desc: 'These appear at the top of your printable question paper.',
    examLabel: 'Exam Name',
    schoolLabel: 'School / Madrasa Name',
    styleLabel: 'Question Style',
    s5Title: 'Number / Marks Distribution & Time',
    s5Desc: 'Set Full Marks, Time, and how many questions of each type you plan to include.',
    fullMarks: 'Full Marks',
    duration: 'Time / Duration',
    plannedSum: 'Planned total',
    count: 'Count',
    each: 'Marks each',
    typeMcq: 'MCQ',
    typeShort: 'Short Answer',
    typeFill: 'Fill in Blank',
    typeCq: 'Creative (CQ)',
    sInstitution: 'My Institution',
    sNctb: 'NCTB Board',
    sMadrasa: 'Madrasa',
    sCoachingMcq: 'Coaching MCQ',
    sCoachingCq: 'Coaching CQ',
    sKg: 'Kindergarten',
  },
  ar: {
    stepOf: (cur: number, total: number) => `الخطوة ${cur} من ${total}`,
    skipAll: 'تخطي الإعداد',
    skipStep: 'تخطي',
    back: 'رجوع',
    next: 'التالي',
    finish: 'ابدأ إضافة الأسئلة',
    headerTitle: 'اضبط أساسيات الورقة أولاً',
    s1Title: 'ما هي لغة ورقة الاختبار؟',
    s1Desc: 'سيتم تحديث العناوين والترقيم والتنسيق تلقائيًا.',
    s2Title: 'هل هذه ورقة أسئلة فقط أم للكتابة عليها؟',
    s2Desc: 'الصفوف العليا تجيب في دفتر منفصل. أسطر الكتابة وخانة الاسم مخصصة لرياض الأطفال فقط.',
    paperOnly: 'ورقة أسئلة فقط',
    paperOnlyDesc: 'إجابة في دفتر منفصل / OMR',
    writeSheet: 'ورقة عمل للكتابة عليها',
    writeSheetDesc: 'رياض الأطفال — مع خانة الاسم وأسطر الكتابة',
    s3Title: 'ما هو الصف والمادة؟',
    s3Desc: 'اختر من القائمة أو اكتب مباشرة.',
    clsLabel: 'الصف',
    subLabel: 'المادة',
    s4Title: 'ما هو الاختبار واسم المدرسة؟',
    s4Desc: 'تظهر هذه البيانات في أعلى ورقة الاختبار.',
    examLabel: 'عنوان الاختبار',
    schoolLabel: 'اسم المدرسة / المعهد',
    styleLabel: 'نمط الأسئلة',
    s5Title: 'توزيع الدرجات والوقت',
    s5Desc: 'حدد الدرجة الكاملة والوقت وعدد الأسئلة لكل نوع.',
    fullMarks: 'الدرجة الكاملة',
    duration: 'الوقت',
    plannedSum: 'المجموع المخطط',
    count: 'العدد',
    each: 'الدرجة',
    typeMcq: 'اختيار من متعدد',
    typeShort: 'سؤال قصير',
    typeFill: 'أكمل الفراغ',
    typeCq: 'سؤال مركب (CQ)',
    sInstitution: 'مدرستي',
    sNctb: 'المنهج الوطني',
    sMadrasa: 'مدرسة دينية',
    sCoachingMcq: 'اختبار MCQ',
    sCoachingCq: 'اختبار CQ',
    sKg: 'رياض الأطفال',
  },
} as const;

export default function FundamentalsWizard({
  open,
  uiLang,
  paper,
  initialTypes,
  initialCounts,
  initialMarksPerQ,
  understoodSummary,
  onSkipAll,
  onComplete,
}: FundamentalsWizardProps) {
  const t = COPY[uiLang];
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<QuestionPaper>(paper);
  const [selectedTypes, setSelectedTypes] = useState<ContractQuestionType[]>(
    initialTypes && initialTypes.length > 0 ? initialTypes : ['mcq', 'short']
  );
  const [counts, setCounts] = useState<Record<ContractQuestionType, number>>(
    initialCounts ?? { mcq: 10, short: 5, fill: 5, cq: 2 }
  );
  const [marksPerQ, setMarksPerQ] = useState<Record<ContractQuestionType, number>>(
    initialMarksPerQ ?? { mcq: 1, short: 2, fill: 1, cq: 10 }
  );

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDraft(paper);
    setSelectedTypes(initialTypes && initialTypes.length > 0 ? initialTypes : ['mcq', 'short']);
    setCounts(initialCounts ?? { mcq: 10, short: 5, fill: 5, cq: 2 });
    setMarksPerQ(initialMarksPerQ ?? { mcq: 1, short: 2, fill: 1, cq: 10 });
  }, [open, paper.id]);

  if (!open) return null;

  const totalSteps = 5;
  const pLang = draft.settings.paperLang;
  const pPurpose: PaperPurpose = draft.settings.paperPurpose ?? 'question-paper';
  const eStyle: ExamStyle =
    draft.settings.examStyle ?? (pPurpose === 'write-on-sheet' ? 'kindergarten' : 'institution');

  const plannedTotal = selectedTypes.reduce((s, tp) => s + counts[tp] * marksPerQ[tp], 0);

  const handleLang = (nextLang: PaperLang) => {
    setDraft((prev) => applyLanguageDefaults(prev, nextLang));
  };

  const handlePurpose = (purpose: PaperPurpose) => {
    const isSheet = purpose === 'write-on-sheet';
    setDraft((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        paperPurpose: purpose,
        examStyle: isSheet
          ? 'kindergarten'
          : prev.settings.examStyle === 'kindergarten'
          ? 'institution'
          : prev.settings.examStyle ?? 'institution',
        showStudentBox: isSheet,
        showRollBox: isSheet,
        showMarksBox: isSheet,
        showDateBox: isSheet,
      },
    }));
  };

  const handleClassPick = (cls: string) => {
    const isKg = isKindergartenClass(cls);
    setDraft((prev) => ({
      ...prev,
      className: cls,
      settings: {
        ...prev.settings,
        paperPurpose: isKg ? 'write-on-sheet' : 'question-paper',
        examStyle: isKg
          ? 'kindergarten'
          : prev.settings.examStyle === 'kindergarten'
          ? 'institution'
          : prev.settings.examStyle ?? 'institution',
        showStudentBox: isKg,
        showRollBox: isKg,
        showMarksBox: isKg,
        showDateBox: isKg,
      },
    }));
  };

  const toggleType = (tp: ContractQuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(tp)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== tp);
      }
      return [...prev, tp];
    });
  };

  const handleFinish = () => {
    const nextDraft: QuestionPaper = {
      ...draft,
      fullMarks: draft.fullMarks > 0 ? draft.fullMarks : plannedTotal,
      updatedAt: new Date().toISOString(),
    };
    onComplete({
      paper: nextDraft,
      selectedTypes,
      counts,
      marksPerQ,
      goToAI: true,
    });
  };

  const typeLabel = (tp: ContractQuestionType) =>
    tp === 'mcq' ? t.typeMcq : tp === 'short' ? t.typeShort : tp === 'fill' ? t.typeFill : t.typeCq;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/55 p-2.5 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.headerTitle}
    >
      <div className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#DCE1E8] bg-white shadow-2xl">
        {/* Top Header + Progress */}
        <div className="border-b border-[#EEF1F5] px-5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F5E4D]">
                {t.stepOf(step + 1, totalSteps)}
              </p>
              <h2 className="font-display text-base font-semibold text-[#17202A]">
                {t.headerTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={onSkipAll}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-medium text-[#5B6575] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
            >
              {t.skipAll}
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {Array.from({ length: totalSteps }).map((_, idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors ${
                  idx <= step ? 'bg-[#0F5E4D]' : 'bg-[#EEF1F5]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {understoodSummary && step === 0 && (
            <div className="rounded-lg border border-[#0F5E4D]/25 bg-[#F0FDF9] px-3.5 py-2.5 text-xs leading-relaxed text-[#0F5E4D]">
              <span className="font-semibold">
                {uiLang === 'bn'
                  ? 'যা বুঝে প্রি-ফিল করেছি: '
                  : uiLang === 'ar'
                  ? 'تم تعبئته تلقائيًا: '
                  : 'Here’s what I understood: '}
              </span>
              <span className="text-[#17202A]">{understoodSummary}</span>
            </div>
          )}
          {step === 0 && (
            <>
              <div>
                <h3 className="text-lg font-semibold text-[#17202A]">{t.s1Title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{t.s1Desc}</p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-2">
                {(
                  [
                    { id: 'bn', label: 'বাংলা', sub: 'Bangla' },
                    { id: 'en', label: 'English', sub: 'English' },
                    { id: 'ar', label: 'العربية', sub: 'Arabic RTL' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleLang(item.id)}
                    className={`rounded-xl border px-3 py-4 text-center transition-colors ${
                      pLang === item.id
                        ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D] ring-1 ring-[#0F5E4D]/25'
                        : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#17202A] hover:border-[#0F5E4D]'
                    }`}
                  >
                    <div className="text-base font-bold">{item.label}</div>
                    <div className="mt-0.5 text-[11px] opacity-75">{item.sub}</div>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <h3 className="text-lg font-semibold text-[#17202A]">{t.s2Title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{t.s2Desc}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handlePurpose('question-paper')}
                  className={`rounded-xl border p-4 text-start transition-colors ${
                    pPurpose === 'question-paper'
                      ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D] ring-1 ring-[#0F5E4D]/25'
                      : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#17202A] hover:border-[#0F5E4D]'
                  }`}
                >
                  <div className="text-sm font-bold">{t.paperOnly}</div>
                  <p className="mt-1 text-xs leading-relaxed opacity-85">{t.paperOnlyDesc}</p>
                </button>
                <button
                  type="button"
                  onClick={() => handlePurpose('write-on-sheet')}
                  className={`rounded-xl border p-4 text-start transition-colors ${
                    pPurpose === 'write-on-sheet'
                      ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D] ring-1 ring-[#0F5E4D]/25'
                      : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#17202A] hover:border-[#0F5E4D]'
                  }`}
                >
                  <div className="text-sm font-bold">{t.writeSheet}</div>
                  <p className="mt-1 text-xs leading-relaxed opacity-85">{t.writeSheetDesc}</p>
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <h3 className="text-lg font-semibold text-[#17202A]">{t.s3Title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{t.s3Desc}</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">{t.clsLabel}</label>
                <div className="flex flex-wrap gap-1.5">
                  {CLASS_CHIPS[pLang].map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleClassPick(cls)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        draft.className === cls
                          ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={draft.className}
                  onChange={(e) => setDraft((prev) => ({ ...prev, className: e.target.value }))}
                  placeholder={t.clsLabel}
                  className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">{t.subLabel}</label>
                <div className="flex flex-wrap gap-1.5">
                  {SUBJECT_CHIPS[pLang].map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, subject: sub }))}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        draft.subject === sub
                          ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={draft.subject}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
                  placeholder={t.subLabel}
                  className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <h3 className="text-lg font-semibold text-[#17202A]">{t.s4Title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{t.s4Desc}</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">{t.examLabel}</label>
                <div className="flex flex-wrap gap-1.5">
                  {EXAM_CHIPS[pLang].map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, examTitle: ex }))}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        draft.examTitle === ex
                          ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      {ex}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={draft.examTitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, examTitle: e.target.value }))}
                  placeholder={t.examLabel}
                  className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#475569]">{t.schoolLabel}</label>
                <input
                  type="text"
                  value={draft.schoolName}
                  onChange={(e) => setDraft((prev) => ({ ...prev, schoolName: e.target.value }))}
                  placeholder={t.schoolLabel}
                  className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#475569]">{t.styleLabel}</label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'institution', label: t.sInstitution },
                      { id: 'nctb-board', label: t.sNctb },
                      { id: 'madrasa', label: t.sMadrasa },
                      { id: 'coaching-mcq', label: t.sCoachingMcq },
                      { id: 'coaching-cq', label: t.sCoachingCq },
                      { id: 'kindergarten', label: t.sKg },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, examStyle: st.id },
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        eStyle === st.id
                          ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div>
                <h3 className="text-lg font-semibold text-[#17202A]">{t.s5Title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{t.s5Desc}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-[#475569]">{t.fullMarks}</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={draft.fullMarks}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        fullMarks: Math.max(1, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-[#475569]">{t.duration}</span>
                  <input
                    type="text"
                    value={draft.duration}
                    onChange={(e) => setDraft((prev) => ({ ...prev, duration: e.target.value }))}
                    placeholder="e.g. 2 hours 30 min"
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-2">
                {(['mcq', 'short', 'fill', 'cq'] as ContractQuestionType[]).map((tp) => {
                  const active = selectedTypes.includes(tp);
                  return (
                    <div
                      key={tp}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${
                        active
                          ? 'border-[#0F5E4D] bg-[#F0FDF9]/70'
                          : 'border-[#DCE1E8] bg-[#FAFBFD]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleType(tp)}
                        className="flex items-center gap-2 text-xs font-semibold text-[#17202A]"
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            active
                              ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                              : 'border-[#CBD5E1] bg-white'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                        {typeLabel(tp)}
                      </button>

                      {active && (
                        <div className="flex items-center gap-2 text-[11px] text-[#475569]">
                          <label className="flex items-center gap-1">
                            {t.count}
                            <input
                              type="number"
                              min={1}
                              max={25}
                              value={counts[tp]}
                              onChange={(e) =>
                                setCounts((prev) => ({
                                  ...prev,
                                  [tp]: Math.max(1, Math.min(25, Number(e.target.value) || 1)),
                                }))
                              }
                              className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono tabular-nums"
                            />
                          </label>
                          <span>×</span>
                          <label className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={marksPerQ[tp]}
                              onChange={(e) =>
                                setMarksPerQ((prev) => ({
                                  ...prev,
                                  [tp]: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                                }))
                              }
                              className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono tabular-nums"
                            />
                          </label>
                          <span className="min-w-[2.2rem] text-end font-mono font-semibold text-[#0F5E4D] tabular-nums">
                            = {counts[tp] * marksPerQ[tp]}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex items-center justify-between pt-1 text-xs text-[#475569]">
                  <span>{t.plannedSum}</span>
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, fullMarks: plannedTotal }))}
                    className="font-mono font-bold text-[#0F5E4D] underline-offset-2 hover:underline tabular-nums"
                  >
                    {plannedTotal}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF1F5] bg-[#FAFBFD] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-3 text-xs font-medium text-[#334155] hover:border-[#0F5E4D]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.back}
              </button>
            )}
            {step < totalSteps - 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-xs font-medium text-[#64748B] hover:bg-[#F1F4F9] hover:text-[#17202A]"
              >
                <FastForward className="h-3.5 w-3.5" />
                {t.skipStep}
              </button>
            )}
          </div>

          {step < totalSteps - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 text-xs font-semibold text-white hover:bg-[#0B473A]"
            >
              {t.next}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 text-xs font-semibold text-white hover:bg-[#0B473A]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.finish}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
