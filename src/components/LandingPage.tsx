import { ArrowRight, BookOpen, FileSpreadsheet, FileText, Languages, Printer } from 'lucide-react';
import { PaperPattern, UILang } from '../types';
import { STRINGS } from '../i18n/strings';

interface LandingPageProps {
  uiLang: UILang;
  patterns: PaperPattern[];
  onOpenEditor: () => void;
  onStartFromPattern: (pattern: PaperPattern) => void;
  onOpenLegal: (page: 'privacy' | 'terms') => void;
  onOpenFeedback: () => void;
}

export default function LandingPage({
  uiLang,
  patterns,
  onOpenEditor,
  onStartFromPattern,
  onOpenLegal,
  onOpenFeedback,
}: LandingPageProps) {
  const s = STRINGS[uiLang];
  const featuredPatterns = patterns.slice(0, 6);

  return (
    <div className="min-h-[calc(100vh-4rem)]">
      {/* Hero */}
      <section className="border-b border-[#E2E6EC] bg-white">
        <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-medium text-[#0F5E4D]">
                {uiLang === 'bn'
                  ? 'স্কুল ও মাদ্রাসার শিক্ষকদের জন্য বিনামূল্যে'
                  : uiLang === 'ar'
                  ? 'مجاني لمعلمي المدارس والمعاهد'
                  : 'Free for schools and madrasas'}
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.12] tracking-tight text-[#17202A] sm:text-5xl">
                {uiLang === 'bn'
                  ? 'মোবাইল বা কম্পিউটারেই তৈরি করুন প্রিন্ট-রেডি প্রশ্নপত্র'
                  : uiLang === 'ar'
                  ? 'أعدّ أوراق اختبار جاهزة للطباعة من هاتفك أو حاسوبك'
                  : 'Create print-ready exam papers right from your phone or desktop'}
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#475569]">
                {s.tagline}.{' '}
                {uiLang === 'bn'
                  ? 'বাংলা, ইংরেজি ও আরবি (RTL), ভয়েস কুইক-আস্ক, KaTeX গণিত সমীকরণ, ১১টি প্রশ্ন ফরম্যাট, ড্রয়িং শেপ, ২-আপ হাফ-শিট প্রিন্ট এবং লোগো ও আসল সমীকরণসহ Word (.docx) ডাউনলোড—কোনো লগইন ছাড়াই।'
                  : uiLang === 'ar'
                  ? 'يدعم البنغالية والإنجليزية والعربية (من اليمين لليسار)، الإدخال الصوتي السريع، معادلات LaTeX، ١١ نوعًا من الأسئلة، طباعة PDF، وتصدير ملف Word بالشعار والمعادلات.'
                  : 'Supports Bangla, English, and Arabic (RTL), voice quick-ask, LaTeX math equations, 11 question formats, drawing shapes, 2-up half-sheet printing, and editable Word (.docx) with logo and real equations.'}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F5E4D] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#0B473A]"
                >
                  {s.openEditor}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenFeedback}
                  className="rounded-lg border border-[#DCE1E8] bg-white px-5 py-3 text-sm font-medium text-[#17202A] transition-colors hover:bg-[#F8FAFC]"
                >
                  {s.feedbackBtn}
                </button>
              </div>
            </div>

            {/* Clean Typographic Paper Preview Visual */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[#DCE1E8] bg-[#F8FAFC] p-5">
                <div className="keep-paper-white rounded-lg border border-[#CBD5E1] bg-white p-6 shadow-xs paper-font-bn">
                  <div className="border-b-2 border-double border-[#1E293B] pb-2.5 text-center">
                    <div className="text-base font-bold text-[#0F172A]">আদর্শ মাধ্যমিক বিদ্যালয়</div>
                    <div className="text-xs text-[#334155]">অর্ধবার্ষিক পরীক্ষা — ২০২৬</div>
                    <div className="mt-2 flex justify-between border-t border-[#94A3B8] pt-1.5 text-[11px] font-medium">
                      <span>শ্রেণি: ৬ষ্ঠ</span>
                      <span>বিষয়: গণিত</span>
                      <span>পূর্ণমান: ৩০</span>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-4 text-[11px] leading-relaxed text-[#1E293B]">
                    <div>
                      <p className="font-bold">ক-বিভাগ: বহুনির্বাচনি</p>
                      <p className="mt-1">১। √144 + 3² এর মান কত?</p>
                      <p className="text-[#475569]">(ক) ১৫  (খ) ২১  (গ) ২৪  (ঘ) ২৭</p>
                      <p className="mt-2">২। ত্রিভুজের তিন কোণের সমষ্টি?</p>
                      <p className="text-[#475569]">(ক) 90°  (খ) 180°</p>
                    </div>
                    <div className="border-s border-[#CBD5E1] ps-3">
                      <p className="font-bold">খ-বিভাগ: সৃজনশীল</p>
                      <p className="mt-1">একটি শ্রেণিতে ৬০ জন শিক্ষার্থী আছে। ৩/৫ অংশ ছাত্র...</p>
                      <p className="mt-1.5 text-[#475569]">(ক) ছাত্র সংখ্যা নির্ণয় করো। [২]</p>
                      <p className="text-[#475569]">(খ) ছাত্রী সংখ্যা কত? [৪]</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core capabilities */}
      <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-t border-[#CBD5E1] pt-4">
            <Languages className="h-5 w-5 text-[#0F5E4D]" />
            <h2 className="mt-3 text-base font-semibold text-[#17202A]">বাংলা · English · العربية</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Right-to-left Arabic layout, Arabic/Bangla digits, harakat toolbar, and multi-script numbering styles.
            </p>
          </div>
          <div className="border-t border-[#CBD5E1] pt-4">
            <BookOpen className="h-5 w-5 text-[#0F5E4D]" />
            <h2 className="mt-3 text-base font-semibold text-[#17202A]">11 Question Formats</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              MCQ with auto-fit columns, CQ, sub-item lists with bulk paste, passages, box grids, matching tables, and SVG drawing shapes.
            </p>
          </div>
          <div className="border-t border-[#CBD5E1] pt-4">
            <Printer className="h-5 w-5 text-[#0F5E4D]" />
            <h2 className="mt-3 text-base font-semibold text-[#17202A]">Vector PDF & 2-Up Print</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              A4/A5/B5/Legal portrait or landscape, 1–2 columns with divider lines, 2-up half-sheet mode, and answer key pages.
            </p>
          </div>
          <div className="border-t border-[#CBD5E1] pt-4">
            <FileText className="h-5 w-5 text-[#0F5E4D]" />
            <h2 className="mt-3 text-base font-semibold text-[#17202A]">Editable Word (.docx)</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Embeds your school logo, real OMML Word equations, right-tab-aligned marks, hanging indents, and per-script fonts.
            </p>
          </div>
        </div>
      </section>

      {/* One-tap Pattern Starters */}
      <section className="border-t border-[#E2E6EC] bg-white">
        <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#17202A]">
                {uiLang === 'bn' ? 'এক ট্যাপেই শুরু করুন' : 'Start from a ready pattern'}
              </h2>
              <p className="mt-1 text-sm text-[#5B6575]">
                Pick a school or madrasa frame to load sections, marks, columns, and numbering automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenEditor}
              className="text-sm font-medium text-[#0F5E4D] hover:underline"
            >
              See all patterns in Editor
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featuredPatterns.map((pat) => (
              <button
                key={pat.id}
                type="button"
                onClick={() => onStartFromPattern(pat)}
                className="flex flex-col items-start rounded-xl border border-[#E2E6EC] bg-[#FAFBFD] p-5 text-start transition-colors hover:border-[#0F5E4D] hover:bg-white"
              >
                <span className="text-xs text-[#64748B]">
                  {pat.classRange} · {pat.subject}
                </span>
                <span className="mt-1 font-display text-lg font-semibold text-[#17202A]">
                  {uiLang === 'bn' ? pat.name : pat.nameEn}
                </span>
                <span className="mt-2 font-mono text-xs text-[#0F5E4D] tabular-nums">
                  {pat.totalMarks} marks · {pat.sections.length} sections
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E2E6EC] bg-[#F4F5F7]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#5B6575] sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#0F5E4D]" />
            <span>{s.brand} · Private local-first editor</span>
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
  );
}
