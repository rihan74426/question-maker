import { UILang } from '../types';

export interface UIStrings {
  brand: string;
  tagline: string;
  navHome: string;
  navEditor: string;
  navPatterns: string;
  navBank: string;
  navPrivacy: string;
  navTerms: string;
  openEditor: string;
  feedbackBtn: string;
  settingsBtn: string;
  printPdf: string;
  exportWord: string;
  exportHtml: string;
  exportJson: string;
  importJson: string;
  undo: string;
  redo: string;
  aiAssistant: string;
  answerKey: string;
  totalMarks: string;
  targetMarks: string;
  marksMismatch: string;
  addQuestion: string;
  saveToBank: string;
  shuffleMcq: string;
  makeSetB: string;
  paperSettings: string;
  schoolProfile: string;
  papers: string;
  newPaper: string;
  tourBtn: string;
  aiCheckBanner: string;
  sharedKeyWarning: string;
  preview: string;
  edit: string;
  split: string;
}

export const STRINGS: Record<UILang, UIStrings> = {
  bn: {
    brand: 'Question Paper Maker',
    tagline: 'স্কুল ও মাদ্রাসার জন্য ফ্রি বাংলা, ইংরেজি ও আরবি প্রশ্নপত্র তৈরির সহজ মাধ্যম',
    navHome: 'হোম',
    navEditor: 'সম্পাদক',
    navPatterns: 'প্যাটার্ন',
    navBank: 'প্রশ্ন ব্যাংক',
    navPrivacy: 'গোপনীয়তা',
    navTerms: 'শর্তাবলি',
    openEditor: 'প্রশ্নপত্র তৈরি করুন',
    feedbackBtn: 'মতামত / সমস্যা জানান',
    settingsBtn: 'সেটিংস',
    printPdf: 'PDF / প্রিন্ট',
    exportWord: 'Word (.docx)',
    exportHtml: 'HTML',
    exportJson: 'JSON সংরক্ষণ',
    importJson: 'JSON খুলুন',
    undo: 'পিছনে',
    redo: 'সামনে',
    aiAssistant: 'AI সহায়ক',
    answerKey: 'উত্তরমালা',
    totalMarks: 'মোট নম্বর',
    targetMarks: 'নির্ধারিত পূর্ণমান',
    marksMismatch: 'নম্বরের যোগফল পূর্ণমানের সাথে মিলছে না',
    addQuestion: 'প্রশ্ন যোগ করুন',
    saveToBank: 'ব্যাংকে রাখুন',
    shuffleMcq: 'MCQ শাফল',
    makeSetB: 'সেট খ তৈরি',
    paperSettings: 'পেপার সেটিংস',
    schoolProfile: 'প্রতিষ্ঠান প্রোফাইল',
    papers: 'সংরক্ষিত প্রশ্ন',
    newPaper: 'নতুন প্রশ্নপত্র',
    tourBtn: 'নির্দেশিকা',
    aiCheckBanner: 'প্রিন্ট করার আগে AI তৈরি প্রতিটি প্রশ্ন ও উত্তর অবশ্যই যাচাই করে নিন।',
    sharedKeyWarning: 'আপনার API key শুধুমাত্র এই ব্রাউজারে সংরক্ষিত থাকে। পাবলিক বা শেয়ার্ড কম্পিউটারে ব্যবহার করবেন না।',
    preview: 'প্রিভিউ',
    edit: 'সম্পাদনা',
    split: 'পাশাপাশি',
  },
  en: {
    brand: 'Question Paper Maker',
    tagline: 'Free Bangla, English & Arabic question paper maker for schools and madrasas',
    navHome: 'Home',
    navEditor: 'Editor',
    navPatterns: 'Patterns',
    navBank: 'Bank',
    navPrivacy: 'Privacy',
    navTerms: 'Terms',
    openEditor: 'Open Paper Maker',
    feedbackBtn: 'Feedback / Report',
    settingsBtn: 'Settings',
    printPdf: 'PDF / Print',
    exportWord: 'Word (.docx)',
    exportHtml: 'HTML',
    exportJson: 'Save JSON',
    importJson: 'Load JSON',
    undo: 'Undo',
    redo: 'Redo',
    aiAssistant: 'AI Assist',
    answerKey: 'Answer Key',
    totalMarks: 'Total Marks',
    targetMarks: 'Full Marks',
    marksMismatch: 'Calculated marks do not match full marks',
    addQuestion: 'Add Question',
    saveToBank: 'Save to Bank',
    shuffleMcq: 'Shuffle MCQ',
    makeSetB: 'Create Set B',
    paperSettings: 'Paper Settings',
    schoolProfile: 'School Profile',
    papers: 'Saved Papers',
    newPaper: 'New Paper',
    tourBtn: 'Tour',
    aiCheckBanner: 'Check every AI-generated question and answer before printing.',
    sharedKeyWarning: 'Your key stays on this device only. Do not use a shared computer.',
    preview: 'Preview',
    edit: 'Edit',
    split: 'Split',
  },
  ar: {
    brand: 'Question Paper Maker',
    tagline: 'أداة مجانية لإعداد أوراق الاختبار بالبنغالية والإنجليزية والعربية للمدارس',
    navHome: 'الرئيسية',
    navEditor: 'المحرر',
    navPatterns: 'النماذج',
    navBank: 'بنك الأسئلة',
    navPrivacy: 'الخصوصية',
    navTerms: 'الشروط',
    openEditor: 'افتح المحرر',
    feedbackBtn: 'ملاحظات / إبلاغ',
    settingsBtn: 'الإعدادات',
    printPdf: 'PDF / طباعة',
    exportWord: 'Word (.docx)',
    exportHtml: 'HTML',
    exportJson: 'حفظ JSON',
    importJson: 'فتح JSON',
    undo: 'تراجع',
    redo: 'إعادة',
    aiAssistant: 'مساعد AI',
    answerKey: 'نموذج الإجابة',
    totalMarks: 'مجموع الدرجات',
    targetMarks: 'الدرجة الكاملة',
    marksMismatch: 'مجموع الدرجات لا يطابق الدرجة الكاملة',
    addQuestion: 'إضافة سؤال',
    saveToBank: 'حفظ في البنك',
    shuffleMcq: 'خلط الخيارات',
    makeSetB: 'إنشاء نموذج ب',
    paperSettings: 'إعدادات الورقة',
    schoolProfile: 'ملف المدرسة',
    papers: 'الأوراق المحفوظة',
    newPaper: 'ورقة جديدة',
    tourBtn: 'جولة',
    aiCheckBanner: 'تحقق من كل سؤال وإجابة تم إنشاؤهما بالذكاء الاصطناعي قبل الطباعة.',
    sharedKeyWarning: 'يبقى مفتاحك على هذا الجهاز فقط. لا تستخدم جهاز كمبيوتر مشتركًا.',
    preview: 'معاينة',
    edit: 'تعديل',
    split: 'جنباً إلى جنب',
  },
};
