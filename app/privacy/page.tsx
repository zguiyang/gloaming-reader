import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { env } from '@/server/infra/config/env';

import { LegalPageShell } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Privacy Policy' };

const SUPPORT_EMAIL = 'zhaoguiyang18@outlook.com';

export default function PrivacyPage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }

  return (
    <LegalPageShell title="Privacy Policy" updated="Last updated: December 13, 2026">
      <section className="flex flex-col gap-3">
        <h2>What we store</h2>
        <ul className="flex flex-col gap-2">
          <li>Account identity: username, email, and sign-in metadata.</li>
          <li>Reading data: your library entries, reading progress, and personal tags.</li>
          <li>AI conversations and translations you create in the reader, so history stays available to you.</li>
          <li>Technical logs: request metadata for AI and speech calls, including error details.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>How we use it</h2>
        <p>
          To run the reader, keep your history available, enforce fair-use quotas, secure the service, and diagnose
          failures. We do not run advertising and we do not sell personal data.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Third-party processors</h2>
        <ul className="flex flex-col gap-2">
          <li>
            <strong>AI model providers</strong> receive the text you send for assistance or translation, together with
            surrounding context and instructions, to generate the response. Depending on the model selected for each
            feature, requests go to OpenAI (GPT models), Anthropic (Claude models), Google (Gemini models), or a
            provider using an OpenAI-compatible API such as DeepSeek or Qwen. The active models are shown in the app
            under Reading settings → Reading capabilities.
          </li>
          <li>
            <strong>Microsoft Azure Speech</strong> synthesizes audio from the text you choose to listen to.
          </li>
          <li>
            <strong>Email delivery</strong> handles sign-in and account messages.
          </li>
          <li>
            <strong>Payment platform</strong> (Waffo) processes checkout, subscription billing, and payment details;
            card data never reaches our servers.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Retention and deletion</h2>
        <p>
          Data is kept while your account exists. Deleting a work removes its stored content. To delete your account and
          associated data, contact <strong>{SUPPORT_EMAIL}</strong>.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Cookies</h2>
        <p>
          We use a session cookie for sign-in and a local preference for the interface language. No advertising trackers
          are used.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Contact</h2>
        <p>
          Privacy questions: <strong>{SUPPORT_EMAIL}</strong>
        </p>
      </section>
    </LegalPageShell>
  );
}
