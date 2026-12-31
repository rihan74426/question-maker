import { useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2, Sparkles, X } from 'lucide-react';
import { AISettings, PaperLang, PaperPurpose, PaperQuestion, QuestionPaper, UILang } from '../types';
import { AIProgressEvent, FriendlyAIError, generateQuestionsJSON } from '../ai/client';
import { buildAIContext, classifyAIError } from '../ai/context';
import { PendingQuestionAIDiff, computeQuestionDiff } from '../domain/aiDiffs';
import { getPaperRevision } from '../domain/paperEngine';

type QuestionAIActionId = 'easier' | 'harder' | 'polish' | 'explain' | 'rewrite';

interface QuestionAIActionsProps {
  paper?: QuestionPaper;
  question: PaperQuestion;
  qLang: PaperLang;
  uiLang: UILang;
  paperPurpose: PaperPurpose;
  aiSettings: AISettings;
  onApplyPatch: (patch: Partial<PaperQuestion>) => void;
  onOpenAISettings?: () => void;
}

const ACTION_LABELS: Record<QuestionAIActionId, { bn: string; en: string; ar: string }> = {
  easier: { bn: 'সহজ', en: 'Easier', ar: 'أسهل' },
  harder: { bn: 'কঠিন', en: 'Harder', ar: 'أصعب' },
  polish: { bn: 'সুন্দর ভাষা', en: 'Polish', ar: 'تحسين' },
  explain: { bn: 'উত্তর/ব্যাখ্যা', en: 'Explain', ar: 'شرح' },
  rewrite: { bn: 'নতুন প্রশ্ন', en: 'Rewrite', ar: 'إعادة صياغة' },
};

function buildQuestionActionPrompt(
  q: PaperQuestion,
  action: QuestionAIActionId,
  qLang: PaperLang
): string {
  const serialized = JSON.stringify({
    kind: q.kind,
    text: q.text,
    marks: q.marks,
    options: q.options,
    answerIndex: q.answerIndex,
    parts: q.parts?.map((p) => ({ label: p.label, text: p.text, marks: p.marks })),
    answerText: q.answerText,
    statements: q.statements,
    statementPrompt: q.statementPrompt,
    subItems: q.subItems?.map((s) => ({ text: s.text, marks: s.marks })),
    wordList: q.wordList,
    tableHeaders: q.tableHeaders,
    tableRows: q.tableRows,
    passageTitle: q.passageTitle,
    passageBody: q.passageBody,
  });

  const langLabel = qLang === 'bn' ? 'Bangla' : qLang === 'ar' ? 'Arabic' : 'English';

  const directive =
    action === 'easier'
      ? 'Rewrite this single question so it is easier and clearer for average students while keeping the same kind, marks, and language.'
      : action === 'harder'
      ? 'Rewrite this single question so it tests deeper understanding and is more challenging while keeping the same kind, marks, and language.'
      : action === 'polish'
      ? 'Fix grammar, spelling, punctuation, and exam-style clarity for this single question without changing its meaning, answer, or marks.'
      : action === 'explain'
      ? 'Keep the question text and options exactly as-is, and write a clear concise answerKey / explanation in the "answerText" field.'
      : 'Write a fresh alternative question on the same topic/concept with the exact same kind, marks, and structure.';

  return `${directive}\nReturn ONLY valid JSON with a "questions" array containing EXACTLY 1 item matching the same kind ("${q.kind}") in ${langLabel}.\nOriginal question:\n${serialized}`;
}

export default function QuestionAIActions({
  paper,
  question,
  qLang,
  uiLang,
  paperPurpose,
  aiSettings,
  onApplyPatch,
  onOpenAISettings,
}: QuestionAIActionsProps) {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<QuestionAIActionId | null>(null);
  const [progressDetail, setProgressDetail] = useState<string | null>(null);
  const [pendingDiff, setPendingDiff] = useState<
    (PendingQuestionAIDiff & { baseRevision?: number; originalSnapshot: string }) | null
  >(null);
  const [error, setError] = useState<{ msg: string; needsKey?: boolean; action?: QuestionAIActionId; retryable?: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (question.kind === 'section' || question.kind === 'drawing') return null;

  const currentSnapshot = JSON.stringify({
    text: question.text,
    marks: question.marks,
    options: question.options,
    answerIndex: question.answerIndex,
    answerText: question.answerText,
  });

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusyAction(null);
    setProgressDetail(null);
  };

  const runAction = async (action: QuestionAIActionId) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setError(null);
    setBusyAction(action);
    setProgressDetail(
      uiLang === 'bn'
        ? 'সার্ভারের সাথে সংযোগ হচ্ছে…'
        : uiLang === 'ar'
        ? 'جارٍ الاتصال بالخادم…'
        : 'Connecting to AI server…'
    );
    const snapshotAtStart = currentSnapshot;
    const baseRevision = paper ? getPaperRevision(paper) : undefined;
    try {
      const useCustomKey = Boolean(aiSettings.apiKey.trim());
      const basePrompt = buildQuestionActionPrompt(question, action, qLang);
      const ctx = paper
        ? buildAIContext(paper, {
            scope: 'question',
            targetIds: [question.id],
            prompt: basePrompt,
          })
        : null;
      const contextPrefix = ctx
        ? `[Context: Class="${ctx.className || 'General'}", Subject="${ctx.subject || 'General'}", Scope="question", ReqId="${ctx.requestId}"]\n`
        : '';
      const res = await generateQuestionsJSON(
        aiSettings,
        `${contextPrefix}${basePrompt}`,
        qLang,
        paperPurpose,
        useCustomKey,
        {
          signal: ctrl.signal,
          onProgress: (evt: AIProgressEvent) => {
            if (evt.detail) {
              setProgressDetail(evt.detail);
            } else if (evt.model && evt.attempt && evt.total) {
              const label = evt.model.split('/').pop()?.replace(/:free$/i, '') ?? evt.model;
              setProgressDetail(`Backup ${evt.attempt}/${evt.total}: ${label}…`);
            }
          },
        }
      );
      if (ctrl.signal.aborted) return;
      const updated = res.questions[0];
      if (!updated) throw new Error('No updated question returned.');

      let patch: Partial<PaperQuestion> = {};
      if (action === 'explain') {
        const explanation = (updated.answerText || updated.text || '').trim();
        if (explanation) {
          patch = { answerText: explanation };
        }
      } else {
        patch = {
          text: updated.text || question.text,
          answerText: updated.answerText ?? question.answerText,
          source: 'ai',
        };
        if (question.kind === 'mcq' && updated.options?.length === 4) {
          patch.options = updated.options;
          if (typeof updated.answerIndex === 'number') {
            patch.answerIndex = updated.answerIndex;
          }
        }
        if (question.kind === 'cq' && updated.parts && updated.parts.length > 0) {
          patch.parts = updated.parts;
          patch.marks = updated.parts.reduce((s, p) => s + p.marks, 0);
        }
        if (updated.statements && updated.statements.length > 0) {
          patch.statements = updated.statements;
        }
        if (updated.statementPrompt) {
          patch.statementPrompt = updated.statementPrompt;
        }
        if (question.kind === 'group') {
          if (updated.subItems && updated.subItems.length > 0) {
            patch.subItems = updated.subItems;
          }
          if (typeof updated.wordList === 'string' && updated.wordList.trim()) {
            patch.wordList = updated.wordList;
          }
        }
        if (question.kind === 'table') {
          if (updated.tableHeaders && updated.tableHeaders.length > 0) {
            patch.tableHeaders = updated.tableHeaders;
          }
          if (updated.tableRows && updated.tableRows.length > 0) {
            patch.tableRows = updated.tableRows;
          }
        }
        if (question.kind === 'passage') {
          if (typeof updated.passageTitle === 'string' && updated.passageTitle.trim()) {
            patch.passageTitle = updated.passageTitle;
          }
          if (typeof updated.passageBody === 'string' && updated.passageBody.trim()) {
            patch.passageBody = updated.passageBody;
          }
        }
      }

      const changes = computeQuestionDiff(question, patch);
      if (changes.length === 0) {
        setError({
          msg:
            uiLang === 'bn'
              ? 'AI কোনো নতুন পরিবর্তন প্রস্তাব করেনি।'
              : uiLang === 'ar'
              ? 'لم يقترح الذكاء الاصطناعي أي تغيير.'
              : 'No change suggested.',
        });
      } else {
        setPendingDiff({
          questionId: question.id,
          actionLabel: ACTION_LABELS[action][uiLang],
          original: question,
          proposedPatch: patch,
          changes,
          baseRevision,
          originalSnapshot: snapshotAtStart,
        });
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return;
      }
      const needsKey =
        err instanceof FriendlyAIError &&
        (err.code === 'ai_not_configured' || err.code === 'daily_quota_reached');
      if (err instanceof FriendlyAIError) {
        setError({
          msg: err.message,
          needsKey,
          retryable: err.retryable,
          action,
        });
      } else {
        const classified = classifyAIError(err);
        setError({
          msg: classified.userMessage,
          needsKey: classified.code === 'no_key',
          retryable: classified.retryable,
          action,
        });
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
      }
      setBusyAction(null);
      setProgressDetail(null);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={uiLang === 'bn' ? 'AI দিয়ে উন্নত করুন' : uiLang === 'ar' ? 'تحسين بالذكاء' : 'AI improve question'}
        aria-label="AI actions"
        className="rounded p-1 text-[#0F5E4D] hover:bg-[#F0FDF9]"
      >
        <Sparkles className="h-3.5 w-3.5" />
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-[#0F5E4D]/25 bg-[#F0FDF9]/65 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5E4D]">
          <Sparkles className="h-3 w-3" />
          {uiLang === 'bn' ? 'এই প্রশ্নটি AI দিয়ে:' : uiLang === 'ar' ? 'تحسين هذا السؤال:' : 'Quick AI action:'}
        </span>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          aria-label="Close AI actions"
          className="rounded p-0.5 text-[#5B6575] hover:bg-white"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['easier', 'harder', 'polish', 'explain', 'rewrite'] as QuestionAIActionId[]).map((act) => {
          const isRunning = busyAction === act;
          return (
            <button
              key={act}
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runAction(act)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#0F5E4D]/25 bg-white px-2 py-1 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:opacity-50"
            >
              {isRunning && <Loader2 className="h-3 w-3 animate-spin" />}
              {ACTION_LABELS[act][uiLang]}
            </button>
          );
        })}
      </div>

      {pendingDiff && (() => {
        const hasEditConflict = pendingDiff.originalSnapshot !== currentSnapshot;
        return (
          <div className="space-y-2 rounded-lg border border-[#0F5E4D]/35 bg-white p-2.5 text-[11px]">
            <div className="font-semibold text-[#0F5E4D]">
              {uiLang === 'bn'
                ? `প্রস্তাবিত পরিবর্তন (${pendingDiff.actionLabel})`
                : uiLang === 'ar'
                ? `التغيير المقترح (${pendingDiff.actionLabel})`
                : `Suggested change (${pendingDiff.actionLabel})`}
            </div>
            {hasEditConflict && (
              <div className="flex items-start gap-1.5 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {uiLang === 'bn'
                    ? 'AI চলার সময় এই প্রশ্নটি বদলানো হয়েছে। প্রয়োগের আগে যাচাই করুন।'
                    : uiLang === 'ar'
                    ? 'تم تعديل هذا السؤال أثناء عمل الذكاء الاصطناعي. راجع التغيير قبل تطبيقه.'
                    : 'This question changed while AI was running. Confirm before overwriting.'}
                </span>
              </div>
            )}
            <div className="space-y-1.5">
              {pendingDiff.changes.slice(0, 4).map((ch) => (
                <div key={ch.field} className="space-y-0.5 rounded border border-[#E2E6EC] bg-[#FAFBFD] p-1.5">
                  <div className="text-[10px] font-semibold uppercase text-[#64748B]">{ch.field}</div>
                  <div className="line-through decoration-[#DC2626]/60 text-[#64748B]">{ch.before}</div>
                  <div className="font-medium text-[#0F5E4D]">{ch.after}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onApplyPatch(pendingDiff.proposedPatch);
                  setPendingDiff(null);
                  setOpen(false);
                }}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-[#0F5E4D] px-2.5 py-1 font-medium text-white hover:bg-[#0B4A3C]"
              >
                <Check className="h-3 w-3" />
                {hasEditConflict
                  ? uiLang === 'bn'
                    ? 'তবুও বসান'
                    : uiLang === 'ar'
                    ? 'تطبيق رغم التعديل'
                    : 'Overwrite anyway'
                  : uiLang === 'bn'
                  ? 'গ্রহণ করুন'
                  : uiLang === 'ar'
                  ? 'قبول'
                  : 'Accept'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingDiff(null);
                }}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1 font-medium text-[#475569] hover:bg-[#F8FAFC]"
              >
                <X className="h-3 w-3" />
                {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'رفض' : 'Reject'}
              </button>
            </div>
          </div>
        );
      })()}

      {busyAction && (
        <div role="status" aria-live="polite" className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#0F5E4D]">
          <span className="flex min-w-0 items-center gap-1.5">
            <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
            <span className="truncate">{progressDetail || 'Working…'}</span>
          </span>
          <button
            type="button"
            onClick={handleCancel}
            className="shrink-0 rounded border border-[#DCE1E8] bg-white px-2 py-0.5 text-[10px] font-medium text-[#475569] hover:bg-[#F8FAFC]"
          >
            {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#991B1B]">
          <span>{error.msg}</span>
          {error.action && !error.needsKey && error.retryable !== false && busyAction === null && (
            <button
              type="button"
              onClick={() => void runAction(error.action!)}
              className="font-semibold underline hover:text-[#7F1D1D]"
            >
              {uiLang === 'bn' ? 'আবার চেষ্টা' : uiLang === 'ar' ? 'إعادة المحاولة' : 'Try Again'}
            </button>
          )}
          {error.needsKey && onOpenAISettings && (
            <button
              type="button"
              onClick={onOpenAISettings}
              className="font-semibold underline"
            >
              {uiLang === 'bn' ? 'AI সেটিংস খুলুন' : uiLang === 'ar' ? 'فتح إعدادات AI' : 'Open AI Settings'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
