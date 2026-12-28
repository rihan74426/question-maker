import { ArrowLeft } from 'lucide-react';
import { UILang } from '../types';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  uiLang: UILang;
  onBack: () => void;
}

export default function LegalPage({ page, uiLang, onBack }: LegalPageProps) {
  const backLabel = uiLang === 'bn' ? 'ফিরে যান' : uiLang === 'ar' ? 'رجوع' : 'Back';

  return (
    <div className="mx-auto max-w-[780px] px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5E4D] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        {backLabel}
      </button>

      <article className="space-y-5 rounded-xl border border-[#E2E6EC] bg-white p-6 text-sm leading-relaxed text-[#334155] sm:p-8">
        {page === 'privacy' ? (
          uiLang === 'bn' ? (
            <>
              <h1 className="font-display text-2xl font-semibold text-[#17202A]">গোপনীয়তা নীতি</h1>
              <p>সর্বশেষ হালনাগাদ: ২৮ ডিসেম্বর ২০২৬</p>
              <h2 className="text-base font-semibold text-[#17202A]">১. ব্রাউজারেই সংরক্ষিত প্রশ্নপত্র</h2>
              <p>
                আপনার তৈরি প্রশ্নপত্র, প্রতিষ্ঠানের তথ্য, লোগো, কাস্টম প্যাটার্ন ও প্রশ্ন ব্যাংক আপনার নিজের ব্রাউজারেই (<code>localStorage</code>) সংরক্ষিত থাকে। আমাদের সার্ভারে আপনার প্রশ্নপত্রের কপি রাখা হয় না।
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">২. ফ্রি বিল্ট-ইন AI সহায়ক ও নিজস্ব API কী</h2>
              <p>
                নিজস্ব API কী ছাড়া <strong>ফ্রি বিল্ট-ইন সহায়ক</strong> ব্যবহার করলে আপনার লেখা নির্দেশনা, প্রশ্ন ও আপলোড করা পাঠ্যবইয়ের ছবি আমাদের সার্ভার হয়ে নির্ধারিত AI প্রোভাইডারে (যেমন Gemini, xAI Grok বা OpenRouter) যায়। আমাদের সার্ভারে এগুলো স্থায়ীভাবে সংরক্ষণ করা হয় না।
              </p>
              <p>
                সেটিংসে নিজস্ব API কী দিলে সেটি শুধু আপনার ব্রাউজারেই থাকে এবং অনুরোধ সরাসরি আপনার পছন্দের প্রোভাইডারে যায়। শেয়ার্ড বা পাবলিক কম্পিউটারে ব্যক্তিগত API কী ব্যবহার করবেন না।
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">৩. পাঠ্যবইয়ের ছবি ও OCR</h2>
              <p>
                লেখা পড়ার জন্য আপলোড করা ছবি শুধুমাত্র টেক্সট শনাক্ত করতে পাঠানো হয় এবং সার্ভারে সংরক্ষণ করা হয় না। শুধু নিজের ক্লাসের মূল্যায়নের জন্য অনুমোদিত বইয়ের ছবি ব্যবহার করুন।
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">৪. মতামত ও সাপোর্ট টিকিট</h2>
              <p>
                মতামত বা সমস্যার রিপোর্ট পাঠালে আপনার বার্তা, ঐচ্ছিক যোগাযোগ তথ্য, স্ক্রিনশট ও প্রাথমিক ডায়াগনস্টিক তথ্য আমাদের সার্ভারের টিকিট স্টোরে সংরক্ষিত হয় এবং ইমেইল সেবা চালু থাকলে রক্ষণাবেক্ষণকারীর ইমেইলে পাঠানো হয়। আপনি নিজে টিক চিহ্ন না দিলে আপনার প্রশ্নপত্রের JSON পাঠানো হয় না।
              </p>
            </>
          ) : uiLang === 'ar' ? (
            <>
              <h1 className="font-display text-2xl font-semibold text-[#17202A]">سياسة الخصوصية</h1>
              <p>آخر تحديث: 28 ديسمبر 2026</p>
              <h2 className="text-base font-semibold text-[#17202A]">١. حفظ الأوراق محليًا</h2>
              <p>
                تُحفظ أوراق الأسئلة وبيانات المدرسة والشعار والنماذج المخصصة وبنك الأسئلة داخل متصفحك مباشرة باستخدام <code>localStorage</code>. لا نحتفظ بنسخ من أوراقك على خوادمنا.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">٢. المساعد المدمج ومفاتيح API الخاصة</h2>
              <p>
                عند استخدام <strong>المساعد المدمج المجاني</strong> بدون مفتاح خاص، تمرّ نصوص الطلبات والأسئلة وأي صور كتاب ترفعها عبر خادمنا لإرسالها إلى مزوّد الذكاء الاصطناعي المفعّل (مثل Gemini أو xAI Grok أو OpenRouter). لا تُحفظ الطلبات أو الصور بشكل دائم على الخادم.
              </p>
              <p>
                إذا أضفت مفتاح API خاصًا بك في الإعدادات، فإنه يبقى في متصفحك فقط. تجنّب إدخال مفاتيحك الخاصة على الأجهزة المشتركة أو العامة.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">٣. صور الكتب واستخراج النص (OCR)</h2>
              <p>
                تُستخدم الصور المرفوعة لاستخراج النص فقط ولا يتم تخزينها في قاعدة البيانات. استخدم فقط صور المواد المسموح لك بها لإعداد اختبارات فصلك.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">٤. الملاحظات وتذاكر الدعم</h2>
              <p>
                عند إرسال بلاغ أو ملاحظة، تُحفظ رسالتك ومعلومات التواصل الاختيارية ولقطة الشاشة في سجل التذاكر على الخادم، وتُرسل بالبريد الإلكتروني عند تفعيله. لا يُرفق ملف JSON للورقة إلا إذا حددت الخيار بنفسك.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-display text-2xl font-semibold text-[#17202A]">Privacy Policy</h1>
              <p>Last updated: December 28, 2026</p>
              <h2 className="text-base font-semibold text-[#17202A]">1. Local-first papers</h2>
              <p>
                Your question papers, school profile details, logos, custom patterns, and saved question bank are stored inside your own browser using <code>localStorage</code>. We do not keep copies of your saved exam papers on our server.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">2. Built-in free AI helper &amp; personal API keys</h2>
              <p>
                When you use the <strong>built-in helper</strong> (without your own API key), your generation prompts, question text, and any uploaded textbook photos pass through our server so it can forward them to the configured AI provider (such as Gemini, xAI Grok, or OpenRouter). We do not permanently store prompts or photos on our server.
              </p>
              <p>
                If you add your own personal API key in Settings, that key stays in your browser and requests go directly from your browser to the provider you chose. Avoid entering personal API keys on shared or public computers.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">3. Textbook photos &amp; OCR</h2>
              <p>
                Photos uploaded for text extraction are forwarded solely to read the text and are not saved to our server database. Only use photos of materials you are permitted to use for your own class assessments.
              </p>
              <h2 className="text-base font-semibold text-[#17202A]">4. Feedback &amp; support tickets</h2>
              <p>
                When you submit feedback or a bug report, your message, optional contact info, optional screenshot, and basic diagnostics are saved as a support ticket in the site administrator’s server-side ticket store and, when email delivery is configured, emailed to the site maintainer. Your question paper JSON is only included if you explicitly check the box to attach it.
              </p>
            </>
          )
        ) : uiLang === 'bn' ? (
          <>
            <h1 className="font-display text-2xl font-semibold text-[#17202A]">ব্যবহারের শর্তাবলি</h1>
            <p>সর্বশেষ হালনাগাদ: ২৮ ডিসেম্বর ২০২৬</p>
            <h2 className="text-base font-semibold text-[#17202A]">১. দায়িত্বশীল ব্যবহার</h2>
            <p>
              এই টুলটি স্কুল ও মাদ্রাসার শিক্ষকদের প্রশ্নপত্র তৈরিতে সহায়তা করার জন্য। প্রিন্ট বা বিতরণের আগে প্রতিটি প্রশ্ন, নম্বরের যোগফল ও উত্তরমালা অবশ্যই নিজে যাচাই করে নিন।
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">২. AI তৈরি কনটেন্ট</h2>
            <p>
              AI আপনার সম্পূর্ণ পাঠ্যবই স্বয়ংক্রিয়ভাবে পড়ে না, তাই তথ্য, গণিত বা ফরম্যাটিংয়ে ভুল থাকতে পারে। সঠিকতা ও সিলেবাসের সাথে মিল যাচাইয়ের দায়িত্ব শিক্ষকের নিজের।
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">৩. কপিরাইট নির্দেশনা</h2>
            <p>
              পাঠ্যবইয়ের ছবি শুধুমাত্র নিজস্ব শ্রেণির অভ্যন্তরীণ মূল্যায়ন প্রশ্ন তৈরির জন্য প্রযোজ্য নিয়ম মেনে ব্যবহার করুন।
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">৪. ব্যাকআপ রাখা</h2>
            <p>
              ব্রাউজারের ডেটা মুছে ফেললে যেন কাজ হারিয়ে না যায়, সেজন্য গুরুত্বপূর্ণ প্রশ্নপত্রের JSON ব্যাকআপ সংরক্ষণ করুন।
            </p>
          </>
        ) : uiLang === 'ar' ? (
          <>
            <h1 className="font-display text-2xl font-semibold text-[#17202A]">شروط الاستخدام</h1>
            <p>آخر تحديث: 28 ديسمبر 2026</p>
            <h2 className="text-base font-semibold text-[#17202A]">١. الاستخدام المسؤول</h2>
            <p>
              تساعد هذه الأداة المعلمين على إعداد أوراق الاختبارات للمدارس والمعاهد. تأكد دائمًا من مراجعة كل سؤال ومجموع الدرجات ونموذج الإجابة قبل الطباعة أو التوزيع.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">٢. المحتوى المولّد بالذكاء الاصطناعي</h2>
            <p>
              لا يقرأ الذكاء الاصطناعي كتابك المدرسي بالكامل تلقائيًا، وقد يحتوي على أخطاء علمية أو حسابية. تقع مسؤولية التحقق من الدقة ومطابقة المنهج على المعلم.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">٣. حقوق النشر</h2>
            <p>
              تُستخدم صور الكتب المدرسية لإعداد التقييمات التعليمية الداخلية وفق القواعد المعمول بها فقط.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">٤. النسخ الاحتياطي</h2>
            <p>
              الأداة مقدمة كما هي. يُنصح بحفظ نسخ JSON احتياطية من أوراقك المهمة قبل مسح بيانات المتصفح.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold text-[#17202A]">Terms of Use</h1>
            <p>Last updated: December 28, 2026</p>
            <h2 className="text-base font-semibold text-[#17202A]">1. Responsible use</h2>
            <p>
              This tool helps teachers prepare school and madrasa question papers. Always verify every question, mark calculation, and answer key before printing or distributing exams.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">2. AI-generated content</h2>
            <p>
              Questions generated through AI providers do not read your full textbook automatically and may contain factual, mathematical, or formatting errors. Teachers remain solely responsible for checking accuracy and syllabus alignment.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">3. Copyright notice</h2>
            <p>
              Textbook photographs uploaded for question extraction should only be used by teachers to prepare internal educational assessments in accordance with applicable copyright rules.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">4. No warranty</h2>
            <p>
              The application is provided as-is. Please keep JSON backups of important question papers so you never lose work when clearing browser data.
            </p>
          </>
        )}
      </article>
    </div>
  );
}
