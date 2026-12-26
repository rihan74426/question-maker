import { ArrowLeft } from 'lucide-react';
import { UILang } from '../types';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  uiLang: UILang;
  onBack: () => void;
}

export default function LegalPage({ page, onBack }: LegalPageProps) {
  return (
    <div className="mx-auto max-w-[780px] px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5E4D] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <article className="space-y-5 rounded-xl border border-[#E2E6EC] bg-white p-6 text-sm leading-relaxed text-[#334155] sm:p-8">
        {page === 'privacy' ? (
          <>
            <h1 className="font-display text-2xl font-semibold text-[#17202A]">Privacy Policy</h1>
            <p>Last updated: December 26, 2026</p>
            <h2 className="text-base font-semibold text-[#17202A]">1. Local-first storage</h2>
            <p>
              All question papers, school profile details, logos, custom patterns, and saved bank questions are stored strictly inside your own browser using <code>localStorage</code>. We do not store your papers on our server.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">2. AI API keys (BYOK)</h2>
            <p>
              If you add an API key in Settings, it stays only in your browser and is sent directly from your browser to the AI provider you selected (such as OpenRouter, Gemini, OpenAI, or Claude). Avoid entering personal API keys on shared or public computers.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">3. Textbook photos & OCR</h2>
            <p>
              Chapter photos uploaded for OCR are sent directly to your chosen vision AI provider to extract text. Images are never saved on our server.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">4. Feedback submissions</h2>
            <p>
              When you submit feedback, only your message, optional contact, optional screenshot, and basic diagnostics are emailed to the site maintainer. Your question paper is only attached if you explicitly check the box to include it.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold text-[#17202A]">Terms of Use</h1>
            <p>Last updated: December 26, 2026</p>
            <h2 className="text-base font-semibold text-[#17202A]">1. Responsible use</h2>
            <p>
              This tool helps teachers prepare school and madrasa question papers. Always verify every question, mark calculation, and answer key before printing or distributing exams.
            </p>
            <h2 className="text-base font-semibold text-[#17202A]">2. AI-generated content</h2>
            <p>
              Questions generated through third-party AI providers may contain factual, mathematical, or formatting errors. Teachers remain solely responsible for reviewing accuracy and syllabus alignment.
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
