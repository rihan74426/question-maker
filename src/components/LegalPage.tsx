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
