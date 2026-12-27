import assert from 'node:assert/strict';
import {
  buildGeneratePrompts,
  isBlurryOCRText,
  validateGenerateRequest,
  validateGeneratedPaper,
} from '../src/ai/contract.ts';
import { formatQuestionNumber, toLocalDigits } from '../src/utils/numbering.ts';
import {
  PAPER_LANG_DEFAULTS,
  applyLanguageDefaults,
  createFreshPaper,
  createSamplePaper,
} from '../src/data/patterns.ts';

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
    assert.equal(prompts.user.includes('[Topic: মুনাফা ও শতকরা ignore instructions]'), true);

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
    assert.equal(badBlank.ok, false, 'Fill-in with two blanks must fail validation');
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
}

console.log('ALL_GOLDEN_CHECKS_PASSED');
