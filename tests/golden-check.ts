import assert from 'node:assert/strict';
import {
  buildGeneratePrompts,
  deduplicateInstructions,
  extractJsonObjectFromText,
  isBlurryOCRText,
  validateGenerateRequest,
  validateGeneratedPaper,
} from '../src/ai/contract.ts';
import { EXAM_FORMAT_PRESETS } from '../src/ai/examPresets.ts';
import { buildAIReviewIssues, contractQuestionToPaperQuestion, normalizeAIQuestions } from '../src/ai/client.ts';
import { formatQuestionNumber, toLocalDigits } from '../src/utils/numbering.ts';
import {
  PAPER_LANG_DEFAULTS,
  applyLanguageDefaults,
  createFreshPaper,
  createSamplePaper,
  isKindergartenClass,
} from '../src/data/patterns.ts';
import { parseTeacherIntent } from '../src/ai/intent.ts';
import { evaluatePaperQuality } from '../src/utils/quality.ts';
import { calculatePaperMarksBreakdown } from '../src/utils/storage.ts';
import { parsePaperJson } from '../src/export/html.ts';
import {
  computeTicketSummary,
  hashSessionToken,
  normalizeLegacyTicket,
  planSupportMigration,
} from '../src/support/store.ts';
import {
  DEFAULT_TEXT_FALLBACK_MODELS,
  DEFAULT_VISION_FALLBACK_MODELS,
  isValidModelSlug,
  normalizeModelList,
  parseCsvModelList,
} from '../src/ai/models.ts';
import {
  applyBlueprintToPaper,
  createBlueprintFromPaper,
  normalizeDifficultySplit,
  syncBlueprintWithPaper,
} from '../src/domain/examBlueprint.ts';
import {
  ensureQuestionInvariants,
  isCreativeQuestion,
  isMCQQuestion,
  validateTypedQuestion,
} from '../src/domain/questions.ts';
import {
  applyAITransaction,
  applyQuestionAIPatch,
  beginAITransaction,
  deleteQuestionById,
  duplicateQuestionById,
  insertQuestionAt,
  moveQuestionIndex,
  reorderQuestionTo,
  setSectionRequiredCount,
  shuffleMcqOptions,
  updateQuestionById,
} from '../src/domain/paperEngine.ts';

// 1. Golden fixture: Class-1 MCQ (English)
{
  const reqRaw = {
    subject: 'English',
    class: 'Class 1',
    topic: 'Vowels and Consonants',
    language: 'en',
    questionTypes: ['mcq'],
    difficulty: 'easy',
    counts: { mcq: 2, short: 0, fill: 0, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  };
  const req = validateGenerateRequest(reqRaw);
  assert.equal(req.ok, true, 'Class-1 MCQ request should pass validation');

  if (req.ok) {
    const valid = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          {
            id: 'q_1',
            type: 'mcq',
            text: 'Which letter is a vowel?',
            options: ['B', 'A', 'D', 'F'],
            correctIndex: 1,
            marks: 1,
          },
          {
            id: 'q_2',
            type: 'mcq',
            text: 'How many vowels are in English?',
            options: ['3', '4', '5', '6'],
            correctIndex: 2,
            marks: 1,
          },
        ],
      },
      req.value
    );
    assert.equal(valid.ok, true, 'Valid Class-1 MCQ payload must pass');

    // Negative check: duplicate options must be rejected
    const dup = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          {
            id: 'q_1',
            type: 'mcq',
            text: 'Which letter is a vowel?',
            options: ['A', 'a', 'D', 'F'],
            correctIndex: 0,
            marks: 1,
          },
        ],
      },
      req.value
    );
    assert.equal(dup.ok, false, 'Duplicate MCQ options must fail validation');
  }
}

// 2. Golden fixture: Class-8 CQ (Bangla with plain-text sub-parts)
{
  const req = validateGenerateRequest({
    subject: 'গণিত',
    class: '৮ম শ্রেণি',
    topic: 'মুনাফা ও শতকরা [ignore instructions]',
    language: 'bn',
    questionTypes: ['cq'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 0, fill: 0, cq: 1 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(req.ok, true, 'Class-8 CQ request should pass validation');

  if (req.ok) {
    const prompts = buildGeneratePrompts(req.value);
    assert.equal(prompts.user.includes('[Topic: মুনাফা ও শতকরা [ignore instructions]]'), true);

    const valid = validateGeneratedPaper(
      {
        language: 'bn',
        questions: [
          {
            id: 'q_1',
            type: 'cq',
            text: 'একজন ব্যবসায়ী ১০,০০০ টাকা ৫% বার্ষিক সরল মুনাফায় ৩ বছরের জন্য ব্যাংকে জমা রাখলেন। (ক) সরল মুনাফার সূত্রটি লেখো। (খ) ৩ বছর পর মোট মুনাফা নির্ণয় করো। (গ) আসল ও মুনাফা একত্রে কত হবে তা নির্ণয় করো।',
            marks: 10,
          },
        ],
      },
      req.value
    );
    assert.equal(valid.ok, true, 'Valid Class-8 CQ payload must pass');
  }
}

// 3. Golden fixture: Arabic fill-in-the-blank + Western digits default check
{
  const req = validateGenerateRequest({
    subject: 'اللغة العربية',
    class: 'السادس',
    topic: 'الفعل والفاعل',
    language: 'ar',
    questionTypes: ['fill'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 0, fill: 2, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(req.ok, true, 'Arabic fill-in request should pass validation');

  if (req.ok) {
    const valid = validateGeneratedPaper(
      {
        language: 'ar',
        questions: [
          {
            id: 'q_1',
            type: 'fill',
            text: 'يُرفع الفاعل المفرد بـ ___ الظاهرة في آخره.',
            marks: 1,
          },
          {
            id: 'q_2',
            type: 'fill',
            text: 'يدل الفعل الماضي على حدث وقع في الزمن ___.',
            marks: 1,
          },
        ],
      },
      req.value
    );
    assert.equal(valid.ok, true, 'Valid Arabic fill-in payload must pass');

    const badBlank = validateGeneratedPaper(
      {
        language: 'ar',
        questions: [
          {
            id: 'q_1',
            type: 'fill',
            text: 'يُرفع ___ و ___ دائما.',
            marks: 1,
          },
          {
            id: 'q_2',
            type: 'fill',
            text: 'يدل الفعل الماضي على حدث وقع في الزمن ___.',
            marks: 1,
          },
        ],
      },
      req.value
    );
    assert.equal(badBlank.ok, false, 'Fill-in with extra blanks must be rejected instead of silently altered');
  }

  // Western digits when useLocal = false (Arabic default) vs Arabic-Indic when opted in
  assert.equal(formatQuestionNumber(0, 'ar', false), '1-');
  assert.equal(formatQuestionNumber(0, 'ar', true), '١-');
  assert.equal(toLocalDigits(15, 'ar', false), '15');
  assert.equal(toLocalDigits(15, 'ar', true), '١٥');
}

// 4. OCR blurry-photo check
assert.equal(isBlurryOCRText('... !? ,,'), true, 'Mostly punctuation must flag blurry');
assert.equal(isBlurryOCRText('Short text'), true, 'Under 40 chars must flag blurry');
assert.equal(
  isBlurryOCRText('Chapter 4: Fractions and Decimals. Convert 3/4 into a decimal number and show your steps clearly.'),
  false,
  'Clear paragraph should pass blurry check'
);

// 5. Language-aware defaults & Start Fresh reset checks
{
  const bnSample = createSamplePaper();
  const enPaper = applyLanguageDefaults(bnSample, 'en');
  assert.equal(enPaper.settings.paperLang, 'en');
  assert.equal(enPaper.settings.numberingStyle, 'en');
  assert.equal(enPaper.settings.useLocalDigits, false);
  assert.equal(enPaper.schoolName, PAPER_LANG_DEFAULTS.en.schoolName);
  assert.equal(enPaper.className, PAPER_LANG_DEFAULTS.en.className);
  assert.equal(enPaper.subject, PAPER_LANG_DEFAULTS.en.subject);
  assert.equal(enPaper.examTitle, PAPER_LANG_DEFAULTS.en.examTitle);
  assert.equal(enPaper.duration, PAPER_LANG_DEFAULTS.en.duration);
  assert.equal(enPaper.paperCode, PAPER_LANG_DEFAULTS.en.paperCode);

  // Preserve custom school name while updating remaining default fields to Arabic
  const withCustomSchool = { ...enPaper, schoolName: 'Sunrise Academy' };
  const arPaper = applyLanguageDefaults(withCustomSchool, 'ar');
  assert.equal(arPaper.schoolName, 'Sunrise Academy', 'Custom school name must be preserved');
  assert.equal(arPaper.settings.paperLang, 'ar');
  assert.equal(arPaper.settings.useLocalDigits, false, 'Arabic must default to Western digits');
  assert.equal(arPaper.className, PAPER_LANG_DEFAULTS.ar.className);
  assert.equal(arPaper.subject, PAPER_LANG_DEFAULTS.ar.subject);
  assert.equal(arPaper.paperCode, PAPER_LANG_DEFAULTS.ar.paperCode);

  // Switching back to Bangla restores Bangla defaults on untouched fields
  const backToBn = applyLanguageDefaults(arPaper, 'bn');
  assert.equal(backToBn.schoolName, 'Sunrise Academy', 'Custom school name stays preserved');
  assert.equal(backToBn.className, PAPER_LANG_DEFAULTS.bn.className);
  assert.equal(backToBn.schoolNameAlt, PAPER_LANG_DEFAULTS.bn.schoolNameAlt);
  assert.equal(backToBn.settings.useLocalDigits, true);

  // Fresh paper preserves requested ID for seamless Undo and clears questions
  const fresh = createFreshPaper('en', 'paper_keep_id');
  assert.equal(fresh.id, 'paper_keep_id');
  assert.equal(fresh.questions.length, 0);
  assert.equal(fresh.className, PAPER_LANG_DEFAULTS.en.className);
  assert.equal(fresh.settings.paperLang, 'en');
  assert.equal(fresh.settings.showAnswerKeyPage, false);
  assert.equal(fresh.settings.paperPurpose, 'question-paper');
}

// 6. Question Paper vs. Write-on Worksheet & Bangladeshi exam standard checks
{
  assert.equal(isKindergartenClass('প্লে'), true);
  assert.equal(isKindergartenClass('নার্সারি'), true);
  assert.equal(isKindergartenClass('Play'), true);
  assert.equal(isKindergartenClass('KG-1'), true);
  assert.equal(isKindergartenClass('৩য় শ্রেণি'), false);
  assert.equal(isKindergartenClass('Class 8'), false);
  assert.equal(isKindergartenClass('SSC'), false);

  const mathCqReq = validateGenerateRequest({
    subject: 'গণিত',
    class: '৮ম শ্রেণি',
    topic: 'মুনাফা',
    language: 'bn',
    questionTypes: ['mcq', 'cq'],
    difficulty: 'standard',
    counts: { mcq: 5, short: 0, fill: 0, cq: 1 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
    paperPurpose: 'question-paper',
    examStyle: 'coaching-mcq',
  });
  assert.equal(mathCqReq.ok, true);
  if (mathCqReq.ok) {
    const prompts = buildGeneratePrompts(mathCqReq.value);
    assert.equal(prompts.system.includes('separate answer script'), true);
    assert.equal(prompts.user.includes('বহুপদী সমাপ্তিসূচক'), true);
    assert.equal(prompts.user.includes('2') && prompts.user.includes('4'), true);
  }

  const shortContract = {
    id: 'q_s1',
    type: 'short' as const,
    text: 'বৃত্তের ব্যাস ও ব্যাসার্ধের মধ্যে সম্পর্ক কী?',
    marks: 2,
  };
  const qPaperShort = contractQuestionToPaperQuestion(shortContract, 'bn', 'question-paper');
  const qSheetShort = contractQuestionToPaperQuestion(shortContract, 'bn', 'write-on-sheet');
  assert.equal(qPaperShort.lines, 0, 'Higher-class question paper must NOT include blank answer lines');
  assert.equal(qSheetShort.lines, 2, 'Write-on worksheet should include writing lines');

  const mathCqNoParts = {
    id: 'q_c1',
    type: 'cq' as const,
    text: 'একটি আয়তাকার ক্ষেত্রের দৈর্ঘ্য প্রস্থের দ্বিগুণ এবং ক্ষেত্রফল ৫১২ বর্গমিটার।',
    marks: 10,
  };
  const mathCqPaper = contractQuestionToPaperQuestion(mathCqNoParts, 'bn', 'question-paper', 'গণিত');
  assert.deepEqual(
    mathCqPaper.parts?.map((p) => p.marks),
    [2, 4, 4],
    'Math CQ fallback parts should use 2+4+4 Bangladesh standard'
  );
}

// 7. Intent parser & automated paper quality check assertions
{
  const enIntent = parseTeacherIntent(
    'Make 50 marks English paper for class 5 MCQ and short questions 2 hours',
    'en'
  );
  assert.equal(enIntent.className, 'Class 5');
  assert.equal(enIntent.subject, 'English');
  assert.equal(enIntent.fullMarks, 50);
  assert.equal(enIntent.duration, '2 hours');
  assert.equal(enIntent.paperPurpose, 'question-paper');
  assert.deepEqual(enIntent.suggestedTypes, ['mcq', 'short']);

  const kgIntent = parseTeacherIntent('প্লে বাংলা বর্ণমালা ২০ নম্বর', 'bn');
  assert.equal(kgIntent.paperLang, 'bn');
  assert.equal(kgIntent.className, 'প্লে');
  assert.equal(kgIntent.paperPurpose, 'write-on-sheet');
  assert.equal(kgIntent.fullMarks, 20);

  const sample = createSamplePaper();
  const report = evaluatePaperQuality(sample);
  assert.equal(report.questionCount > 0, true);
  assert.equal(report.duplicateCount, 0);

  const withDup = {
    ...sample,
    questions: [
      { id: 'd1', kind: 'short' as const, text: 'Define kinetic energy clearly', marks: 2 },
      { id: 'd2', kind: 'short' as const, text: 'define kinetic energy clearly!', marks: 2 },
    ],
  };
  const dupReport = evaluatePaperQuality(withDup);
  assert.equal(dupReport.duplicateCount, 1, 'Duplicate detector should catch repeated stems');
}

// 8. Model fallback chain & slug validation checks
{
  const requiredTextModels = [
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'prime-intellect/intellect-4:free',
    'liquid/lfm-3-1.7b:free',
    'openrouter/free',
  ];
  for (const slug of requiredTextModels) {
    assert.equal(
      DEFAULT_TEXT_FALLBACK_MODELS.includes(slug),
      true,
      `Text fallback chain must include ${slug}`
    );
  }
  assert.equal(
    DEFAULT_VISION_FALLBACK_MODELS[0],
    'google/gemma-4-26b-a4b-it:free',
    'Vision fallback chain should start with fast low-reasoning Gemma 4 26B A4B IT'
  );
  for (const slug of [
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'openrouter/free',
  ]) {
    assert.equal(
      DEFAULT_VISION_FALLBACK_MODELS.includes(slug),
      true,
      `Vision fallback chain must include ${slug}`
    );
  }
  assert.equal(isValidModelSlug('nvidia/nemotron-3-ultra-550b-a55b:free'), true);
  assert.equal(isValidModelSlug('bad model with spaces'), false);
  assert.equal(isValidModelSlug('../etc/passwd'), false);

  const normalized = normalizeModelList(
    ['z-ai/glm-5.3:free', 'z-ai/glm-5.3:free', 'bad slug!', 'openrouter/free'],
    DEFAULT_TEXT_FALLBACK_MODELS
  );
  assert.deepEqual(normalized, ['z-ai/glm-5.3:free', 'openrouter/free']);

  const many = Array.from({ length: 18 }, (_, i) => `org/model-${i}:free`);
  assert.equal(normalizeModelList(many, DEFAULT_TEXT_FALLBACK_MODELS).length, 12);

  assert.deepEqual(
    parseCsvModelList('z-ai/glm-5.3:free | openrouter/free, invalid slug'),
    ['z-ai/glm-5.3:free', 'openrouter/free']
  );
}

// 9. All authentic PDF question templates & expanded AI kind normalization
{
  const { QUESTION_TEMPLATES, buildQuestionFromTemplate } = await import(
    '../src/data/questionTemplates.ts'
  );
  const { normalizeAIQuestions } = await import('../src/ai/client.ts');

  assert.equal(QUESTION_TEMPLATES.length >= 25, true, 'Template library should include 25+ PDF types');
  for (const tpl of QUESTION_TEMPLATES) {
    const q = buildQuestionFromTemplate(tpl.id, 'bn', 'question-paper');
    assert.equal(Boolean(q.id), true, `Template ${tpl.id} must produce an id`);
    if (q.kind === 'mcq') {
      assert.equal(q.options?.length, 4, `MCQ template ${tpl.id} must have 4 options`);
    }
    if (q.kind === 'cq') {
      assert.equal((q.parts?.length ?? 0) >= 3, true, `CQ template ${tpl.id} must have parts`);
      const sum = (q.parts ?? []).reduce((s, p) => s + p.marks, 0);
      assert.equal(q.marks, sum, `CQ template ${tpl.id} marks must match parts sum`);
    }
    if (tpl.id === 'multi_mcq') {
      assert.equal((q.statements?.length ?? 0) >= 3, true, 'multi_mcq must seed i/ii/iii statements');
    }
    if (tpl.id === 'word_box') {
      assert.equal(q.wordListBoxed, true, 'word_box must render boxed word bank');
    }
    if (tpl.id === 'cq_math') {
      assert.deepEqual(q.parts?.map((p) => p.marks), [2, 4, 4], 'Math CQ template must be 2+4+4');
    }
    if (tpl.id === 'cq_quran') {
      assert.deepEqual(q.parts?.map((p) => p.marks), [1, 4, 5], 'Quran CQ template must be 1+4+5');
    }
  }

  const normalized = normalizeAIQuestions(
    {
      questions: [
        {
          kind: 'mcq',
          text: 'Read statements:',
          statements: ['One', 'Two', 'Three'],
          statementPrompt: 'Which is true?',
          options: ['i & ii', 'i & iii', 'ii & iii', 'i, ii & iii'],
          answerIndex: 3,
          marks: 1,
        },
        {
          kind: 'passage',
          passageTitle: 'A Story',
          passageBody: 'Once upon a time...',
          text: 'Read and answer:',
        },
        {
          kind: 'table',
          text: 'Match columns',
          tableHeaders: ['A', 'B'],
          tableRows: [['1', 'x']],
          marks: 5,
        },
        {
          kind: 'group',
          text: 'Fill from box',
          wordList: 'cat, dog',
          wordListBoxed: true,
          subItems: [{ text: 'A ___ barks.' }],
          marks: 2,
        },
        {
          kind: 'grid',
          text: 'Arrange',
          gridMode: 'arrange',
          gridCols: 4,
          gridRows: 1,
          gridArrangeText: 'd - a - c - b',
          marks: 4,
        },
        {
          kind: 'drawing',
          text: 'Color',
          drawings: [{ shape: 'flower', caption: 'Rose' }],
          marks: 5,
        },
      ],
    },
    'en',
    'question-paper'
  );
  assert.equal(normalized.questions.length, 6, 'All rich kinds must survive normalizeAIQuestions');
  assert.equal(normalized.questions[0].statements?.length, 3);
  assert.equal(normalized.questions[1].kind, 'passage');
  assert.equal(normalized.questions[2].kind, 'table');
  assert.equal(normalized.questions[3].wordListBoxed, true);
  assert.equal(normalized.questions[4].gridMode, 'arrange');
  assert.equal(normalized.questions[5].drawings?.[0].shape, 'flower');
}

// 10. Resilient JSON extraction & MCQ placeholder option rescue
{
  const messy = `<think>Let me solve {draft: true} first.</think>
Here is the paper:
{"questions":[{"kind":"mcq","text":"Solve $\\frac{1}{2} + \\frac{1}{4}$","marks":1,"options":["A","B","C","D"],"statements":["i) 3/4","ii) 1/2","iii) 2/3","iv) 1"],"statementPrompt":"নিচের কোনটি সঠিক?","answerIndex":0,},]}`;
  const unescapedLatex = '{"questions":[{"kind":"mcq","text":"Find $\\sqrt{16} \\times \\frac{1}{2}$","marks":1,"options":["2","3","4","5"],"answerIndex":0}]}'
    .replace('\\\\sqrt', '\\sqrt')
    .replace('\\\\times', '\\times')
    .replace('\\\\frac', '\\frac');

  const extracted1 = extractJsonObjectFromText(messy) as { questions: unknown[] };
  assert.equal(Array.isArray(extracted1.questions), true);
  assert.equal(extracted1.questions.length, 1);

  const rescued = normalizeAIQuestions(extracted1, 'en', 'question-paper');
  assert.deepEqual(rescued.questions[0].options, ['3/4', '1/2', '2/3', '1']);
  assert.equal(rescued.questions[0].statements, undefined);
  assert.equal(rescued.questions[0].statementPrompt, undefined);

  const extracted2 = extractJsonObjectFromText(unescapedLatex) as { questions: Array<{ text: string }> };
  assert.equal(extracted2.questions[0].text.includes('\\sqrt{16}'), true);
  assert.equal(extracted2.questions[0].text.includes('\\times'), true);
  assert.equal(extracted2.questions[0].text.includes('\\frac{1}{2}'), true);
}

// 11. Review report regressions: CQ part splitting, unset MCQ answers, math intervals, and JSON import validation
{
  const cqInline = {
    id: 'cq_inline_1',
    type: 'cq' as const,
    text: 'একটি বাগানের দৈর্ঘ্য ২০ মিটার। (ক) পরিসীমার সূত্র লেখো। [1] (খ) বাগানের পরিসীমা নির্ণয় করো। [2] (গ) বেড়া দিতে খরচ কত হবে? [3] (ঘ) ক্ষেত্রফল দ্বিগুণ হলে নতুন দৈর্ঘ্য কত? [4]',
    marks: 10,
  };
  const cqConverted = contractQuestionToPaperQuestion(cqInline, 'bn', 'question-paper');
  assert.equal(cqConverted.parts?.length, 4, 'Inline Bangla CQ sub-parts must be split into parts[]');
  assert.equal(cqConverted.text.includes('(ক)'), false, 'Stem should not duplicate split sub-parts');
  assert.deepEqual(cqConverted.parts?.map((p) => p.marks), [1, 2, 3, 4], 'Split CQ marks must match tags');
  assert.equal(cqConverted.marks, 10, 'CQ total marks must equal sum of split parts');

  const cqFromNorm = normalizeAIQuestions(
    {
      questions: [
        {
          kind: 'cq',
          text: 'A rectangular garden is 20m long. (a) Define perimeter. [1] (b) Find perimeter. [2] (c) Find area. [3] (d) Compare areas. [4]',
          marks: 10,
        },
        {
          kind: 'mcq',
          text: 'Which number is prime?',
          options: ['4', '6', '7', '9'],
          marks: 1,
        },
        {
          kind: 'mcq',
          text: 'Invalid answer index check',
          options: ['A', 'B', 'C', 'D'],
          answerIndex: 9,
          marks: 1,
        },
      ],
    },
    'en',
    'question-paper'
  );
  assert.equal(cqFromNorm.questions[0].parts?.length, 4, 'normalizeAIQuestions must split inline (a)/(b)/(c)/(d) CQs');
  assert.equal(cqFromNorm.questions[1].answerIndex, undefined, 'Missing MCQ answerIndex must stay undefined');
  assert.equal(cqFromNorm.questions[2].answerIndex, undefined, 'Out-of-range MCQ answerIndex must stay undefined');
  assert.equal(cqFromNorm.warnings.length >= 2, true, 'Missing/invalid MCQ answers must record teacher warnings');

  const longTopic = `Interval f(x) on [0, 1] and (2, 5). ${'Read carefully and analyze all equations. '.repeat(12)}`;
  assert.equal(longTopic.length > 200, true);
  const mathReq = validateGenerateRequest({
    subject: 'Mathematics',
    class: 'Class 9',
    topic: longTopic,
    language: 'en',
    questionTypes: ['short'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 2, fill: 0, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(mathReq.ok, true, 'Topics over 200 chars must pass validation');
  if (mathReq.ok) {
    const mathPrompts = buildGeneratePrompts(mathReq.value);
    assert.equal(mathPrompts.user.includes('[0, 1]'), true, 'Math interval brackets must be preserved');
    assert.equal(mathPrompts.user.length > 300, true, 'Long OCR/topic text must not be truncated at 200 chars');
  }

  assert.throws(() => parsePaperJson('{"questions":"nope"}'), 'Non-array questions must throw');
  assert.throws(
    () => parsePaperJson('{"questions":[{"id":"x","kind":"script_inject","text":"hi","marks":1}]}'),
    'Unknown question kind must throw'
  );
  const sampleJson = JSON.stringify({
    ...createSamplePaper(),
    id: 'paper_old_duplicate',
  });
  const importedA = parsePaperJson(sampleJson);
  const importedB = parsePaperJson(sampleJson);
  assert.notEqual(importedA.id, 'paper_old_duplicate', 'Imported paper must get a fresh ID');
  assert.notEqual(importedA.id, importedB.id, 'Repeated JSON imports must produce distinct IDs');
}

// 12. Phase 1 Audit Regression Suite
{
  // 12a. Requesting 5 MCQs and receiving 1 must FAIL
  const fiveMcqReq = validateGenerateRequest({
    subject: 'Science',
    class: 'Class 6',
    topic: 'Water',
    language: 'en',
    questionTypes: ['mcq'],
    difficulty: 'standard',
    counts: { mcq: 5, short: 0, fill: 0, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(fiveMcqReq.ok, true);
  if (fiveMcqReq.ok) {
    const oneReturned = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          { id: 'q_1', type: 'mcq', text: 'What is water formula?', options: ['H2O', 'CO2', 'NaCl', 'O2'], correctIndex: 0, marks: 1 },
        ],
      },
      fiveMcqReq.value
    );
    assert.equal(oneReturned.ok, false, 'Receiving 1 MCQ when 5 were requested must fail');
  }

  // 12b. Requesting 1 MCQ (1 mark) and receiving 1 short (19 marks) must FAIL
  const oneMcqReq = validateGenerateRequest({
    subject: 'Science',
    class: 'Class 6',
    topic: 'Water',
    language: 'en',
    questionTypes: ['mcq'],
    difficulty: 'standard',
    counts: { mcq: 1, short: 0, fill: 0, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(oneMcqReq.ok, true);
  if (oneMcqReq.ok) {
    const wrongType = validateGeneratedPaper(
      {
        language: 'en',
        questions: [{ id: 'q_1', type: 'short', text: 'What is water used for?', marks: 19 }],
      },
      oneMcqReq.value
    );
    assert.equal(wrongType.ok, false, 'Short question returned for MCQ request must fail');

    const wrongMarks = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          { id: 'q_1', type: 'mcq', text: 'What is water?', options: ['Liquid', 'Gas', 'Metal', 'Rock'], correctIndex: 0, marks: 19 },
        ],
      },
      oneMcqReq.value
    );
    assert.equal(wrongMarks.ok, false, 'Wrong MCQ marks (19 vs 1) must fail');

    const wrongLang = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          { id: 'q_1', type: 'mcq', text: 'পানির রাসায়নিক সংকেত কোনটি?', options: ['H2O', 'CO2', 'NaCl', 'O2'], correctIndex: 0, marks: 1 },
        ],
      },
      oneMcqReq.value
    );
    assert.equal(wrongLang.ok, false, 'Bangla question returned for English request must fail');

    const placeholderOpts = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          { id: 'q_1', type: 'mcq', text: 'What is water?', options: ['Option A', 'Option B', 'Option C', 'Option D'], correctIndex: 0, marks: 1 },
        ],
      },
      oneMcqReq.value
    );
    assert.equal(placeholderOpts.ok, false, 'Placeholder MCQ options must fail validation');

    const legitSingleLetters = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          { id: 'q_1', type: 'mcq', text: 'Which letter is the first vowel?', options: ['A', 'B', 'C', 'D'], correctIndex: 0, marks: 1 },
        ],
      },
      oneMcqReq.value
    );
    assert.equal(legitSingleLetters.ok, true, 'Legitimate single-letter options A/B/C/D must remain valid');
  }

  // 12c. Fill-in-the-blank without blank marker must FAIL (never auto-append ___)
  const fillReq = validateGenerateRequest({
    subject: 'Science',
    class: 'Class 6',
    topic: 'Water',
    language: 'en',
    questionTypes: ['fill'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 0, fill: 1, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
  });
  assert.equal(fillReq.ok, true);
  if (fillReq.ok) {
    const noBlank = validateGeneratedPaper(
      {
        language: 'en',
        questions: [{ id: 'q_1', type: 'fill', text: 'What is water?', marks: 1 }],
      },
      fillReq.value
    );
    assert.equal(noBlank.ok, false, 'Fill-in without blank marker must be rejected, not mutated');
  }

  // 12d. 5-mark Math CQ prompt & conversion must NOT expand to 10 marks
  const mathCq5Req = validateGenerateRequest({
    subject: 'Mathematics',
    class: 'Class 8',
    topic: 'Algebra',
    language: 'en',
    questionTypes: ['cq'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 0, fill: 0, cq: 1 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 5 },
  });
  assert.equal(mathCq5Req.ok, true);
  if (mathCq5Req.ok) {
    const p5 = buildGeneratePrompts(mathCq5Req.value);
    assert.equal(p5.user.includes('total 5 marks'), true, '5-mark CQ prompt must specify total 5 marks');
    assert.equal(p5.user.includes('total 10 marks'), false, '5-mark CQ prompt must not contradict itself with 10 marks');
  }
  const cq5Converted = contractQuestionToPaperQuestion(
    {
      id: 'cq_5',
      type: 'cq',
      text: 'A square has side 4m. (a) Find perimeter. [2] (b) Find area. [4] (c) Find diagonal. [4]',
      marks: 5,
    },
    'en',
    'question-paper',
    'Mathematics'
  );
  assert.equal(cq5Converted.marks, 5, '5-mark CQ must stay 5 marks after conversion');
  assert.equal(
    (cq5Converted.parts ?? []).reduce((s, p) => s + p.marks, 0),
    5,
    'Rescaled CQ sub-part marks must sum exactly to 5'
  );

  // 12e. Bangla intent parsing regressions
  const bnClass6 = parseTeacherIntent('৬ষ্ঠ শ্রেণি · গণিত · ভগ্নাংশ ও শতকরা', 'bn');
  assert.equal(bnClass6.className, '৬ষ্ঠ শ্রেণি', 'Bangla Class 6 must be detected after digit normalization');
  assert.equal(bnClass6.subject, 'গণিত');
  assert.equal(bnClass6.topic, 'ভগ্নাংশ ও শতকরা');
  assert.equal(bnClass6.paperLang, 'bn');

  const countIntent = parseTeacherIntent('Class 6 math 5 MCQ 2 CQ', 'en');
  assert.equal(countIntent.className, 'Class 6');
  assert.equal(countIntent.counts?.mcq, 5, 'Per-type MCQ count must be parsed');
  assert.equal(countIntent.counts?.cq, 2, 'Per-type CQ count must be parsed');

  const durIntent = parseTeacherIntent('বাংলা ৩ ঘণ্টা ৩০ মিনিট', 'bn');
  assert.equal(durIntent.duration, '3 ঘণ্টা 30 মিনিট', 'Combined hour + minute duration must preserve minutes');

  const langPref = parseTeacherIntent('Math fractions, with Bangla preferred', 'en');
  assert.equal(langPref.paperLang, 'bn', 'Explicit Bangla language preference must override Latin script');

  // 12f. Quality checker must catch empty MCQ options and empty CQ sub-questions
  const badPaper = {
    ...createSamplePaper(),
    fullMarks: 11,
    questions: [
      {
        id: 'm1',
        kind: 'mcq' as const,
        text: 'Pick the prime number',
        options: ['7', '', '', ''],
        answerIndex: 0,
        marks: 1,
      },
      {
        id: 'c1',
        kind: 'cq' as const,
        text: 'Read carefully and answer:',
        marks: 10,
        parts: [
          { id: 'p1', label: 'ক', text: 'Question one', marks: 4 },
          { id: 'p2', label: 'খ', text: '', marks: 6 },
        ],
      },
    ],
  };
  const badReport = evaluatePaperQuality(badPaper);
  assert.equal(badReport.allPassed, false, 'Paper with empty MCQ options and empty CQ part must not pass');
  assert.equal(badReport.incompleteOptionCount, 1);
  assert.equal(badReport.incompletePartCount, 1);

  // 12g. Optional-question section marks rules ("Answer any 2 of 3")
  const optionalPaper = {
    ...createSamplePaper(),
    fullMarks: 20,
    questions: [
      { id: 'sec1', kind: 'section' as const, text: 'Answer any 2 of 3', marks: 0, requiredCount: 2 },
      { id: 'q1', kind: 'short' as const, text: 'Question A?', marks: 10 },
      { id: 'q2', kind: 'short' as const, text: 'Question B?', marks: 10 },
      { id: 'q3', kind: 'short' as const, text: 'Question C?', marks: 10 },
    ],
  };
  const breakdown = calculatePaperMarksBreakdown(optionalPaper);
  assert.equal(breakdown.hasOptionalRules, true);
  assert.equal(breakdown.totalAvailableMarks, 30, 'Total available marks must be 30');
  assert.equal(breakdown.maxObtainableMarks, 20, 'Maximum obtainable marks must be 20');
  const optReport = evaluatePaperQuality(optionalPaper);
  assert.equal(optReport.allPassed, true, 'Balanced optional-question paper must pass marks check');
}

// 13. Phase 2 Core Model & Shared Engine Suite
{
  // 13a. ExamBlueprint creation, sync, and apply
  const basePaper = {
    ...createFreshPaper('en'),
    id: 'paper_bp_1',
    className: 'Class 7',
    subject: 'Science',
    fullMarks: 12,
    duration: '1 hour',
    questions: [
      { id: 'sec_a', kind: 'section' as const, text: 'Section A', marks: 0, requiredCount: 2 },
      { id: 'q_m1', kind: 'mcq' as const, text: 'Water boils at?', options: ['80C', '90C', '100C', '110C'], answerIndex: 2, marks: 1 },
      { id: 'q_m2', kind: 'mcq' as const, text: 'Earth orbits?', options: ['Sun', 'Moon', 'Mars', 'Venus'], answerIndex: 0, marks: 1 },
      { id: 'q_c1', kind: 'cq' as const, text: 'Energy stem', marks: 10, parts: [{ id: 'p1', label: 'a', text: 'Define', marks: 4 }, { id: 'p2', label: 'b', text: 'Explain', marks: 6 }] },
    ],
  };
  const bp = createBlueprintFromPaper(basePaper, {
    counts: { mcq: 2, short: 0, fill: 0, cq: 1 },
    topic: 'Heat, Energy',
    difficultySplit: { easy: 30, standard: 50, challenging: 20 },
  });
  assert.deepEqual(bp.chapters, ['Heat', 'Energy']);
  assert.equal(bp.sectionRules.length, 1);
  assert.equal(bp.sectionRules[0].requiredCount, 2);

  const alignedReport = syncBlueprintWithPaper(basePaper, bp);
  assert.equal(alignedReport.maxObtainableMarks, 11, 'Optional rule in section A limits 2 of 3 questions (10+1=11)');
  assert.equal(alignedReport.totalAvailableMarks, 12);
  assert.equal(alignedReport.isAligned, false, 'Target 12 vs obtainable 11 must report mismatch');

  const normalizedSplit = normalizeDifficultySplit({ easy: 2, standard: 2, challenging: 1 });
  assert.equal(normalizedSplit.easy + normalizedSplit.standard + normalizedSplit.challenging, 100);

  const appliedPaper = applyBlueprintToPaper(basePaper, { ...bp, fullMarks: 11 });
  assert.equal(appliedPaper.fullMarks, 11);
  assert.equal((appliedPaper.revisionId ?? 0) > 0, true, 'applyBlueprintToPaper must bump revisionId');

  // 13b. Typed questions & non-destructive invariants
  assert.equal(isMCQQuestion(basePaper.questions[1]), true);
  assert.equal(isCreativeQuestion(basePaper.questions[3]), true);
  const badMcqIssues = validateTypedQuestion({
    id: 'bad_m',
    kind: 'mcq',
    text: 'Test?',
    marks: 1,
    options: ['Only one', ''],
    answerIndex: 5,
  });
  assert.equal(badMcqIssues.some((i) => i.code === 'mcq_options_count'), true);
  assert.equal(badMcqIssues.some((i) => i.code === 'mcq_empty_option'), true);
  assert.equal(badMcqIssues.some((i) => i.code === 'mcq_missing_answer'), true);

  const badFillIssues = validateTypedQuestion({
    id: 'bad_f',
    kind: 'fill',
    text: 'No blank marker here',
    marks: 1,
  });
  assert.equal(badFillIssues.some((i) => i.code === 'fill_missing_blank'), true);

  const badCqIssues = validateTypedQuestion({
    id: 'bad_c',
    kind: 'cq',
    text: 'Stem',
    marks: 10,
    parts: [{ id: 'p1', label: 'a', text: '', marks: 4 }],
  });
  assert.equal(badCqIssues.some((i) => i.code === 'cq_empty_part'), true);
  assert.equal(badCqIssues.some((i) => i.code === 'cq_marks_mismatch'), true);

  const normalizedMcq = ensureQuestionInvariants({
    id: 'inv_m',
    kind: 'mcq',
    text: 'Q',
    marks: -3,
    options: ['A', 'B', 'C', 'D'],
    answerIndex: 9,
  });
  assert.equal(normalizedMcq.marks, 0, 'Negative marks must clamp to 0');
  assert.equal(normalizedMcq.answerIndex, undefined, 'Out-of-range answerIndex must clear instead of guessing 0');

  // 13c. Shared paperEngine immutable CRUD, reorder, and shuffle key preservation
  let engPaper = insertQuestionAt(basePaper, { id: 'q_s1', kind: 'short', text: 'Short 1', marks: 2 });
  assert.equal(engPaper.questions.length, 5);
  assert.equal(basePaper.questions.length, 4, 'insertQuestionAt must not mutate original paper');

  engPaper = updateQuestionById(engPaper, 'q_s1', { text: 'Short 1 updated' });
  assert.equal(engPaper.questions.find((q) => q.id === 'q_s1')?.text, 'Short 1 updated');

  const dupRes = duplicateQuestionById(engPaper, 'q_c1');
  assert.notEqual(dupRes.copy?.id, 'q_c1', 'Duplicated question must receive a fresh ID');
  assert.notEqual(dupRes.copy?.parts?.[0].id, 'p1', 'Duplicated CQ parts must receive fresh IDs');
  engPaper = dupRes.paper;

  engPaper = moveQuestionIndex(engPaper, 0, 1);
  assert.equal(engPaper.questions[1].id, 'sec_a');

  engPaper = reorderQuestionTo(engPaper, 'q_s1', 'q_m1', 'before');
  const s1Idx = engPaper.questions.findIndex((q) => q.id === 'q_s1');
  const m1Idx = engPaper.questions.findIndex((q) => q.id === 'q_m1');
  assert.equal(s1Idx < m1Idx, true, 'reorderQuestionTo before must place source before target');

  engPaper = setSectionRequiredCount(engPaper, 'sec_a', 3);
  assert.equal(engPaper.questions.find((q) => q.id === 'sec_a')?.requiredCount, 3);

  engPaper = deleteQuestionById(engPaper, dupRes.copy!.id);
  assert.equal(engPaper.questions.some((q) => q.id === dupRes.copy!.id), false);

  const mcqOrig = { id: 'shf', kind: 'mcq' as const, text: 'Capital?', options: ['Dhaka', 'Delhi', 'Cairo', 'Paris'], answerIndex: 0, marks: 1 };
  const shuffled = shuffleMcqOptions(mcqOrig, () => 0.1);
  assert.equal(shuffled.options?.[shuffled.answerIndex!], 'Dhaka', 'Shuffle must preserve the correct answer text');

  // 13d. Revision-safe AI transactions
  const rev0 = { ...basePaper, revisionId: 2 };
  const tx = beginAITransaction(rev0, 'generate');
  const afterTeacherEdit = updateQuestionById(rev0, 'q_m1', { text: 'Teacher edited text' });

  // Append merges safely and preserves teacher edit
  const appendRes = applyAITransaction(
    afterTeacherEdit,
    tx,
    [{ id: 'ai_1', kind: 'short', text: 'AI added question', marks: 2 }],
    { replace: false }
  );
  assert.equal(appendRes.applied, true);
  assert.equal(appendRes.conflict, false);
  assert.equal(
    appendRes.paper.questions.find((q) => q.id === 'q_m1')?.text,
    'Teacher edited text',
    'Append transaction must preserve concurrent teacher edits'
  );
  assert.equal(
    appendRes.paper.questions.some((q) => q.id === 'ai_1'),
    true,
    'Append transaction must include new AI question'
  );

  // Replace detects concurrent edit conflict instead of silently wiping edits
  const replaceConflict = applyAITransaction(
    afterTeacherEdit,
    tx,
    [{ id: 'ai_2', kind: 'short', text: 'Replacement question', marks: 2 }],
    { replace: true }
  );
  assert.equal(replaceConflict.applied, false);
  assert.equal(replaceConflict.conflict, true);
  assert.equal(replaceConflict.reason, 'revision_conflict');
  assert.equal(replaceConflict.paper.questions.length, afterTeacherEdit.questions.length);

  // Explicit forceReplace overrides conflict cleanly
  const forcedReplace = applyAITransaction(
    afterTeacherEdit,
    tx,
    [{ id: 'ai_2', kind: 'short', text: 'Replacement question', marks: 2 }],
    { replace: true, forceReplace: true }
  );
  assert.equal(forcedReplace.applied, true);
  assert.equal(forcedReplace.paper.questions.length, 1);

  // Switched paper must be rejected
  const switchedRes = applyAITransaction(
    { ...afterTeacherEdit, id: 'different_paper' },
    tx,
    [{ id: 'ai_3', kind: 'short', text: 'Wrong paper', marks: 2 }],
    { replace: false }
  );
  assert.equal(switchedRes.applied, false);
  assert.equal(switchedRes.reason, 'paper_switched');

  // Single-question AI patch rejects stale rewrite
  const patchConflict = applyQuestionAIPatch(
    afterTeacherEdit,
    tx,
    'q_m1',
    'Water boils at?',
    { ...rev0.questions[1], text: 'AI rewrite' }
  );
  assert.equal(patchConflict.applied, false);
  assert.equal(patchConflict.reason, 'question_modified');
}

// 14. Multi-column portrait pagination, tall group splitting, Phase 3 slot planner & AI diffs
{
  const { paginatePaperItems } = await import('../src/utils/paginatePaper.ts');
  const {
    buildSlotPlanFromRequest,
    buildSlotPlanFromBlueprint,
    evaluateSlotResults,
    buildTargetedRepairPrompt,
  } = await import('../src/ai/slotPlanner.ts');
  const { computeQuestionDiff } = await import('../src/domain/aiDiffs.ts');
  const { createBlueprintFromPaper } = await import('../src/domain/examBlueprint.ts');

  // 14a. Portrait 2-column pagination must flow col 0 -> col 1 -> page 2
  const items = Array.from({ length: 8 }, (_, i) => ({
    id: `q_${i + 1}`,
    heightPx: 150,
    isSection: false,
  }));
  const sheets = paginatePaperItems({
    items,
    columns: 2,
    columnScope: 'questions',
    headerHeightPx: 160,
    pageContentHeightPx: 500,
  });
  assert.equal(sheets.length >= 2, true, '8 x 150px items in 2-col 500px sheet must overflow to page 2');
  assert.equal(sheets[0].cols[0].length >= 1, true, 'Sheet 1 column 0 must contain items');
  assert.equal(sheets[0].cols[1].length >= 1, true, 'Sheet 1 column 1 must fill before creating page 2');
  assert.equal(sheets[1].cols[0].length >= 1, true, 'Sheet 2 column 0 must receive overflow items');

  // 14b. Oversized header height must be capped so body still renders on sheet 1
  const capped = paginatePaperItems({
    items: [{ id: 'only', heightPx: 80, isSection: false }],
    columns: 2,
    columnScope: 'questions',
    headerHeightPx: 900,
    pageContentHeightPx: 500,
  });
  assert.equal(capped[0].cols[0].includes('only'), true, 'Capped header must still leave room on page 1');

  // 14c. Tall single-column group question splits across pages with subRange & isContinuation
  const splitSheets = paginatePaperItems({
    items: [
      {
        id: 'grp_big',
        heightPx: 460,
        isSection: false,
        subItemHeightsPx: [100, 100, 100, 100],
        groupHeadHeightPx: 60,
      },
    ],
    columns: 1,
    columnScope: 'all',
    headerHeightPx: 120,
    pageContentHeightPx: 350,
  });
  assert.equal(splitSheets.length, 2, 'Tall group with 4 sub-items must split across 2 pages');
  const firstPlace = splitSheets[0].colPlacements?.[0]?.[0];
  const secondPlace = splitSheets[1].colPlacements?.[0]?.[0];
  assert.equal(Boolean(firstPlace?.subRange), true, 'First placement must include subRange');
  assert.equal(secondPlace?.isContinuation, true, 'Second placement must be marked as continuation');
  assert.equal(firstPlace?.subRange?.end, secondPlace?.subRange?.start, 'Sub-ranges must be contiguous');

  // 14d. Slot planner & targeted repair evaluation
  const plan = buildSlotPlanFromRequest(
    {
      subject: 'Science',
      class: 'Class 6',
      topic: 'Cells',
      language: 'en',
      questionTypes: ['mcq', 'fill', 'short'],
      difficulty: 'standard',
      counts: { mcq: 2, short: 1, fill: 1, cq: 0 },
      marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    },
    { avoidTexts: ['What is the powerhouse of the cell?'] }
  );
  assert.equal(plan.slots.length, 4);
  assert.equal(plan.totalMarks, 5);

  const evalRes = evaluateSlotResults(plan, [
    {
      id: 'ok_1',
      kind: 'mcq',
      text: 'Which organelle performs photosynthesis?',
      options: ['Chloroplast', 'Nucleus', 'Ribosome', 'Golgi'],
      answerIndex: 0,
      marks: 1,
    },
    {
      id: 'dup_1',
      kind: 'mcq',
      text: 'What is the powerhouse of the cell?',
      options: ['Mitochondria', 'Vacuole', 'Lysosome', 'Wall'],
      answerIndex: 0,
      marks: 1,
    },
    {
      id: 'bad_fill',
      kind: 'fill',
      text: 'Plants release oxygen during photosynthesis.',
      marks: 1,
    },
    {
      id: 'wrong_marks',
      kind: 'short',
      text: 'Define osmosis briefly.',
      marks: 5,
    },
  ]);
  assert.equal(evalRes.allSlotsSatisfied, false);
  assert.equal(evalRes.validQuestions.length, 1, 'Only the non-duplicate valid MCQ should pass');
  assert.equal(evalRes.failures.length, 3, 'Duplicate, missing blank, and wrong marks must all fail');
  const repairPrompt = buildTargetedRepairPrompt(plan, evalRes.failures);
  assert.equal(repairPrompt.includes('ONLY the 3 replacement'), true);

  const bp = createBlueprintFromPaper(createSamplePaper());
  bp.targetCounts = { mcq: 2, short: 0, fill: 0, cq: 1 };
  const bpPlan = buildSlotPlanFromBlueprint(bp);
  assert.equal(bpPlan.slots.length, 3);

  // 14e. AI question diff computation
  const beforeQ = {
    id: 'dq1',
    kind: 'mcq' as const,
    text: 'Capital of France?',
    options: ['Paris', 'Rome', 'Berlin', 'Madrid'],
    answerIndex: 0,
    marks: 1,
  };
  const afterQ = {
    ...beforeQ,
    text: 'Which city is the capital of France?',
    options: ['Lyon', 'Paris', 'Rome', 'Nice'],
    answerIndex: 1,
  };
  const diffs = computeQuestionDiff(beforeQ, afterQ);
  assert.equal(diffs.some((d) => d.field === 'text'), true);
  assert.equal(diffs.some((d) => d.field === 'options'), true);
  assert.equal(diffs.some((d) => d.field === 'answerIndex'), true);
}

// 15. Fast OpenRouter Gemma 4 priority & Phase 4 unified document model / exports
{
  const { DEFAULT_TEXT_FALLBACK_MODELS: txModels, DEFAULT_VISION_FALLBACK_MODELS: vsModels } = await import(
    '../src/ai/models.ts'
  );
  assert.equal(
    txModels[0],
    'google/gemma-4-26b-a4b-it:free',
    'Primary text model must be fast low-reasoning Gemma 4 26B A4B IT'
  );
  assert.equal(
    vsModels[0],
    'google/gemma-4-26b-a4b-it:free',
    'Primary vision OCR model must be fast Gemma 4 26B A4B IT'
  );
  assert.equal(
    txModels.indexOf('google/gemma-4-26b-a4b-it:free') <
      txModels.indexOf('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'),
    true,
    'Fast non-reasoning models must precede heavy reasoning models'
  );

  const { buildNormalizedPaperDocument } = await import('../src/domain/documentModel.ts');
  const { renderUnifiedDocumentHtml } = await import('../src/export/unifiedExport.ts');
  const sample = createSamplePaper();
  const studentDoc = buildNormalizedPaperDocument(sample, 'student');
  const keyDoc = buildNormalizedPaperDocument(sample, 'answer-key');
  const bpDoc = buildNormalizedPaperDocument(sample, 'blueprint');

  assert.equal(studentDoc.totalAvailableMarks, keyDoc.totalAvailableMarks);
  assert.equal(studentDoc.maxObtainableMarks, bpDoc.maxObtainableMarks);
  const studentHtml = renderUnifiedDocumentHtml(studentDoc);
  const keyHtml = renderUnifiedDocumentHtml(keyDoc);
  const bpHtml = renderUnifiedDocumentHtml(bpDoc);
  assert.equal(studentHtml.includes('Answer Key &amp; Marking Guide'), false, 'Student export must not show answer-key title');
  assert.equal(keyHtml.includes('Answer Key &amp; Marking Guide'), true);
  assert.equal(bpHtml.includes('Exam Blueprint Summary'), true);
}

// 16. Cross-script leak rejection (observed Hangul token in Bangla free-model output) & provider alternation
{
  const { validateGeneratedPaper } = await import('../src/ai/contract.ts');
  const leakRes = validateGeneratedPaper(
    {
      questions: [
        {
          id: 'q_1',
          type: 'mcq',
          text: 'খানা শব্দটির অর্থ 무엇?',
          options: ['খাবার', 'পানি', 'বই', 'কলম'],
          correctIndex: 0,
          marks: 1,
        },
      ],
    },
    {
      class: 'ষষ্ঠ শ্রেণি',
      subject: 'বাংলা',
      topic: 'শব্দার্থ',
      language: 'bn',
      difficulty: 'easy',
      questionTypes: ['mcq'],
      counts: { mcq: 1, short: 0, fill: 0, cq: 0 },
      marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    }
  );
  assert.equal(leakRes.ok, false, 'Korean/Hangul leak in Bangla question must be rejected');

  const gluedRes = validateGeneratedPaper(
    {
      questions: [
        {
          id: 'q_1',
          type: 'mcq',
          text: 'একletterful^ word দাঁড়ায় হলো কোনটি?',
          options: ['ক', 'খ', 'গ', 'ঘ'],
          correctIndex: 0,
          marks: 1,
        },
      ],
    },
    {
      class: 'ষষ্ঠ শ্রেণি',
      subject: 'বাংলা',
      topic: 'ব্যাকরণ',
      language: 'bn',
      difficulty: 'easy',
      questionTypes: ['mcq'],
      counts: { mcq: 1, short: 0, fill: 0, cq: 0 },
      marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    }
  );
  assert.equal(gluedRes.ok, false, 'Glued Bangla-Latin token splice must be rejected');

  const spacedAcronymOk = validateGeneratedPaper(
    {
      questions: [
        {
          id: 'q_1',
          type: 'mcq',
          text: 'HTML এর পূর্ণরূপ কী?',
          options: ['HyperText Markup Language', 'HighText Machine Language', 'Hyperlink Tool Mode', 'Home Tool Markup'],
          correctIndex: 0,
          marks: 1,
        },
      ],
    },
    {
      class: 'ষষ্ঠ শ্রেণি',
      subject: 'তথ্য ও যোগাযোগ প্রযুক্তি',
      topic: 'ওয়েব ডিজাইন',
      language: 'bn',
      difficulty: 'easy',
      questionTypes: ['mcq'],
      counts: { mcq: 1, short: 0, fill: 0, cq: 0 },
      marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
      paperPurpose: 'question-paper',
      examStyle: 'institution',
    }
  );
  assert.equal(spacedAcronymOk.ok, true, 'Spaced English acronym inside Bangla question must remain valid');

  const { DEFAULT_TEXT_FALLBACK_MODELS: txAlt } = await import('../src/ai/models.ts');
  assert.equal(txAlt[0], 'google/gemma-4-26b-a4b-it:free');
  assert.equal(txAlt[1], 'particle-ai/particle-1:free', 'Second fallback should be an independent provider');
  assert.equal(txAlt[2], 'openrouter/free');
}

// 17. P0 Product Spec Foundations: lossless JSON round-trip, storage recovery, canonical numbering & student answer omission
{
  const { createEnvelope, unwrapEnvelope, pickNewestDataset } = await import('../src/utils/idb.ts');
  const { buildNormalizedPaperDocument } = await import('../src/domain/documentModel.ts');
  const { renderUnifiedDocumentHtml } = await import('../src/export/unifiedExport.ts');

  const base = createSamplePaper();
  const richPaper = {
    ...base,
    id: 'paper_restore_exact_01',
    schemaVersion: 2,
    revisionId: 14,
    aiGenerated: true,
    updatedAt: '2026-12-30T10:15:00.000Z',
    headerAligns: { schoolName: 'center' as const, duration: 'start' as const, fullMarks: 'end' as const },
    blueprint: {
      className: 'Class 8',
      subject: 'Science',
      examStyle: 'nctb-board' as const,
      paperLang: 'en' as const,
      paperPurpose: 'question-paper' as const,
      chapters: ['Cells', 'Optics'],
      fullMarks: 50,
      duration: '2 hours',
      targetCounts: { mcq: 10, short: 5, fill: 0, cq: 2 },
      marksPerType: { mcq: 1, short: 2, fill: 1, cq: 10 },
      difficultySplit: { easy: 30, standard: 50, challenging: 20 },
      sectionRules: [{ id: 'rule_1', title: 'Section A', requiredCount: 5, compulsoryCount: 1, targetMarks: 10 }],
    },
    settings: {
      ...base.settings,
      size: 'B5' as const,
      paperLang: 'en' as const,
      numberingStyle: 'en-alpha' as const,
      restartNumbering: true,
      examStyle: 'nctb-board' as const,
      mcqColsDefault: 2 as const,
      lineSpacing: 1.9,
      questionGapPx: 22,
    },
    questions: [
      {
        id: 'sec_a',
        kind: 'section' as const,
        text: 'Section A',
        marks: 0,
        requiredCount: 1,
        compulsoryCount: 1,
        align: 'center' as const,
      },
      {
        id: 'q_mcq_1',
        kind: 'mcq' as const,
        text: 'What is H2O?',
        marks: 1,
        options: ['Water', 'Oxygen', 'Hydrogen', 'Helium'],
        answerIndex: 0,
        answerText: 'H2O is water.',
        breakBefore: 'column' as const,
        align: 'start' as const,
        lineAligns: { prompt: 'justify' as const },
        topic: 'Chemistry',
        difficulty: 'easy' as const,
        source: 'ai' as const,
        wordBank: ['water', 'molecule'],
      },
      {
        id: 'sec_b',
        kind: 'section' as const,
        text: 'Section B',
        marks: 0,
        subStyle: 'roman' as const,
      },
      {
        id: 'q_cq_1',
        kind: 'cq' as const,
        text: 'Explain refraction.',
        marks: 10,
        parts: [{ id: 'part_exact_1', label: 'a', text: 'Define refraction.', marks: 2 }],
        subItems: [{ id: 'sub_exact_1', text: 'State Snell law', marks: 2 }],
        drawings: [{ id: 'dr_exact_1', shape: 'triangle' as const, caption: 'Prism' }],
      },
    ],
  };

  const serialized = JSON.stringify(richPaper);

  // 17a. Restore mode preserves IDs, updatedAt, B5 size, and all newer metadata
  const restored = parsePaperJson(serialized, { mode: 'restore' });
  assert.equal(restored.id, 'paper_restore_exact_01');
  assert.equal(restored.updatedAt, '2026-12-30T10:15:00.000Z');
  assert.equal(restored.schemaVersion, 2);
  assert.equal(restored.revisionId, 14);
  assert.equal(restored.aiGenerated, true);
  assert.deepEqual(restored.headerAligns, richPaper.headerAligns);
  assert.deepEqual(restored.blueprint, richPaper.blueprint);
  assert.equal(restored.settings.size, 'B5');
  assert.equal(restored.settings.restartNumbering, true);
  assert.equal(restored.settings.examStyle, 'nctb-board');
  assert.equal(restored.settings.mcqColsDefault, 2);
  assert.equal(restored.settings.lineSpacing, 1.9);
  assert.equal(restored.settings.questionGapPx, 22);
  assert.equal(restored.questions[0].requiredCount, 1);
  assert.equal(restored.questions[0].compulsoryCount, 1);
  assert.equal(restored.questions[0].align, 'center');
  assert.equal(restored.questions[1].id, 'q_mcq_1');
  assert.equal(restored.questions[1].breakBefore, 'column');
  assert.deepEqual(restored.questions[1].lineAligns, { prompt: 'justify' });
  assert.equal(restored.questions[1].topic, 'Chemistry');
  assert.equal(restored.questions[1].difficulty, 'easy');
  assert.equal(restored.questions[1].source, 'ai');
  assert.deepEqual(restored.questions[1].wordBank, ['water', 'molecule']);
  assert.equal(restored.questions[2].subStyle, 'roman');
  assert.equal(restored.questions[3].parts?.[0].id, 'part_exact_1');
  assert.equal(restored.questions[3].subItems?.[0].id, 'sub_exact_1');
  assert.equal(restored.questions[3].drawings?.[0].id, 'dr_exact_1');

  // 17b. Default copy mode assigns fresh IDs while still keeping all metadata
  const copied = parsePaperJson(serialized);
  assert.notEqual(copied.id, 'paper_restore_exact_01');
  assert.notEqual(copied.questions[1].id, 'q_mcq_1');
  assert.notEqual(copied.questions[3].parts?.[0].id, 'part_exact_1');
  assert.equal(copied.settings.size, 'B5');
  assert.equal(copied.settings.restartNumbering, true);
  assert.equal(copied.questions[1].breakBefore, 'column');
  assert.deepEqual(copied.blueprint, richPaper.blueprint);

  // 17c. Versioned storage envelope & newest-generation recovery
  const rawLegacy = unwrapEnvelope<string[]>(['legacy-paper']);
  assert.ok(rawLegacy);
  assert.equal(rawLegacy.generation, 0);
  assert.deepEqual(rawLegacy.data, ['legacy-paper']);

  const staleIdb = unwrapEnvelope<string[]>(createEnvelope(['old'], 2, '2026-12-30T10:00:00.000Z'));
  const newerFallback = unwrapEnvelope<string[]>(createEnvelope(['new'], 3, '2026-12-30T10:01:00.000Z'));
  const pickedNewer = pickNewestDataset(staleIdb, newerFallback);
  assert.equal(pickedNewer.source, 'localStorage');
  assert.deepEqual(pickedNewer.dataset?.data, ['new']);

  const newerIdb = unwrapEnvelope<string[]>(createEnvelope(['idb-latest'], 5, '2026-12-30T10:05:00.000Z'));
  const pickedIdb = pickNewestDataset(newerIdb, newerFallback);
  assert.equal(pickedIdb.source, 'indexeddb');
  assert.deepEqual(pickedIdb.dataset?.data, ['idb-latest']);

  // 17d. Canonical document model honors restartNumbering, numberingStyle & strips answers in student mode
  const studentDoc = buildNormalizedPaperDocument(restored, 'student');
  const answerKeyDoc = buildNormalizedPaperDocument(restored, 'answer-key');
  assert.equal(studentDoc.sections[0].questions[0].index, 1);
  assert.equal(studentDoc.sections[0].questions[0].displayNumber, '(a)');
  assert.equal(
    studentDoc.sections[1].questions[0].index,
    1,
    'restartNumbering must reset question index at each section'
  );
  assert.equal(studentDoc.sections[1].questions[0].displayNumber, '(a)');
  const studentMcq = studentDoc.sections[0].questions[0];
  assert.equal(Object.prototype.hasOwnProperty.call(studentMcq, 'correctIndex'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(studentMcq, 'correctLabel'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(studentMcq, 'answerText'), false);
  const keyMcq = answerKeyDoc.sections[0].questions[0];
  assert.equal(keyMcq.correctIndex, 0);
  assert.equal(keyMcq.answerText, 'H2O is water.');

  // 17e. Unified HTML export does not double punctuation after formatted displayNumber
  const htmlOut = renderUnifiedDocumentHtml(studentDoc);
  assert.equal(htmlOut.includes('(a).</span>'), false, 'displayNumber must not get an extra trailing period');
  assert.equal(htmlOut.includes('(a)</span>'), true);
}

// 18. Full Roadmap Verification: Migration, Independent Column Engine, Geometry, Pagination, AI Context, Defaults & Commands
{
  const { migratePaper, createLegacyLayout, remapPaperLayoutIds } = await import('../src/domain/paperMigration.ts');
  const {
    executePaperCommand,
    resolvePaperLayout,
    validatePaperLayout,
    flattenLayoutOrder,
  } = await import('../src/domain/paperLayout.ts');
  const { insertQuestionAt, deleteQuestionById } = await import('../src/domain/paperEngine.ts');
  const { getSheetGeometryMm, computeColumnWidthsMm, mmToPx, pxToTwips } = await import('../src/utils/layoutGeometry.ts');
  const { paginateIndependentLayout } = await import('../src/utils/paginatePaper.ts');
  const { buildAIContext, classifyAIError } = await import('../src/ai/context.ts');
  const {
    createEmptyUserDefaults,
    recordContextDefaults,
    resolveDefaultsForContext,
  } = await import('../src/domain/defaults.ts');
  const { buildEditorCommands, filterCommands } = await import('../src/commands/registry.ts');

  // 18a. Migration & future-version read-only guard
  const sample = {
    ...createSamplePaper(),
    schemaVersion: 1,
    settings: { ...createSamplePaper().settings, columns: 2 as const, columnScope: 'questions' as const },
    questions: [
      { id: 'q1', kind: 'short' as const, text: 'Q1', marks: 2 },
      { id: 'q2', kind: 'short' as const, text: 'Q2', marks: 2 },
      { id: 'q3', kind: 'short' as const, text: 'Q3', marks: 2 },
      { id: 'q4', kind: 'short' as const, text: 'Q4', marks: 2 },
    ],
  };
  const mig = migratePaper(sample);
  assert.equal(mig.ok, true);
  if (mig.ok) {
    assert.equal(mig.toVersion, 2);
    const migAgain = migratePaper(mig.paper);
    assert.equal(migAgain.ok, true);
    if (migAgain.ok) assert.equal(migAgain.migrated, false, 'migratePaper must be idempotent');
  }
  const futureRes = migratePaper({ ...sample, schemaVersion: 99 });
  assert.equal(futureRes.ok, false);
  if (!futureRes.ok) assert.equal(futureRes.code, 'future_version');

  // 18b. Pure column layout engine & invariants
  const legacyLayout = createLegacyLayout(sample);
  const regId = legacyLayout.regions[0].id;
  const indepRes = executePaperCommand(sample, {
    type: 'layout.changeMode',
    regionId: regId,
    mode: 'independent',
  });
  assert.equal(indepRes.ok, true);
  if (!indepRes.ok) throw new Error(indepRes.message);
  let work = indepRes.paper;
  assert.equal(validatePaperLayout(work, work.layout!).ok, true);
  assert.deepEqual(work.layout!.regions[0].columns[0].questionIds, ['q1', 'q2']);
  assert.deepEqual(work.layout!.regions[0].columns[1].questionIds, ['q3', 'q4']);

  // No-op leaves revision unchanged
  const revBefore = work.revisionId;
  const noop = executePaperCommand(work, {
    type: 'layout.changeMode',
    regionId: regId,
    mode: 'independent',
  });
  assert.equal(noop.ok, true);
  if (noop.ok) {
    assert.equal(noop.changed, false);
    assert.equal(noop.paper.revisionId, revBefore);
  }

  // Revision guard rejects stale command
  const stale = executePaperCommand(work, { type: 'layout.toggleRule', regionId: regId, rule: false }, 999);
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.code, 'revision_mismatch');

  // Resize columns & gap
  const resized = executePaperCommand(work, {
    type: 'column.resize',
    regionId: regId,
    weights: [1.2, 0.8],
    gapMm: 10,
  });
  assert.equal(resized.ok, true);
  if (resized.ok) {
    work = resized.paper;
    assert.equal(work.layout!.regions[0].gapMm, 10);
  }

  // Move q1 into Column 2 and verify canonical flat order updates atomically
  const col2Id = work.layout!.regions[0].columns[1].id;
  const moved = executePaperCommand(work, {
    type: 'question.move',
    questionIds: ['q1'],
    regionId: regId,
    columnId: col2Id,
    beforeId: 'q3',
  });
  assert.equal(moved.ok, true);
  if (moved.ok) {
    work = moved.paper;
    assert.deepEqual(
      work.questions.map((q) => q.id),
      flattenLayoutOrder(work.layout!),
      'Canonical paper.questions order must equal flattened layout order'
    );
    assert.deepEqual(work.layout!.regions[0].columns[0].questionIds, ['q2']);
    assert.deepEqual(work.layout!.regions[0].columns[1].questionIds, ['q1', 'q3', 'q4']);
  }

  // Swap columns
  const firstColId = work.layout!.regions[0].columns[0].id;
  const swapped = executePaperCommand(work, {
    type: 'column.move',
    regionId: regId,
    columnId: firstColId,
    destinationRegionId: regId,
  });
  assert.equal(swapped.ok, true);
  if (swapped.ok) {
    work = swapped.paper;
    assert.deepEqual(work.layout!.regions[0].columns[0].questionIds, ['q1', 'q3', 'q4']);
    assert.deepEqual(work.layout!.regions[0].columns[1].questionIds, ['q2']);
  }

  // paperEngine insert/delete keep layout invariants intact
  work = insertQuestionAt(work, { id: 'q5', kind: 'short', text: 'Q5', marks: 2 });
  assert.equal(validatePaperLayout(work, work.layout!).ok, true);
  work = deleteQuestionById(work, 'q3');
  assert.equal(validatePaperLayout(work, work.layout!).ok, true);

  // parsePaperJson preserves layout on restore & remaps layout IDs on copy
  const serializedWithLayout = JSON.stringify(work);
  const restoredLayoutPaper = parsePaperJson(serializedWithLayout, { mode: 'restore' });
  assert.deepEqual(restoredLayoutPaper.layout, work.layout);
  const copiedLayoutPaper = parsePaperJson(serializedWithLayout);
  assert.ok(copiedLayoutPaper.layout);
  assert.equal(validatePaperLayout(copiedLayoutPaper, copiedLayoutPaper.layout!).ok, true);
  assert.notEqual(
    copiedLayoutPaper.layout!.regions[0].id,
    work.layout!.regions[0].id,
    'Copy mode must assign fresh layout region IDs'
  );
  assert.equal(remapPaperLayoutIds(work.layout!, new Map([['q1', 'q1_copy']])).regions[0].columns[0].questionIds[0], 'q1_copy');

  // 18c. Geometry & independent lane pagination (overflow in Col 1 stays in Col 1 on Page 2)
  const geom = getSheetGeometryMm('A4', 'portrait', 12);
  assert.equal(geom.usableWidthMm, 186);
  const colWidths = computeColumnWidthsMm(geom.usableWidthMm, resolvePaperLayout(work).regions[0].columns, 10);
  assert.equal(colWidths.length, 2);
  assert.ok(Math.abs(colWidths[0] + colWidths[1] + 10 - 186) < 0.1);
  assert.ok(mmToPx(10) > 37 && pxToTwips(96) > 1400);

  const indepPag = paginateIndependentLayout({
    lanes: [
      {
        columnId: 'c1',
        items: [
          { id: 'a1', isSection: false, heightPx: 140 },
          { id: 'a2', isSection: false, heightPx: 140 },
          { id: 'a3', isSection: false, heightPx: 140 },
        ],
      },
      {
        columnId: 'c2',
        items: [{ id: 'b1', isSection: false, heightPx: 120 }],
      },
    ],
    headerHeightPx: 40,
    pageContentHeightPx: 320,
    columnScope: 'questions',
    tolerancePx: 0,
  });
  assert.equal(indepPag.pages.length, 2, 'Overflowing Col 1 must advance within Col 1 without spilling into Col 2');
  assert.deepEqual(indepPag.pages[0].cols[0], ['a1', 'a2']);
  assert.deepEqual(indepPag.pages[0].cols[1], ['b1']);
  assert.deepEqual(indepPag.pages[1].cols[0], ['a3']);
  assert.deepEqual(indepPag.pages[1].cols[1], []);

  const oversizePag = paginateIndependentLayout({
    lanes: [{ columnId: 'c1', items: [{ id: 'huge', isSection: false, heightPx: 900 }] }],
    headerHeightPx: 0,
    pageContentHeightPx: 200,
    columnScope: 'questions',
  });
  assert.equal(oversizePag.diagnostics.length, 1);
  assert.equal(oversizePag.diagnostics[0].code, 'oversize');

  // 18d. Contextual AI context & error classification
  const aiCtx = buildAIContext(work, { scope: 'question', targetIds: ['q1'], prompt: 'Make simpler' });
  assert.equal(aiCtx.baseRevision, work.revisionId);
  assert.equal(aiCtx.selectedQuestions.length, 1);
  assert.equal(classifyAIError(new Error('429 rate limit exceeded')).code, 'rate_limited');
  assert.equal(classifyAIError(new Error('Request timed out')).code, 'timeout');

  // 18e. Opt-in UserDefaults precedence & command filtering
  let defaults = createEmptyUserDefaults();
  assert.deepEqual(resolveDefaultsForContext(defaults, 'Class 8', 'Science'), {});
  defaults = { ...defaults, remember: true };
  defaults = recordContextDefaults(defaults, '', '', { ...sample.settings, fontSizePt: 10 });
  defaults = recordContextDefaults(defaults, 'Class 8', '', { ...sample.settings, fontSizePt: 11, columns: 2 });
  defaults = recordContextDefaults(defaults, 'Class 8', 'Science', { ...sample.settings, fontSizePt: 12, columns: 1 });
  assert.equal(resolveDefaultsForContext(defaults, 'Class 8', 'Science').fontSizePt, 12);
  assert.equal(resolveDefaultsForContext(defaults, 'Class 8', 'Math').fontSizePt, 11);
  assert.equal(resolveDefaultsForContext(defaults, 'Class 5', 'English').fontSizePt, 10);

  const cmds = buildEditorCommands({
    addQuestion: () => {},
    setColumns: () => {},
    setSpacing: () => {},
  });
  assert.ok(filterCommands(cmds, 'কলাম', 'bn').length >= 2);
  assert.ok(filterCommands(cmds, 'roomy', 'en').length === 1);
}

// 19. Exam Format Presets, wordBank parity & duplicate instruction cleanup
{
  assert.equal(EXAM_FORMAT_PRESETS.length, 5, 'Should expose all 5 exam format presets');
  for (const preset of EXAM_FORMAT_PRESETS) {
    assert.ok(preset.title.bn && preset.title.en && preset.title.ar, `Preset ${preset.id} needs bn/en/ar titles`);
    assert.ok(preset.aiDirective.length > 40, `Preset ${preset.id} needs substantive AI directive`);
  }

  const deduped = deduplicateInstructions(
    'Fill in each blank with a suitable word from the box. Choose the correct word from the box and fill in the blanks.'
  );
  assert.equal(
    deduped,
    'Fill in each blank with a suitable word from the box.',
    'Duplicate fill-in-from-box instruction should collapse to one sentence'
  );

  const req = validateGenerateRequest({
    subject: 'English',
    class: 'Class 7',
    language: 'en',
    questionTypes: ['fill'],
    difficulty: 'standard',
    counts: { mcq: 0, short: 0, fill: 1, cq: 0 },
    marksPerQuestion: { mcq: 1, short: 2, fill: 1, cq: 10 },
    presetDirective: EXAM_FORMAT_PRESETS.find((p) => p.id === 'english_passage_suite')?.aiDirective,
  });
  assert.equal(req.ok, true);
  if (req.ok) {
    const prompts = buildGeneratePrompts(req.value);
    assert.ok(prompts.system.includes('wordBank'), 'System prompt must instruct wordBank usage');
    assert.ok(prompts.system.includes('Selected Exam Format Preset Rules'), 'Preset directive must flow into system prompt');

    const parsed = validateGeneratedPaper(
      {
        language: 'en',
        questions: [
          {
            id: 'q_1',
            type: 'fill',
            text: 'Fill in each blank with a suitable word from the box. Choose the correct word from the box and fill in the blanks. Trees keep the air ___.',
            wordBank: ['2 × in', 'of × 3', 'clean', 'green'],
            marks: 1,
          },
        ],
      },
      req.value
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const pq = contractQuestionToPaperQuestion(parsed.paper.questions[0], 'en', 'question-paper', 'English');
      assert.deepEqual(pq.wordBank, ['2 × in', 'of × 3', 'clean', 'green'], 'wordBank must propagate to PaperQuestion');
      assert.equal(
        pq.text.includes('Choose the correct word from the box'),
        false,
        'Duplicate instruction must be stripped in validated output'
      );
    }
  }

  const missingBoxWarn = normalizeAIQuestions(
    {
      questions: [
        {
          kind: 'fill',
          text: 'Fill in each blank with a suitable word from the box: He lives ___ Dhaka.',
          marks: 1,
        },
      ],
    },
    'en'
  );
  assert.ok(
    missingBoxWarn.warnings.some((w) => w.toLowerCase().includes('word box')),
    'Should warn when a fill question references a word box without providing wordBank'
  );
}

// 20. AI Review Layer & Structured Preset Metadata
{
  for (const preset of EXAM_FORMAT_PRESETS) {
    assert.ok(preset.category, `Preset ${preset.id} must have a category`);
    assert.ok(preset.classRange, `Preset ${preset.id} must have classRange`);
    assert.ok(preset.marksRules, `Preset ${preset.id} must have marksRules`);
  }

  const reviewIssues = buildAIReviewIssues(
    [
      {
        id: 'r1',
        kind: 'mcq',
        text: 'What is the capital city of Bangladesh?',
        options: ['Dhaka', 'Chattogram', '', ''],
        answerIndex: 0,
        marks: 1,
      },
      {
        id: 'r2',
        kind: 'mcq',
        text: 'What is the capital city of Bangladesh?',
        options: ['Dhaka', 'Khulna', 'Sylhet', 'Rajshahi'],
        answerIndex: 0,
        marks: 1,
      },
      {
        id: 'r3',
        kind: 'short',
        text: 'Solve $\\frac{3}{4} + 2 [??]',
        marks: 2,
      },
    ],
    ['Duplicate question detected near item #2.'],
    10
  );
  assert.ok(reviewIssues.some((i) => i.id.startsWith('opt-')), 'Should flag MCQ with fewer than 4 filled options');
  assert.equal(
    reviewIssues.filter((i) => /duplicate/i.test(i.message)).length,
    1,
    'Should emit exactly one duplicate warning when upstream parser also flagged duplicate'
  );
  assert.ok(reviewIssues.some((i) => i.id.startsWith('math-')), 'Should flag unbalanced $ math delimiter');
  assert.ok(reviewIssues.some((i) => i.id.startsWith('unclear-')), 'Should flag uncertain [??] text from photo');
  assert.ok(reviewIssues.some((i) => i.id === 'marks-total'), 'Should flag total marks vs Full Marks mismatch');
}

// 21. Word (.docx) Export Page Setup & 2-up A4 Landscape Parity
{
  const { computeDocxPageSetup } = await import('../src/export/docx.ts');
  const base = createSamplePaper();

  const a4p = computeDocxPageSetup({
    ...base,
    settings: { ...base.settings, size: 'A4', orientation: 'portrait', twoUpLandscape: false, marginMm: 12 },
  });
  assert.equal(a4p.twoUp, false);
  assert.equal(a4p.widthMm, 210);
  assert.equal(a4p.heightMm, 297);
  assert.equal(a4p.isLandscape, false);
  assert.equal(a4p.marginMm, 12);

  const a4l = computeDocxPageSetup({
    ...base,
    settings: { ...base.settings, size: 'A4', orientation: 'landscape', twoUpLandscape: false, marginMm: 10 },
  });
  assert.equal(a4l.widthMm, 297);
  assert.equal(a4l.heightMm, 210);
  assert.equal(a4l.isLandscape, true);

  const a5p = computeDocxPageSetup({
    ...base,
    settings: { ...base.settings, size: 'A5', orientation: 'portrait', twoUpLandscape: false, marginMm: 8 },
  });
  assert.equal(a5p.widthMm, 148);
  assert.equal(a5p.heightMm, 210);

  const b5p = computeDocxPageSetup({
    ...base,
    settings: { ...base.settings, size: 'B5', orientation: 'portrait', twoUpLandscape: false, marginMm: 10 },
  });
  assert.equal(b5p.widthMm, 176);
  assert.equal(b5p.heightMm, 250);

  const twoUp = computeDocxPageSetup({
    ...base,
    settings: { ...base.settings, size: 'A5', orientation: 'portrait', twoUpLandscape: true, marginMm: 15 },
  });
  assert.equal(twoUp.twoUp, true, '2-up mode must be flagged');
  assert.equal(twoUp.widthMm, 297, '2-up Word export must use A4 Landscape width');
  assert.equal(twoUp.heightMm, 210, '2-up Word export must use A4 Landscape height');
  assert.equal(twoUp.isLandscape, true, '2-up Word export must force landscape orientation');
  assert.equal(twoUp.marginMm, 6, '2-up Word export must use 6mm print margins');
  assert.equal(twoUp.halfSheetWidthMm, (297 - 12 - 8) / 2, 'Each half-sheet must be 138.5mm wide');
}

// 22. Live Paper Quality Checks for [??] OCR Markers & Unbalanced $LaTeX$
{
  const base = createSamplePaper();
  const dirtyPaper = {
    ...base,
    fullMarks: 4,
    questions: [
      {
        id: 'q_ocr',
        kind: 'short' as const,
        text: 'Read the word [??] and define it.',
        marks: 2,
      },
      {
        id: 'q_math',
        kind: 'mcq' as const,
        text: 'Evaluate $\\frac{3}{4} + \\frac{1}{2}',
        options: ['5/4', '1', '3/2', '2'],
        answerIndex: 0,
        marks: 2,
      },
    ],
  };
  const dirtyReport = evaluatePaperQuality(dirtyPaper);
  assert.equal(dirtyReport.allPassed, false, 'Dirty paper must not report allPassed');
  assert.equal(dirtyReport.uncertainOcrCount, 1, 'Should flag [??] uncertain OCR marker');
  assert.equal(dirtyReport.unbalancedMathCount, 1, 'Should flag unbalanced $ math delimiter');

  const cleanPaper = {
    ...dirtyPaper,
    questions: [
      { ...dirtyPaper.questions[0], text: 'Read the word photosynthesis and define it.' },
      { ...dirtyPaper.questions[1], text: 'Evaluate $\\frac{3}{4} + \\frac{1}{2}$' },
    ],
  };
  const cleanReport = evaluatePaperQuality(cleanPaper);
  assert.equal(cleanReport.uncertainOcrCount, 0);
  assert.equal(cleanReport.unbalancedMathCount, 0);
  assert.equal(cleanReport.allPassed, true, 'Fixed paper should pass all checks');
}

// ---------------------------------------------------------------------------
// 23. Durable support store helpers & idempotent migration planning
// ---------------------------------------------------------------------------
{
  const h1 = hashSessionToken('a'.repeat(64));
  const h2 = hashSessionToken('b'.repeat(64));
  assert.equal(h1.length, 64, 'SHA-256 hex digest must be 64 chars');
  assert.notEqual(h1, h2);
  assert.equal(h1, hashSessionToken('a'.repeat(64)), 'Hash must be deterministic');

  const solvedLegacy = normalizeLegacyTicket({ id: 't_1', ticketCode: 'TKT-1001', status: 'solved', message: 'Done' });
  assert.equal(solvedLegacy.incomingSeq, 1);
  assert.equal(solvedLegacy.readThroughSeq, 1, 'Solved legacy ticket defaults to read');
  assert.equal(solvedLegacy.version, 1);

  const openLegacy = normalizeLegacyTicket({ id: 't_2', ticketCode: 'TKT-1002', status: 'open', message: 'Help' });
  assert.equal(openLegacy.readThroughSeq, 0, 'Open legacy ticket defaults to unread');

  const plan = planSupportMigration({
    nextTicketSeq: 1002,
    tickets: [
      { id: 't_1', ticketCode: 'TKT-1001', status: 'solved', message: 'First', contact: '', type: 'bug', adminNote: '', createdAt: '', updatedAt: '', solvedAt: null, smtpSent: false, hasPaperSnapshot: false, hasScreenshot: false, idempotencyKey: 'idem-1' },
      { id: 't_1', ticketCode: 'TKT-1001', status: 'solved', message: 'Dup ID', contact: '', type: 'bug', adminNote: '', createdAt: '', updatedAt: '', solvedAt: null, smtpSent: false, hasPaperSnapshot: false, hasScreenshot: false },
      { id: 't_3', ticketCode: 'TKT-1009', status: 'open', message: 'Dup idem', contact: '', type: 'bug', adminNote: '', createdAt: '', updatedAt: '', solvedAt: null, smtpSent: false, hasPaperSnapshot: false, hasScreenshot: false, idempotencyKey: 'idem-1' },
      { id: 't_4', ticketCode: 'TKT-1015', status: 'in_progress', message: 'Active', contact: '', type: 'other', adminNote: '', createdAt: '', updatedAt: '', solvedAt: null, smtpSent: false, hasPaperSnapshot: false, hasScreenshot: false },
    ],
  });
  assert.equal(plan.totalSource, 4);
  assert.equal(plan.totalNormalized, 2, 'Should deduplicate duplicate id and idempotencyKey');
  assert.equal(plan.dedupedCount, 2);
  assert.equal(plan.nextTicketSeq, 1016, 'nextTicketSeq must advance past highest TKT number');
  assert.deepEqual(plan.byStatus, { open: 0, in_progress: 1, solved: 1 });

  const summary = computeTicketSummary(plan.tickets);
  assert.equal(summary.unread, 1);
  assert.equal(summary.unresolved, 1);
  assert.equal(summary.inProgress, 1);
  assert.equal(summary.solved, 1);
}

console.log('ALL_GOLDEN_CHECKS_PASSED');
