import { PaperPattern, PaperQuestion, QuestionPaper } from '../types';
import { createId, getCQPartLabels } from '../utils/numbering';

export const BUILTIN_PATTERNS: PaperPattern[] = [
  // 9 school/madrasa sample patterns
  {
    id: 'pat_play',
    group: 'school',
    name: 'প্লে-গ্রুপ (লেখার অনুশীলন)',
    nameEn: 'Play Group (Writing)',
    classRange: 'Play',
    subject: 'Bangla / English / Maths',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 50,
    duration: '১ ঘণ্টা ৩০ মিনিট',
    columns: 1,
    headerTemplate: 'boxed',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বর্ণ ও সংখ্যা লেখা', kind: 'writing', count: 3, marksEach: 10, note: 'বক্সে দেখে লেখো' },
      { title: 'খ-বিভাগ: ফাঁকা ঘর পূরণ', kind: 'fill', count: 4, marksEach: 2.5 },
      { title: 'গ-বিভাগ: মৌখিক / সংক্ষিপ্ত উত্তর', kind: 'short', count: 2, marksEach: 5 },
    ],
  },
  {
    id: 'pat_class_1_2',
    group: 'school',
    name: '১ম–২য় শ্রেণি (প্রাথমিক)',
    nameEn: 'Class 1–2 Primary',
    classRange: 'Class 1–2',
    subject: 'Bangla / General',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 50,
    duration: '২ ঘণ্টা',
    columns: 1,
    headerTemplate: 'classic',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: '১। সঠিক উত্তরটি বেছে লেখো', kind: 'mcq', count: 5, marksEach: 2 },
      { title: '২। শূন্যস্থান পূরণ করো', kind: 'fill', count: 5, marksEach: 2 },
      { title: '৩। নিচের প্রশ্নগুলোর সংক্ষিপ্ত উত্তর দাও', kind: 'short', count: 4, marksEach: 5 },
      { title: '৪। হাতের লেখা ও বর্ণ অনুশীলন', kind: 'writing', count: 1, marksEach: 10 },
    ],
  },
  {
    id: 'pat_class_3_5',
    group: 'school',
    name: '৩য়–৫ম শ্রেণি (প্রাথমিক)',
    nameEn: 'Class 3–5 Primary',
    classRange: 'Class 3–5',
    subject: 'General Subject',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '২ ঘণ্টা ৩০ মিনিট',
    columns: 1,
    headerTemplate: 'classic',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন', kind: 'mcq', count: 10, marksEach: 2 },
      { title: 'খ-বিভাগ: শূন্যস্থান পূরণ', kind: 'fill', count: 10, marksEach: 2 },
      { title: 'গ-বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন', kind: 'short', count: 8, marksEach: 5 },
      { title: 'ঘ-বিভাগ: কাঠামোবদ্ধ প্রশ্ন', kind: 'cq', count: 2, marksEach: 10 },
    ],
  },
  {
    id: 'pat_class_6_8',
    group: 'school',
    name: '৬ষ্ঠ–৮ম শ্রেণি (MCQ + CQ)',
    nameEn: 'Class 6–8 (MCQ + CQ)',
    classRange: 'Class 6–8',
    subject: 'Bangla / Science / Social',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 100,
    duration: '৩ ঘণ্টা',
    columns: 2,
    headerTemplate: 'classic',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন (সকল প্রশ্নের উত্তর দাও)', kind: 'mcq', count: 10, marksEach: 3 },
      { title: 'খ-বিভাগ: সৃজনশীল প্রশ্ন', kind: 'cq', count: 5, marksEach: 10 },
      { title: 'গ-বিভাগ: সংক্ষিপ্ত উত্তর প্রশ্ন', kind: 'short', count: 4, marksEach: 5 },
    ],
  },
  {
    id: 'pat_maths',
    group: 'school',
    name: 'গণিত (সমীকরণসহ)',
    nameEn: 'Mathematics (LaTeX)',
    classRange: 'Class 6–10',
    subject: 'Mathematics',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 50,
    duration: '২ ঘণ্টা',
    columns: 2,
    headerTemplate: 'boxed',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'খ-বিভাগ: সংক্ষিপ্ত সমাধান', kind: 'short', count: 5, marksEach: 2 },
      { title: 'গ-বিভাগ: সৃজনশীল সমস্যা', kind: 'cq', count: 3, marksEach: 10 },
    ],
  },
  {
    id: 'pat_arabic_short',
    group: 'school',
    name: 'আরবি (সংক্ষিপ্ত মডেল)',
    nameEn: 'Arabic (Short)',
    classRange: 'Ebtedayee / Dakhil',
    subject: 'اللغة العربية',
    paperLang: 'ar',
    numberingStyle: 'ar',
    totalMarks: 50,
    duration: 'ساعتان',
    columns: 1,
    headerTemplate: 'classic',
    source: 'Madrasa sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'أولاً: اختر الإجابة الصحيحة', kind: 'mcq', count: 5, marksEach: 2 },
      { title: 'ثانياً: املأ الفراغ بالكلمة المناسبة', kind: 'fill', count: 5, marksEach: 2 },
      { title: 'ثالثاً: أجب عن الأسئلة الآتية', kind: 'short', count: 6, marksEach: 5 },
    ],
  },
  {
    id: 'pat_arabic_full',
    group: 'school',
    name: 'আরবি (পূর্ণাঙ্গ ১০০ নম্বর)',
    nameEn: 'Arabic Full (100 Marks)',
    classRange: 'Dakhil / Alim',
    subject: 'اللغة العربية',
    paperLang: 'ar',
    numberingStyle: 'ar',
    totalMarks: 100,
    duration: '٣ ساعات',
    columns: 2,
    headerTemplate: 'boxed',
    source: 'Madrasa sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'القسم الأول: اختر الإجابة الصحيحة', kind: 'mcq', count: 10, marksEach: 2 },
      { title: 'القسم الثاني: املأ الفراغات', kind: 'fill', count: 10, marksEach: 2 },
      { title: 'القسم الثالث: الأسئلة القصيرة والقواعد', kind: 'short', count: 6, marksEach: 5 },
      { title: 'القسم الرابع: الترجمة والإنشاء', kind: 'cq', count: 3, marksEach: 10 },
    ],
  },
  {
    id: 'pat_islamic',
    group: 'school',
    name: 'ইসলাম ও নৈতিক শিক্ষা / আকাইদ',
    nameEn: 'Islamic Studies / Aqaid',
    classRange: 'Class 3–8',
    subject: 'ইসলাম ও নৈতিক শিক্ষা',
    paperLang: 'bn',
    numberingStyle: 'bn',
    totalMarks: 50,
    duration: '২ ঘণ্টা',
    columns: 1,
    headerTemplate: 'classic',
    source: 'School / Madrasa sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: সঠিক উত্তর নির্বাচন', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'খ-বিভাগ: শূন্যস্থান পূরণ', kind: 'fill', count: 5, marksEach: 2 },
      { title: 'গ-বিভাগ: সংক্ষিপ্ত প্রশ্ন', kind: 'short', count: 5, marksEach: 2 },
      { title: 'ঘ-বিভাগ: বর্ণনামূলক / সৃজনশীল', kind: 'cq', count: 2, marksEach: 10 },
    ],
  },
  {
    id: 'pat_english',
    group: 'school',
    name: 'English (Grammar & Reading)',
    nameEn: 'English (Grammar & Reading)',
    classRange: 'Class 6–10',
    subject: 'English',
    paperLang: 'en',
    numberingStyle: 'en',
    totalMarks: 50,
    duration: '2 Hours',
    columns: 1,
    headerTemplate: 'minimal',
    source: 'School sample',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'Section A: Choose the correct answer', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'Section B: Fill in the blanks with suitable words', kind: 'fill', count: 10, marksEach: 1 },
      { title: 'Section C: Answer the following short questions', kind: 'short', count: 5, marksEach: 2 },
      { title: 'Section D: Creative / Composition', kind: 'cq', count: 2, marksEach: 10 },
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
    source: 'Madrasah Board scholarship frame (paper totals)',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'ক-বিভাগ: বহুনির্বাচনি', kind: 'mcq', count: 10, marksEach: 2 },
      { title: 'খ-বিভাগ: শূন্যস্থান ও সংক্ষিপ্ত', kind: 'short', count: 10, marksEach: 4 },
      { title: 'গ-বিভাগ: রচনামূলক / কাঠামোবদ্ধ', kind: 'cq', count: 4, marksEach: 10 },
    ],
  },
  {
    id: 'board_nctb_eng_6_7',
    group: 'board',
    name: 'NCTB ৬ষ্ঠ–৭ম ইংরেজি ১ম পত্র (৮০)',
    nameEn: 'NCTB Class 6–7 English 1st (80)',
    classRange: 'Class 6–7',
    subject: 'English 1st Paper',
    paperLang: 'en',
    numberingStyle: 'en',
    totalMarks: 80,
    duration: '3 Hours',
    columns: 1,
    headerTemplate: 'classic',
    source: 'NCTB revised English 1st paper frame (80 marks)',
    lastChecked: '2026-12-26',
    sections: [
      { title: 'Part A: Reading (MCQ & Short Questions)', kind: 'mcq', count: 10, marksEach: 1 },
      { title: 'Short Questions from the text', kind: 'short', count: 5, marksEach: 2 },
      { title: 'Fill in the blanks (Cloze test)', kind: 'fill', count: 10, marksEach: 1 },
      { title: 'Part B: Guided Writing & Tasks', kind: 'cq', count: 5, marksEach: 10 },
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
    id: 'generic_mcq_cq',
    group: 'generic',
    name: 'সাধারণ কুইজ / ক্লাস টেস্ট (২০)',
    nameEn: 'Quick Class Test (20)',
    classRange: 'Any',
    subject: 'Any Subject',
    paperLang: 'bn',
    numberingStyle: 'bn',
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
  const out: PaperQuestion[] = [];
  const cqLabels = getCQPartLabels(pattern.paperLang);

  for (const sec of pattern.sections) {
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
        const p1 = Math.max(1, Math.round(baseMarks * 0.1));
        const p2 = Math.max(1, Math.round(baseMarks * 0.2));
        const p3 = Math.max(1, Math.round(baseMarks * 0.3));
        const p4 = Math.max(1, baseMarks - p1 - p2 - p3);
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
          parts: [
            { id: createId('p'), label: cqLabels[0], text: '', marks: p1 },
            { id: createId('p'), label: cqLabels[1], text: '', marks: p2 },
            { id: createId('p'), label: cqLabels[2], text: '', marks: p3 },
            { id: createId('p'), label: cqLabels[3], text: '', marks: p4 },
          ],
        });
      } else if (sec.kind === 'fill') {
        out.push({
          id: createId('q'),
          kind: 'fill',
          text:
            pattern.paperLang === 'bn'
              ? 'বাক্যের সঠিক উত্তর ____ হবে।'
              : pattern.paperLang === 'ar'
              ? 'الإجابة الصحيحة هي ____.'
              : 'The correct word for the blank is ____.',
          marks: sec.marksEach,
          answerText: '',
        });
      } else if (sec.kind === 'writing') {
        out.push({
          id: createId('q'),
          kind: 'writing',
          text:
            pattern.paperLang === 'bn'
              ? 'নিচের ঘরগুলোতে দেখে লেখো:'
              : pattern.paperLang === 'ar'
              ? 'اكتب في المربعات التالية:'
              : 'Trace and write in the boxes below:',
          marks: sec.marksEach,
          traceText: pattern.paperLang === 'bn' ? 'অ আ ই ঈ' : pattern.paperLang === 'ar' ? 'أ ب ت ث' : 'A B C D',
          boxCount: 6,
          boxRows: 2,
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
          lines: 2,
          answerText: '',
        });
      }
    }
  }

  return out;
}

export function createSamplePaper(): QuestionPaper {
  return {
    id: 'paper_sample_bn',
    title: '৬ষ্ঠ শ্রেণি — গণিত অর্ধবার্ষিক পরীক্ষা',
    schoolName: 'আদর্শ মাধ্যমিক বিদ্যালয়',
    schoolAddress: 'ধানমন্ডি, ঢাকা-১২০৫',
    examTitle: 'অর্ধবার্ষিক পরীক্ষা — ২০২৬',
    className: '৬ষ্ঠ',
    subject: 'গণিত',
    paperCode: 'ক-সেট',
    duration: '২ ঘণ্টা ৩০ মিনিট',
    fullMarks: 30,
    dateText: '২৬ ডিসেম্বর ২০২৬',
    instructions: 'সকল প্রশ্নের উত্তর দাও। ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।',
    patternId: 'pat_maths',
    updatedAt: new Date().toISOString(),
    settings: {
      size: 'A4',
      marginMm: 14,
      fontSizePt: 11,
      headerTemplate: 'classic',
      columns: 2,
      columnScope: 'questions',
      showStudentBox: true,
      showMarksBox: true,
      showRollBox: true,
      showDateBox: true,
      showLogo: true,
      showAnswerKeyPage: true,
      paperLang: 'bn',
      numberingStyle: 'bn',
    },
    questions: [
      {
        id: 'sec_1',
        kind: 'section',
        text: 'ক-বিভাগ: বহুনির্বাচনি প্রশ্ন',
        subtitle: 'সঠিক উত্তরটি খাতায় লেখো (৫ × ২ = ১০)',
        marks: 0,
      },
      {
        id: 'q_1',
        kind: 'mcq',
        text: 'নিচের কোন ভগ্নাংশটি $\\frac{2}{3}$ এর সমতুল্য?',
        marks: 2,
        options: ['$\\frac{4}{9}$', '$\\frac{6}{9}$', '$\\frac{4}{5}$', '$\\frac{3}{6}$'],
        answerIndex: 1,
        mcqCols: 2,
        topic: 'ভগ্নাংশ',
      },
      {
        id: 'q_2',
        kind: 'mcq',
        text: '$\\sqrt{144} + 3^2$ এর মান কত?',
        marks: 2,
        options: ['১৫', '২১', '২৪', '২৭'],
        answerIndex: 1,
        mcqCols: 4,
        topic: 'বর্গমূল ও সূচক',
      },
      {
        id: 'q_3',
        kind: 'mcq',
        text: 'একটি ত্রিভুজের তিন কোণের সমষ্টি কত ডিগ্রি?',
        marks: 2,
        options: ['$90^\\circ$', '$120^\\circ$', '$180^\\circ$', '$360^\\circ$'],
        answerIndex: 2,
        mcqCols: 4,
        topic: 'জ্যামিতি',
      },
      {
        id: 'q_4',
        kind: 'mcq',
        text: '$2x + 5 = 17$ হলে, $x$ এর মান কত?',
        marks: 2,
        options: ['৪', '৫', '৬', '৭'],
        answerIndex: 2,
        mcqCols: 4,
        topic: 'বীজগণিত',
      },
      {
        id: 'q_5',
        kind: 'mcq',
        text: 'সবচেয়ে ছোট মৌলিক সংখ্যা কোনটি?',
        marks: 2,
        options: ['০', '১', '২', '৩'],
        answerIndex: 2,
        mcqCols: 4,
        topic: 'সংখ্যা তত্ত্ব',
      },
      {
        id: 'sec_2',
        kind: 'section',
        text: 'খ-বিভাগ: শূন্যস্থান পূরণ ও সংক্ষিপ্ত প্রশ্ন',
        subtitle: 'সকল প্রশ্নের উত্তর দাও',
        marks: 0,
      },
      {
        id: 'q_6',
        kind: 'fill',
        text: 'বৃত্তের ব্যাস ব্যাসার্ধের ____ গুণ।',
        marks: 2,
        answerText: 'দ্বিগুণ / ২',
        topic: 'জ্যামিতি',
      },
      {
        id: 'q_7',
        kind: 'short',
        text: 'সরল করো: $\\frac{3}{4} + \\frac{5}{6} - \\frac{1}{2}$',
        marks: 4,
        lines: 2,
        answerText: '$\\frac{13}{12} = 1\\frac{1}{12}$',
        topic: 'ভগ্নাংশ',
      },
      {
        id: 'q_8',
        kind: 'short',
        text: 'একটি আয়তক্ষেত্রের দৈর্ঘ্য $12$ সে.মি. এবং প্রস্থ $7$ সে.মি. হলে এর পরিসীমা ও ক্ষেত্রফল নির্ণয় করো।',
        marks: 4,
        lines: 2,
        answerText: 'পরিসীমা ৩৮ সে.মি., ক্ষেত্রফল ৮৪ বর্গ সে.মি.',
        topic: 'পরিমাপ',
      },
      {
        id: 'sec_3',
        kind: 'section',
        text: 'গ-বিভাগ: সৃজনশীল প্রশ্ন',
        subtitle: 'উদ্দীপকটি পড়ে নিচের প্রশ্নগুলোর উত্তর দাও',
        marks: 0,
      },
      {
        id: 'q_9',
        kind: 'cq',
        text: 'একটি শ্রেণিতে ৬০ জন শিক্ষার্থী আছে। এর মধ্যে $\\frac{3}{5}$ অংশ ছাত্র এবং বাকিরা ছাত্রী। বার্ষিক ক্রীড়া প্রতিযোগিতায় ছাত্রদের $\\frac{1}{3}$ অংশ অংশগ্রহণ করল।',
        marks: 10,
        topic: 'ভগ্নাংশের প্রয়োগ',
        parts: [
          { id: 'p_a', label: 'ক', text: 'শ্রেণিতে কতজন ছাত্র আছে?', marks: 2 },
          { id: 'p_b', label: 'খ', text: 'কতজন ছাত্রী এবং কতজন ছাত্র ক্রীড়া প্রতিযোগিতায় অংশগ্রহণ করেছে?', marks: 4 },
          { id: 'p_c', label: 'গ', text: 'মোট শিক্ষার্থীর কত অংশ প্রতিযোগিতায় অংশগ্রহণ করেনি, নির্ণয় করো।', marks: 4 },
        ],
      },
    ],
  };
}
