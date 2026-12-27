import { NumberingStyle, PaperLang, PaperPattern, PaperQuestion, QuestionPaper } from '../types';
import { createId, getCQPartLabels } from '../utils/numbering';

export function isKindergartenClass(className: string): boolean {
  return /(play|nursery|kg|kinder|প্লে|নার্সারি|নার্সারী|কেজি|প্রাক|التمهيدي|روضة)/i.test(
    className.trim()
  );
}

export const BUILTIN_PATTERNS: PaperPattern[] = [
  // Exact real-world presets inspired directly by the attached terminal exam PDFs
  {
    id: 'pat_play_arabic_write',
    group: 'school',
    name: 'প্লে — আরবি লিখা (বক্স ভিত্তিক)',
    nameEn: 'Play — Arabic Writing (Grid)',
    classRange: 'প্লে',
    subject: 'আরবি লিখা',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'write-on-sheet',
    totalMarks: 100,
    duration: '১.৩০ ঘণ্টা',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Play PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'খালি ঘর, সাজিয়ে লেখা ও শূন্যস্থান', kind: 'grid', count: 3, marksEach: 30 },
      { title: 'সুন্দর হস্তলিপির জন্য', kind: 'short', count: 1, marksEach: 10 },
    ],
    presetQuestions: [
      {
        id: 'pre_pa_1',
        kind: 'grid',
        text: '৪নং ভাগের হরফগুলো লিখোঃ',
        marks: 30,
        gridMode: 'empty',
        gridCols: 5,
        gridRows: 1,
        gridCells: [],
      },
      {
        id: 'pre_pa_2',
        kind: 'grid',
        text: 'নূরানী ভাগ অনুযায়ী এলোমেলো হরফগুলো সাজিয়ে লিখোঃ',
        marks: 30,
        gridMode: 'arrange',
        gridArrangeText: 'ص - ض - س - ش - ل - ق - ن',
        gridCols: 7,
        gridRows: 1,
      },
      {
        id: 'pre_pa_3',
        kind: 'grid',
        text: 'নূরানী ভাগ অনুযায়ী শূন্যস্থান পূরণ করোঃ',
        marks: 30,
        gridMode: 'fill',
        gridCols: 5,
        gridRows: 2,
        gridCells: ['', 'ذ', '', 'ز', '', 'ش', '', 'ض', '', ''],
      },
      {
        id: 'pre_pa_4',
        kind: 'short',
        text: 'সুন্দর হস্তলিপির জন্যঃ',
        marks: 10,
        lines: 0,
      },
    ],
  },
  {
    id: 'pat_play_english',
    group: 'school',
    name: 'প্লে — ইংরেজি ও গণিত (বক্স)',
    nameEn: 'Play — English / Maths Grid',
    classRange: 'প্লে',
    subject: 'ইংরেজি',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'write-on-sheet',
    totalMarks: 100,
    duration: '১.৩০ ঘণ্টা',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Play PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'Capital letter, Fill box, Arrange small letter', kind: 'grid', count: 3, marksEach: 30 },
      { title: 'সুন্দর লিখার জন্য', kind: 'short', count: 1, marksEach: 10 },
    ],
    presetQuestions: [
      {
        id: 'pre_pe_1',
        kind: 'grid',
        text: 'E থেকে L পর্যন্ত Capital letter গুলো লিখঃ',
        marks: 30,
        gridMode: 'empty',
        gridCols: 4,
        gridRows: 2,
      },
      {
        id: 'pre_pe_2',
        kind: 'grid',
        text: 'খালিঘরে সঠিক letter গুলো লিখঃ',
        marks: 30,
        gridMode: 'fill',
        gridCols: 8,
        gridRows: 1,
        gridCells: ['M', '', '', 'P', '', 'R', '', 'T'],
      },
      {
        id: 'pre_pe_3',
        kind: 'grid',
        text: 'এলোমেলো Small letter গুলো সাজিয়ে লিখঃ',
        marks: 30,
        gridMode: 'arrange',
        gridArrangeText: 'h   a   e   b   c   d   f   g',
        gridCols: 8,
        gridRows: 1,
      },
      {
        id: 'pre_pe_4',
        kind: 'short',
        text: 'সুন্দর লিখার জন্যঃ',
        marks: 10,
        lines: 0,
      },
    ],
  },
  {
    id: 'pat_play_drawing',
    group: 'school',
    name: 'প্লে / নার্সারি — ড্রইং (চিত্র রং)',
    nameEn: 'Play / Nursery — Drawing',
    classRange: 'প্লে',
    subject: 'ড্রইং',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'write-on-sheet',
    totalMarks: 50,
    duration: '১.৩০ ঘণ্টা',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Play Drawing PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'চিত্রে নিজে রং কর', kind: 'drawing', count: 1, marksEach: 45 },
      { title: 'পরিষ্কার পরিচ্ছন্নতা', kind: 'short', count: 1, marksEach: 5 },
    ],
    presetQuestions: [
      {
        id: 'pre_pd_1',
        kind: 'drawing',
        text: 'চিত্রে নিজে রং করঃ',
        marks: 45,
        drawings: [
          { id: 'dr_1', shape: 'rectangle', caption: 'চিত্রঃ চতুর্ভুজ' },
          { id: 'dr_2', shape: 'balloon', caption: 'চিত্রঃ বেলুন' },
          { id: 'dr_3', shape: 'flower', caption: 'চিত্রঃ ফুল' },
          { id: 'dr_4', shape: 'kite', caption: 'চিত্রঃ ঘুড়ি' },
        ],
      },
      {
        id: 'pre_pd_2',
        kind: 'short',
        text: 'পরিষ্কার পরিচ্ছন্নতাঃ',
        marks: 5,
        lines: 0,
      },
    ],
  },
  {
    id: 'pat_nursery_mix',
    group: 'school',
    name: 'নার্সারি — শব্দগঠন, খালিঘর ও সাজানো',
    nameEn: 'Nursery — Label & Fill Grids',
    classRange: 'নার্সারি',
    subject: 'ইংরেজি',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'write-on-sheet',
    totalMarks: 100,
    duration: '১.৩০ ঘণ্টা',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Nursery PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'A–L এবং শব্দগঠন ও খালিঘর', kind: 'grid', count: 4, marksEach: 25 },
    ],
    presetQuestions: [
      {
        id: 'pre_n_1',
        kind: 'grid',
        text: 'A থেকে L পর্যন্ত Capital letter গুলো সুন্দর করে লিখঃ',
        marks: 25,
        gridMode: 'empty',
        gridCols: 6,
        gridRows: 2,
      },
      {
        id: 'pre_n_2',
        kind: 'grid',
        text: 'নিচের letter গুলো দিয়ে শব্দগঠন করোঃ',
        marks: 25,
        gridMode: 'label-eq',
        gridCols: 5,
        gridRows: 1,
        gridCells: ['A=', 'B=', 'Q=', 'I=', 'N='],
      },
      {
        id: 'pre_n_3',
        kind: 'grid',
        text: 'শব্দার্থ লিখঃ',
        choiceNote: '(৫টি)',
        marks: 25,
        gridMode: 'label-eq',
        gridCols: 4,
        gridRows: 2,
        gridCells: ['Man=', 'Ox=', 'Sun=', 'Islam=', 'Egg=', 'Rat=', 'Cow=', 'Kite='],
      },
      {
        id: 'pre_n_4',
        kind: 'grid',
        text: 'খালিঘর পূরণ করঃ',
        marks: 25,
        gridMode: 'fill',
        gridCols: 5,
        gridRows: 2,
        gridCells: ['A', '', 'C', '', 'E', 'M', '', 'O', '', 'Q'],
      },
    ],
  },
  {
    id: 'pat_class_3_5_bn',
    group: 'school',
    name: '৩য়–৫ম শ্রেণি — বাংলা (শব্দার্থ + শূন্যস্থান + প্রশ্নোত্তর)',
    nameEn: 'Class 3–5 — Bangla',
    classRange: '৩য়',
    subject: 'বাংলা',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '২ ঘণ্টা ৩০ মিনিট',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Class 3–5 PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'শব্দার্থ লিখ', kind: 'group', count: 1, marksEach: 20 },
      { title: 'শূন্যস্থান পূরণ কর', kind: 'group', count: 1, marksEach: 20 },
      { title: 'কবিতা লিখ', kind: 'group', count: 1, marksEach: 20 },
      { title: 'প্রশ্নোত্তর লেখ', kind: 'group', count: 1, marksEach: 40 },
    ],
    presetQuestions: [
      {
        id: 'pre_c3_1',
        kind: 'group',
        text: 'শব্দার্থ লিখ:',
        choiceNote: '(১০টি)',
        marks: 20,
        wordList: 'সেখা, কভু, রবি, তক্ষুনি, মুশকিল, ভূষিত, আত্মদান, চঞ্চল, ঝুঁটি, শখ, মিছামিছি, বনভোজন, ঝাঁক, স্বাধীনতা, অপেক্ষা',
        wordListBoxed: false,
        subItems: [],
      },
      {
        id: 'pre_c3_2',
        kind: 'group',
        text: 'শূন্যস্থান পূরণ কর:',
        marks: 20,
        subStyle: 'bn-paren',
        subCols: 1,
        subItems: [
          { id: 'si_1', text: 'থাকি সেথা সবে মিলে ..............।' },
          { id: 'si_2', text: '.............. মোরা ভাই ভাই।' },
          { id: 'si_3', text: 'হিংসাও .............. নাহি করি।' },
          { id: 'si_4', text: 'চাঁদের কিরণ লেগে ..............।' },
          { id: 'si_5', text: 'আমাদের ছোট গ্রাম ..............।' },
        ],
      },
      {
        id: 'pre_c3_3',
        kind: 'group',
        text: 'কবির নামসহ ১টি কবিতা লিখ: (৮ লাইন)',
        marks: 20,
        subStyle: 'bn-paren',
        subCols: 2,
        subItems: [
          { id: 'si_p1', text: 'আযান' },
          { id: 'si_p2', text: 'আমাদের গ্রাম' },
        ],
      },
      {
        id: 'pre_c3_4',
        kind: 'group',
        text: 'প্রশ্নোত্তর লেখ:',
        choiceNote: '(যেকোন ১০টি)',
        marks: 40,
        subStyle: 'bn-paren',
        subCols: 1,
        subItems: [
          { id: 'si_q1', text: 'মুসলমান কার ডাকে স্বরে?' },
          { id: 'si_q2', text: 'কী দিয়ে লম্বা লম্বা শিকল বানালো?' },
          { id: 'si_q3', text: 'গ্রামের গাছপালা দেখলে কী মনে হয়?' },
          { id: 'si_q4', text: 'বুড়ির কয়টি কুকুর ছিল? তাদের নাম কী?' },
        ],
      },
    ],
  },
  {
    id: 'pat_class_4_5_eng',
    group: 'school',
    name: '৪র্থ–৮ম শ্রেণি — English (Passage + Table + Word Box)',
    nameEn: 'Class 4–8 — English (Passage)',
    classRange: 'Class 7',
    subject: 'English',
    paperLang: 'en',
    numberingStyle: 'en',
    totalMarks: 50,
    duration: '2 Hours 30 Min',
    columns: 2,
    headerTemplate: 'madrasa',
    source: 'Attached Class 4–8 English PDFs',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'Seen Passage + MCQ + Table + Word Box', kind: 'passage', count: 1, marksEach: 0 },
    ],
    presetQuestions: [
      {
        id: 'pre_en_p1',
        kind: 'passage',
        text: 'Read the following text and answer the questions below:',
        passageTitle: 'Seen Passage',
        passageBody:
          'Begum Rokeya was a famous writer and social worker. She lived in undivided Bengal in the early 19th century. She believed that women should have the same rights and opportunities as men in society.',
        marks: 0,
      },
      {
        id: 'pre_en_1',
        kind: 'group',
        text: 'Multiple choice questions:',
        marks: 5,
        subStyle: 'en-paren',
        subCols: 1,
        subItems: [
          { id: 'ei_1', text: 'Begum Rokeya fought for— (i) democracy  (ii) independence  (iii) women’s rights' },
          { id: 'ei_2', text: 'She lived in— (i) undivided Bengal  (ii) Europe  (iii) Japan' },
        ],
      },
      {
        id: 'pre_en_2',
        kind: 'table',
        text: 'Complete the following table:',
        marks: 5,
        tableHeaders: ['Event / Fact', 'Detail'],
        tableRows: [
          ['She believed in', 'a) .................'],
          ['She lived in', 'b) .................'],
          ['Her profession', 'c) .................'],
        ],
      },
      {
        id: 'pre_en_3',
        kind: 'group',
        text: 'Fill in the gaps with suitable words given in the box:',
        marks: 10,
        wordList: 'above, at, in, on, from, with, to, about',
        wordListBoxed: true,
        subStyle: 'en-paren',
        subCols: 1,
        subItems: [
          { id: 'eg_1', text: 'He came ______ 3 pm.' },
          { id: 'eg_2', text: 'I live ______ Dhaka.' },
          { id: 'eg_3', text: 'The book is ______ the table.' },
          { id: 'eg_4', text: 'He met me ______ Monday.' },
        ],
      },
      {
        id: 'pre_en_4',
        kind: 'table',
        text: 'Match Column A with Column B:',
        marks: 5,
        tableHeaders: ['Column A', 'Column B'],
        tableRows: [
          ['a) Soon the firefighters came and', 'i. fire department.'],
          ['b) Raju watched the fire from', 'ii. put out the fire.'],
          ['c) He talks to students about', 'iii. fire and safety.'],
        ],
      },
      {
        id: 'pre_en_5',
        kind: 'short',
        text: 'Write a paragraph on “Our National Flag”.',
        marks: 10,
        lines: 0,
      },
    ],
  },
  {
    id: 'pat_class_6_8_bn_cq',
    group: 'school',
    name: '৬ষ্ঠ–৮ম শ্রেণি — বাংলা/সমাজ (বহুপদী MCQ + CQ)',
    nameEn: 'Class 6–8 — MCQ (i/ii/iii) + CQ',
    classRange: '৬ষ্ঠ–৮ম',
    subject: 'সমাজ ও বিজ্ঞান',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '৩ ঘণ্টা',
    columns: 2,
    headerTemplate: 'madrasa',
    source: 'Attached Class 6–8 PDFs',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'বহুনির্বাচনি অভীক্ষা', kind: 'mcq', count: 10, marksEach: 3 },
      { title: 'সৃজনশীল প্রশ্ন', kind: 'cq', count: 5, marksEach: 10 },
    ],
    presetQuestions: [
      {
        id: 'pre_c7_sec1',
        kind: 'section',
        text: 'বহুনির্বাচনি অভীক্ষা-৩০',
        subtitle: 'সঠিক উত্তরটি খাতায় লেখো',
        marks: 0,
      },
      {
        id: 'pre_c7_m1',
        kind: 'mcq',
        text: 'একজন নাগরিককে কয়টি মৌলিক গুণের অধিকারী হতে হয়?',
        marks: 1,
        options: ['একটি', 'দুইটি', 'তিনটি', 'চারটি'],
        answerIndex: 2,
        mcqCols: 4,
      },
      {
        id: 'pre_c7_m2',
        kind: 'mcq',
        text: 'বুদ্ধিমান নাগরিক হতে হলে—',
        statements: ['পড়ালেখা করতে হবে', 'নিজস্ব লোকজনকে ভোট দিতে হবে', 'দেশের উন্নয়ন কাজ করতে হবে'],
        statementPrompt: 'নিচের কোনটি সঠিক?',
        marks: 1,
        options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'],
        answerIndex: 1,
        mcqCols: 4,
      },
      {
        id: 'pre_c7_sec2',
        kind: 'section',
        text: 'সৃজনশীল প্রশ্ন-৭০',
        subtitle: 'যেকোনো ৭টি প্রশ্নের উত্তর দাও',
        marks: 0,
      },
      {
        id: 'pre_c7_cq1',
        kind: 'cq',
        text: 'সপ্তম শ্রেণির শ্রেণিশিক্ষক ক্লাস ক্যাপ্টেন নির্বাচনের জন্য একটি ব্যালট বাক্স বানিয়ে সকল শিক্ষার্থীকে ভোট দেওয়ার ব্যবস্থা করলেন।',
        marks: 10,
        parts: [
          { id: 'c7_p1', label: 'ক', text: 'আধুনিক গণতন্ত্রের ভিত্তি কী?', marks: 1 },
          { id: 'c7_p2', label: 'খ', text: 'বাংলাদেশের রাষ্ট্রপতি নির্বাচন প্রক্রিয়া ব্যাখ্যা কর।', marks: 2 },
          { id: 'c7_p3', label: 'গ', text: 'উদ্দীপকের নির্বাচন প্রক্রিয়াটির ধরন ব্যাখ্যা কর।', marks: 3 },
          { id: 'c7_p4', label: 'ঘ', text: 'প্রতিদ্বন্দ্বী প্রার্থীদের আচরণ গণতান্ত্রিক ভিত্তিকে মজবুত করে—মূল্যায়ন কর।', marks: 4 },
        ],
      },
    ],
  },
  {
    id: 'pat_maths',
    group: 'school',
    name: '৬ষ্ঠ–৮ম শ্রেণি — গণিত (MCQ + CQ + ছক)',
    nameEn: 'Class 6–8 — Maths (LaTeX + Table)',
    classRange: '৬ষ্ঠ–৮ম',
    subject: 'গণিত',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '৩ ঘণ্টা',
    columns: 2,
    headerTemplate: 'madrasa',
    source: 'Attached Class 6–8 Maths PDFs',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'বহুনির্বাচনি প্রশ্ন', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'সৃজনশীল প্রশ্ন', kind: 'cq', count: 4, marksEach: 10 },
      { title: 'পরিসংখ্যান ছক', kind: 'table', count: 1, marksEach: 10 },
    ],
  },
  {
    id: 'pat_arabic_full',
    group: 'school',
    name: 'আরবি ১ম / ২য় পত্র ও কুরআন মাজীদ (RTL)',
    nameEn: 'Arabic & Quran Majeed (RTL)',
    classRange: 'Class 6–8',
    subject: 'اللغة العربية',
    paperLang: 'ar',
    numberingStyle: 'ar',
    totalMarks: 100,
    duration: '٣ ساعات',
    columns: 2,
    headerTemplate: 'madrasa',
    source: 'Attached Arabic/Quran PDFs',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'أولاً: النص المدروس', kind: 'passage', count: 1, marksEach: 0 },
      { title: 'أجب عن الأسئلة الآتية', kind: 'group', count: 1, marksEach: 30 },
      { title: 'املأ الفراغات', kind: 'group', count: 1, marksEach: 20 },
      { title: 'قسم العوامل والإنشاء', kind: 'short', count: 2, marksEach: 15 },
    ],
  },
  {
    id: 'pat_class_1_2',
    group: 'school',
    name: '১ম–২য় শ্রেণি — বাংলা/গণিত/মৌখিক',
    nameEn: 'Class 1–2 — Written & Oral',
    classRange: '১ম–২য়',
    subject: 'বাংলা / গণিত / হাদিস',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '২.৩০ ঘণ্টা',
    columns: 1,
    headerTemplate: 'madrasa',
    source: 'Attached Class 1–2 PDF',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'নিচের প্রশ্নগুলোর উত্তর লিখ', kind: 'group', count: 1, marksEach: 30 },
      { title: 'শূন্যস্থান পূরণ কর', kind: 'group', count: 1, marksEach: 20 },
      { title: 'একটি ছড়া / কবিতা লিখ (৪ লাইন)', kind: 'group', count: 1, marksEach: 20 },
      { title: 'সমাধান কর / গণিত', kind: 'group', count: 1, marksEach: 20 },
      { title: 'সুন্দর হস্তলিপির জন্য', kind: 'short', count: 1, marksEach: 10 },
    ],
  },

  // Board frames from Section 12 research
  {
    id: 'board_ebtedayee_5',
    group: 'board',
    name: 'ইবতেদায়ী ৫ম শ্রেণি বৃত্তি ফ্রেম',
    nameEn: 'Ebtedayee Class 5 Frame',
    classRange: 'Class 5',
    subject: 'Quran / Arabic / Bangla / Maths',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '২ ঘণ্টা ৩০ মিনিট',
    columns: 1,
    headerTemplate: 'boxed',
    source: 'Madrasah Board scholarship frame',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি', kind: 'mcq', count: 10, marksEach: 2 },
      { title: 'খ-বিভাগ: শূন্যস্থান ও সংক্ষিপ্ত', kind: 'short', count: 10, marksEach: 4 },
      { title: 'গ-বিভাগ: রচনামূলক / কাঠামোবদ্ধ', kind: 'cq', count: 4, marksEach: 10 },
    ],
  },
  {
    id: 'board_ssc_55',
    group: 'board',
    name: 'SSC / HSC সংস্কার ফ্রেম (৪০+১৫ = ৫৫)',
    nameEn: 'SSC/HSC Reform Frame (55)',
    classRange: 'Class 9–12',
    subject: 'Subjects without Practical',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 55,
    duration: '২ ঘণ্টা ৩০ মিনিট',
    columns: 2,
    headerTemplate: 'boxed',
    source: 'SSC/HSC reform frame (CQ 40 + MCQ 15)',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি (MCQ)', kind: 'mcq', count: 15, marksEach: 1 },
      { title: 'খ-বিভাগ: সৃজনশীল (CQ)', kind: 'cq', count: 4, marksEach: 10 },
    ],
  },
  {
    id: 'nctb_science_bgs_100',
    group: 'board',
    name: 'NCTB বিজ্ঞান / বাওবি (MCQ ৩০ + সংক্ষিপ্ত ২০ + CQ ৫০)',
    nameEn: 'NCTB Science / BGS (100)',
    classRange: '৬ষ্ঠ–৮ম',
    subject: 'বিজ্ঞান / বাওবি',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'question-paper',
    totalMarks: 100,
    duration: '৩ ঘণ্টা',
    columns: 2,
    headerTemplate: 'boxed',
    source: 'NCTB Bangladesh standard split (30+20+50)',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি (OMR / আলাদা উত্তরপত্র)', kind: 'mcq', count: 30, marksEach: 1 },
      { title: 'খ-বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন', kind: 'short', count: 10, marksEach: 2, note: 'যেকোন ১০টি প্রশ্নের উত্তর খাতায় লেখো' },
      { title: 'গ-বিভাগ: সৃজনশীল প্রশ্ন (CQ)', kind: 'cq', count: 5, marksEach: 10, note: 'যেকোন ৫টি প্রশ্নের উত্তর দাও' },
    ],
  },
  {
    id: 'coaching_mcq_30',
    group: 'coaching',
    name: 'কোচিং সেন্টার — MCQ মডেল টেস্ট (৩০ নম্বর)',
    nameEn: 'Coaching — MCQ Model Test (30)',
    classRange: 'SSC / HSC',
    subject: 'যেকোনো বিষয়',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'question-paper',
    totalMarks: 30,
    duration: '৩০ মিনিট',
    columns: 2,
    headerTemplate: 'minimal',
    source: 'Bangladesh Coaching Centre OMR MCQ sheet',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'বহুনির্বাচনি অভীক্ষা (OMR শীটে উত্তর দাও)', kind: 'mcq', count: 30, marksEach: 1 },
    ],
    presetQuestions: [
      {
        id: 'pre_cm_sec',
        kind: 'section',
        text: 'বহুনির্বাচনি অভীক্ষা',
        subtitle: 'সকল প্রশ্নের উত্তর OMR উত্তরপত্রে ভরাট করো',
        marks: 0,
      },
      {
        id: 'pre_cm_1',
        kind: 'mcq',
        text: 'বাংলাদেশের জাতীয় ফল কোনটি?',
        marks: 1,
        options: ['আম', 'কাঁঠাল', 'লিচু', 'কলা'],
        answerIndex: 1,
        mcqCols: 4,
      },
      {
        id: 'pre_cm_2',
        kind: 'mcq',
        text: 'সৃজনশীল (CQ) প্রশ্নের অংশসমূহ হলো—',
        statements: ['জ্ঞানমূলক (১)', 'অনুধাবনমূলক (২)', 'প্রয়োগ ও উচ্চতর দক্ষতা (৩+৪)'],
        statementPrompt: 'নিচের কোনটি সঠিক?',
        marks: 1,
        options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'],
        answerIndex: 3,
        mcqCols: 4,
      },
      {
        id: 'pre_cm_3',
        kind: 'mcq',
        text: '$x + \\frac{1}{x} = 2$ হলে $x^2 + \\frac{1}{x^2}$ এর মান কত?',
        marks: 1,
        options: ['2', '4', '0', '6'],
        answerIndex: 0,
        mcqCols: 4,
      },
    ],
  },
  {
    id: 'coaching_cq_math_30',
    group: 'coaching',
    name: 'কোচিং — গণিত সৃজনশীল (CQ: ২+৪+৪)',
    nameEn: 'Coaching — Math CQ (2+4+4)',
    classRange: '৬ষ্ঠ–১০ম',
    subject: 'গণিত',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'question-paper',
    totalMarks: 30,
    duration: '১ ঘণ্টা ১৫ মিনিট',
    columns: 1,
    headerTemplate: 'boxed',
    source: 'Bangladesh Math 3-Part CQ standard',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'সৃজনশীল প্রশ্ন (উত্তর খাতায় লেখো)', kind: 'cq', count: 3, marksEach: 10, note: 'প্রতিটি প্রশ্নের মান ২+৪+৪ = ১০' },
    ],
  },
  {
    id: 'generic_mcq_cq',
    group: 'generic',
    name: 'সাধারণ কুইজ / ক্লাস টেস্ট (২০)',
    nameEn: 'Quick Class Test (20)',
    classRange: 'Any',
    subject: 'Any Subject',
    paperLang: 'bn',
    numberingStyle: 'bn',
    paperPurpose: 'question-paper',
    totalMarks: 20,
    duration: '৪০ মিনিট',
    columns: 1,
    headerTemplate: 'minimal',
    source: 'Generic template',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'খ-বিভাগ: সংক্ষিপ্ত প্রশ্ন', kind: 'short', count: 5, marksEach: 2 },
    ],
  },
];

export function buildQuestionsFromPattern(pattern: PaperPattern): PaperQuestion[] {
  if (pattern.presetQuestions && pattern.presetQuestions.length > 0) {
    return pattern.presetQuestions.map((q) => ({
      ...q,
      id: createId(q.kind === 'section' ? 'sec' : 'q'),
      subItems: q.subItems?.map((s) => ({ ...s, id: createId('si') })),
      parts: q.parts?.map((p) => ({ ...p, id: createId('p') })),
      drawings: q.drawings?.map((d) => ({ ...d, id: createId('dr') })),
      options: q.options ? [...q.options] : undefined,
      statements: q.statements ? [...q.statements] : undefined,
      gridCells: q.gridCells ? [...q.gridCells] : undefined,
      tableHeaders: q.tableHeaders ? [...q.tableHeaders] : undefined,
      tableRows: q.tableRows ? q.tableRows.map((r) => [...r]) : undefined,
    }));
  }

  const out: PaperQuestion[] = [];
  const cqLabels = getCQPartLabels(pattern.paperLang);

  for (const sec of pattern.sections) {
    if (sec.kind === 'group') {
      out.push({
        id: createId('q'),
        kind: 'group',
        text: sec.title,
        marks: sec.marksEach,
        subStyle: pattern.paperLang === 'bn' ? 'bn-paren' : pattern.paperLang === 'ar' ? 'ar-num' : 'en-paren',
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
        ],
      });
      continue;
    }

    if (sec.kind === 'passage') {
      out.push({
        id: createId('q'),
        kind: 'passage',
        text: sec.title,
        passageTitle: sec.title,
        passageBody: '',
        marks: 0,
      });
      continue;
    }

    if (sec.kind === 'table') {
      out.push({
        id: createId('q'),
        kind: 'table',
        text: sec.title,
        marks: sec.marksEach,
        tableHeaders: ['শ্রেণি ব্যাপ্তি', '৪০-৪৫', '৪৫-৫০', '৫০-৫৫', '৫৫-৬০'],
        tableRows: [['গণসংখ্যা', '৮', '১৫', '১৫', '১০']],
      });
      continue;
    }

    if (sec.kind === 'grid') {
      out.push({
        id: createId('q'),
        kind: 'grid',
        text: sec.title,
        marks: sec.marksEach,
        gridMode: 'empty',
        gridCols: 5,
        gridRows: 1,
      });
      continue;
    }

    if (sec.kind === 'drawing') {
      out.push({
        id: createId('q'),
        kind: 'drawing',
        text: sec.title,
        marks: sec.marksEach,
        drawings: [
          { id: createId('dr'), shape: 'flower', caption: 'চিত্রঃ ফুল' },
          { id: createId('dr'), shape: 'kite', caption: 'চিত্রঃ ঘুড়ি' },
        ],
      });
      continue;
    }

    out.push({
      id: createId('sec'),
      kind: 'section',
      text: sec.title,
      subtitle: sec.note ?? `${sec.count} × ${sec.marksEach} = ${sec.count * sec.marksEach}`,
      marks: 0,
    });

    for (let i = 0; i < sec.count; i++) {
      if (sec.kind === 'mcq') {
        out.push({
          id: createId('q'),
          kind: 'mcq',
          text:
            pattern.paperLang === 'bn'
              ? `প্রশ্ন ${i + 1}: এখানে প্রশ্ন লিখুন`
              : pattern.paperLang === 'ar'
              ? `السؤال ${i + 1}: اكتب نص السؤال هنا`
              : `Question ${i + 1}: Write your question here`,
          marks: sec.marksEach,
          options:
            pattern.paperLang === 'bn'
              ? ['বিকল্প ১', 'বিকল্প ২', 'বিকল্প ৩', 'বিকল্প ৪']
              : pattern.paperLang === 'ar'
              ? ['الخيار ١', 'الخيار ٢', 'الخيار ٣', 'الخيار ٤']
              : ['Option A', 'Option B', 'Option C', 'Option D'],
          answerIndex: 0,
          mcqCols: 2,
        });
      } else if (sec.kind === 'cq') {
        const baseMarks = sec.marksEach;
        const isMath = /(গণিত|math|geometry|algebra|জ্যামিতি|বীজগণিত|الرياضيات|حساب)/i.test(
          pattern.subject
        );
        const parts =
          isMath && baseMarks === 10
            ? [
                { id: createId('p'), label: cqLabels[0], text: '', marks: 2 },
                { id: createId('p'), label: cqLabels[1], text: '', marks: 4 },
                { id: createId('p'), label: cqLabels[2], text: '', marks: 4 },
              ]
            : (() => {
                const p1 = Math.max(1, Math.round(baseMarks * 0.1));
                const p2 = Math.max(1, Math.round(baseMarks * 0.2));
                const p3 = Math.max(1, Math.round(baseMarks * 0.3));
                const p4 = Math.max(1, baseMarks - p1 - p2 - p3);
                return [
                  { id: createId('p'), label: cqLabels[0], text: '', marks: p1 },
                  { id: createId('p'), label: cqLabels[1], text: '', marks: p2 },
                  { id: createId('p'), label: cqLabels[2], text: '', marks: p3 },
                  { id: createId('p'), label: cqLabels[3], text: '', marks: p4 },
                ];
              })();
        out.push({
          id: createId('q'),
          kind: 'cq',
          text:
            pattern.paperLang === 'bn'
              ? 'উদ্দীপকটি পড়ো এবং নিচের প্রশ্নগুলোর উত্তর দাও:'
              : pattern.paperLang === 'ar'
              ? 'اقرأ النص التالي ثم أجب عن الأسئلة:'
              : 'Read the stem below and answer the following questions:',
          marks: sec.marksEach,
          parts,
        });
      } else {
        out.push({
          id: createId('q'),
          kind: 'short',
          text:
            pattern.paperLang === 'bn'
              ? `সংক্ষিপ্ত প্রশ্ন ${i + 1}: এখানে প্রশ্ন লিখুন।`
              : pattern.paperLang === 'ar'
              ? `سؤال قصير ${i + 1}: اكتب السؤال هنا.`
              : `Short question ${i + 1}: Write your question here.`,
          marks: sec.marksEach,
          lines: 0,
          answerText: '',
        });
      }
    }
  }

  return out;
}

export function createSamplePaper(): QuestionPaper {
  return {
    id: 'paper_sample_madrasa',
    title: '৭ম শ্রেণি — সমাজ ও বিজ্ঞান (নমুনা)',
    schoolName: 'আত্-তালিমুন নববী আলিম মাদ্রাসা',
    schoolNameAlt: 'مدرسة التعليم النبوى العالم',
    schoolAddress: 'বহদ্দারহাট, চট্টগ্রাম',
    examTitle: '২য় সাময়িক পরীক্ষা’২৬',
    className: '৭ম শ্রেণি',
    subject: 'গণিত ও বিজ্ঞান',
    paperCode: 'ক-সেট',
    duration: '৩ ঘণ্টা',
    fullMarks: 30,
    dateText: '',
    instructions: '',
    patternId: 'pat_class_6_8_bn_cq',
    updatedAt: new Date().toISOString(),
    settings: {
      size: 'A4',
      marginMm: 12,
      fontSizePt: 10.5,
      headerTemplate: 'madrasa',
      columns: 2,
      columnScope: 'questions',
      twoUpLandscape: false,
      showStudentBox: false,
      showMarksBox: false,
      showRollBox: false,
      showDateBox: false,
      showLogo: true,
      showAnswerKeyPage: false,
      marksBrackets: false,
      paperLang: 'bn',
      numberingStyle: 'bn',
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    },
    questions: [
      {
        id: 'sec_1',
        kind: 'section',
        text: 'বহুনির্বাচনি অভীক্ষা',
        subtitle: 'সঠিক উত্তর খাতায় লেখো',
        marks: 0,
      },
      {
        id: 'q_1',
        kind: 'mcq',
        text: '$\\frac{45a^2}{9a^2}$ = কত?',
        marks: 1,
        options: ['5', '4', '9', '10'],
        answerIndex: 0,
        mcqCols: 4,
      },
      {
        id: 'q_2',
        kind: 'mcq',
        text: 'বুদ্ধিমান নাগরিক হতে হলে—',
        statements: ['পড়ালেখা করতে হবে', 'নিজস্ব লোকজনকে ভোট দিতে হবে', 'দেশের উন্নয়ন কাজ করতে হবে'],
        statementPrompt: 'নিচের কোনটি সঠিক?',
        marks: 1,
        options: ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii'],
        answerIndex: 1,
        mcqCols: 4,
      },
      {
        id: 'sec_2',
        kind: 'section',
        text: 'সংক্ষিপ্ত ও ছকভিত্তিক প্রশ্ন',
        subtitle: '',
        marks: 0,
      },
      {
        id: 'q_3',
        kind: 'group',
        text: 'শূন্যস্থান পূরণ কর:',
        choiceNote: '(যেকোন ৪টি)',
        marks: 8,
        subStyle: 'bn-paren',
        subCols: 1,
        subItems: [
          { id: 'si_1', text: 'বাঙালিদের মাতৃভাষা ছিল ..............।' },
          { id: 'si_2', text: 'আমরা সমাজেই .............. করি।' },
          { id: 'si_3', text: 'বৃত্তের ব্যাস ব্যাসার্ধের .............. গুণ।' },
          { id: 'si_4', text: 'মানুষ মাত্রই .............. জীব।' },
        ],
      },
      {
        id: 'q_4',
        kind: 'table',
        text: 'ডান-বাম মিলাও / সারণি দেখে উত্তর দাও:',
        marks: 10,
        tableHeaders: ['শ্রেণি ব্যাপ্তি', '৪০-৪৫', '৪৫-৫০', '৫০-৫৫', '৫৫-৬০'],
        tableRows: [['গণসংখ্যা', '৮', '১৫', '১৫', '১০']],
      },
      {
        id: 'q_5',
        kind: 'cq',
        text: 'একটি আয়তাকার বাগানের দৈর্ঘ্য ৫০ মি. এবং প্রস্থ ৩০ মি. এবং বাগানের ভিতরের চারিদিকে ৩ মি. চওড়া রাস্তা আছে।',
        marks: 10,
        parts: [
          { id: 'p_a', label: 'ক', text: 'বাগানের পরিসীমা নির্ণয় কর।', marks: 1 },
          { id: 'p_b', label: 'খ', text: 'রাস্তার ক্ষেত্রফল নির্ণয় কর।', marks: 2 },
          { id: 'p_c', label: 'গ', text: 'রাস্তা বাদে বাগানের পরিসীমায় বেড়া দিতে প্রতি মিটারে ২৫ টাকা হিসেবে মোট কত টাকা খরচ হবে?', marks: 3 },
          { id: 'p_d', label: 'ঘ', text: 'বাগানটিকে বর্গাকারে রূপান্তর করতে হলে দৈর্ঘ্য ও প্রস্থের কী পরিবর্তন করতে হবে?', marks: 4 },
        ],
      },
    ],
  };
}

export interface PaperLangDefaults {
  title: string;
  schoolName: string;
  schoolNameAlt: string;
  schoolAddress: string;
  examTitle: string;
  className: string;
  subject: string;
  paperCode: string;
  duration: string;
  instructions: string;
  numberingStyle: NumberingStyle;
  useLocalDigits: boolean;
}

export const PAPER_LANG_DEFAULTS: Record<PaperLang, PaperLangDefaults> = {
  bn: {
    title: 'নতুন প্রশ্নপত্র',
    schoolName: 'আত্-তালিমুন নববী আলিম মাদ্রাসা',
    schoolNameAlt: 'مدرسة التعليم النبوى العالم',
    schoolAddress: 'বহদ্দারহাট, চট্টগ্রাম',
    examTitle: '২য় সাময়িক পরীক্ষা’২৬',
    className: '৭ম শ্রেণি',
    subject: 'গণিত ও বিজ্ঞান',
    paperCode: 'ক-সেট',
    duration: '৩ ঘণ্টা',
    instructions: '',
    numberingStyle: 'bn',
    useLocalDigits: true,
  },
  en: {
    title: 'New Question Paper',
    schoolName: 'Ideal High School',
    schoolNameAlt: '',
    schoolAddress: '',
    examTitle: 'Half-Yearly Examination 2026',
    className: 'Class 6',
    subject: 'Mathematics',
    paperCode: 'Set A',
    duration: '2 hours 30 minutes',
    instructions: '',
    numberingStyle: 'en',
    useLocalDigits: false,
  },
  ar: {
    title: 'ورقة اختبار جديدة',
    schoolName: 'مدرسة التعليم النبوي العالم',
    schoolNameAlt: '',
    schoolAddress: '',
    examTitle: 'الامتحان الثاني 2026',
    className: 'الصف السادس',
    subject: 'اللغة العربية',
    paperCode: 'نموذج أ',
    duration: '2 ساعة 30 دقيقة',
    instructions: '',
    numberingStyle: 'ar',
    useLocalDigits: false,
  },
};

const EXTRA_KNOWN_DEFAULTS: Record<string, string[]> = {
  title: ['৭ম শ্রেণি — সমাজ ও বিজ্ঞান (নমুনা)'],
  duration: ['২ ঘণ্টা ৩০ মিনিট'],
  schoolNameAlt: ['مدرسة التعليم النبوى العالم', 'مدرسة التعليم النبوي العالم'],
};

function isDefaultOrEmpty(
  field: keyof Pick<
    PaperLangDefaults,
    | 'title'
    | 'schoolName'
    | 'schoolNameAlt'
    | 'schoolAddress'
    | 'examTitle'
    | 'className'
    | 'subject'
    | 'paperCode'
    | 'duration'
    | 'instructions'
  >,
  value: string | undefined
): boolean {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return true;
  const known = [
    PAPER_LANG_DEFAULTS.bn[field],
    PAPER_LANG_DEFAULTS.en[field],
    PAPER_LANG_DEFAULTS.ar[field],
    ...(EXTRA_KNOWN_DEFAULTS[field] ?? []),
  ].map((s) => s.trim());
  return known.includes(trimmed);
}

/**
 * Updates default paper metadata fields to match `nextLang` while preserving
 * genuinely custom user-typed values (unless `forceResetAll` is true).
 */
export function applyLanguageDefaults(
  paper: QuestionPaper,
  nextLang: PaperLang,
  forceResetAll = false
): QuestionPaper {
  const d = PAPER_LANG_DEFAULTS[nextLang];
  const pick = (
    field: keyof Pick<
      PaperLangDefaults,
      | 'title'
      | 'schoolName'
      | 'schoolNameAlt'
      | 'schoolAddress'
      | 'examTitle'
      | 'className'
      | 'subject'
      | 'paperCode'
      | 'duration'
      | 'instructions'
    >,
    current: string | undefined
  ) => (forceResetAll || isDefaultOrEmpty(field, current) ? d[field] : current ?? '');

  return {
    ...paper,
    title: pick('title', paper.title),
    schoolName: pick('schoolName', paper.schoolName),
    schoolNameAlt: pick('schoolNameAlt', paper.schoolNameAlt),
    schoolAddress: pick('schoolAddress', paper.schoolAddress),
    examTitle: pick('examTitle', paper.examTitle),
    className: pick('className', paper.className),
    subject: pick('subject', paper.subject),
    paperCode: pick('paperCode', paper.paperCode),
    duration: pick('duration', paper.duration),
    instructions: pick('instructions', paper.instructions),
    updatedAt: new Date().toISOString(),
    settings: {
      ...paper.settings,
      paperLang: nextLang,
      numberingStyle: d.numberingStyle,
      useLocalDigits: d.useLocalDigits,
    },
  };
}

/**
 * Creates a clean blank-questions starter paper in `lang` with localized defaults.
 * Pass `preserveId` when resetting the active paper so Undo stack restores cleanly.
 */
export function createFreshPaper(lang: PaperLang, preserveId?: string): QuestionPaper {
  const d = PAPER_LANG_DEFAULTS[lang];
  return {
    id: preserveId ?? createId('paper'),
    title: d.title,
    schoolName: d.schoolName,
    schoolNameAlt: d.schoolNameAlt,
    schoolAddress: d.schoolAddress,
    examTitle: d.examTitle,
    className: d.className,
    subject: d.subject,
    paperCode: d.paperCode,
    duration: d.duration,
    fullMarks: 50,
    dateText: '',
    instructions: d.instructions,
    aiGenerated: false,
    updatedAt: new Date().toISOString(),
    settings: {
      size: 'A4',
      marginMm: 12,
      fontSizePt: 10.5,
      headerTemplate: lang === 'bn' ? 'madrasa' : 'classic',
      columns: 1,
      columnScope: 'questions',
      twoUpLandscape: false,
      showStudentBox: false,
      showMarksBox: false,
      showRollBox: false,
      showDateBox: false,
      showLogo: true,
      showAnswerKeyPage: false,
      marksBrackets: false,
      paperLang: lang,
      numberingStyle: d.numberingStyle,
      useLocalDigits: d.useLocalDigits,
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    },
    questions: [],
  };
}

