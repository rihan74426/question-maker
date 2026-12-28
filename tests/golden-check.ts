import assert from 'node:assert/strict';
import {
  buildGeneratePrompts,
  extractJsonObjectFromText,
  isBlurryOCRText,
  validateGenerateRequest,
  validateGeneratedPaper,
} from '../src/ai/contract.ts';
import { contractQuestionToPaperQuestion, normalizeAIQuestions } from '../src/ai/client.ts';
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
import { parsePaperJson } from '../src/export/html.ts';
import {
  DEFAULT_TEXT_FALLBACK_MODELS,
  DEFAULT_VISION_FALLBACK_MODELS,
  isValidModelSlug,
  normalizeModelList,
  parseCsvModelList,
} from '../src/ai/models.ts';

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
        ],
      },
      req.value
    );
    assert.equal(badBlank.ok, true, 'Fill-in with extra blanks should normalize safely instead of discarding the paper');
    assert.equal(
      (badBlank.paper.questions[0].text.match(/___/g) ?? []).length,
      1,
      'Normalized fill-in must contain exactly one ___ blank'
    );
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
    'particle-ai/particle-1:free',
    'Vision fallback chain should start with fast live-verified Particle 1'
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

console.log('ALL_GOLDEN_CHECKS_PASSED');
