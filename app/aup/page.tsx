import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { env } from '@/server/infra/config/env';

import { LegalPageShell } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Acceptable Use Policy' };

const SUPPORT_EMAIL = 'zhaoguiyang18@outlook.com';

export default function AupPage() {
  if (!env.BILLING_ENABLED) {
    notFound();
  }

  return (
    <LegalPageShell title="Acceptable Use Policy — AI-Generated Content" updated="Last updated: December 13, 2026">
      <section className="flex flex-col gap-3">
        <h2>Scope</h2>
        <p>
          This policy governs AI-generated content on the hosted Gloaming Reader instance: reading-assistant replies,
          translations, and synthesized speech, together with the prompts and instructions you submit. It supplements
          the Terms of Service. Self-hosted deployments are outside its scope — they are governed by the AGPL-3.0
          license and by the operator of that deployment.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>AI models and services</h2>
        <ul className="flex flex-col gap-2">
          <li>
            <strong>Reading assistance and translation</strong> run on large language models. Depending on the model
            selected for each feature, requests on the hosted instance go to one of: OpenAI GPT models (OpenAI API),
            Anthropic Claude models, Google Gemini models, or a provider using an OpenAI-compatible API such as DeepSeek
            or Qwen.
          </li>
          <li>
            <strong>Speech synthesis</strong> uses Microsoft Azure Speech neural voices.
          </li>
          <li>
            The active model for reading assistance and for translation is shown in the app under Reading settings →
            Reading capabilities. The providers&apos; built-in safety filtering stays enabled.
          </li>
          <li>
            AI output is generated automatically, may be inaccurate or incomplete, and is presented in the app as
            AI-generated content. Verify anything important before relying on it.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Prohibited content</h2>
        <p>You may not use prompts, instructions, or the AI features to generate, request, or spread:</p>
        <ul className="flex flex-col gap-2">
          <li>Pornography or NSFW content.</li>
          <li>Violence or gore.</li>
          <li>Hate speech.</li>
          <li>Child-unsafe content, including child sexual abuse material (CSAM).</li>
          <li>Deepfakes or impersonation of real people.</li>
          <li>Content that infringes copyrights or trademarks.</li>
        </ul>
        <p>
          Also prohibited: using the AI features to harass or defraud others, to mass-generate misinformation or spam,
          or to submit jailbreak prompts that try to bypass provider safety measures.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Content moderation</h2>
        <ul className="flex flex-col gap-2">
          <li>
            <strong>Upstream safety filtering:</strong> requests are processed by the provider of the selected model
            with its safety systems enabled. We do not disable them, and we do not offer raw, unfiltered model access.
          </li>
          <li>
            <strong>Logging and quotas:</strong> AI and speech requests are logged with request metadata, and per-plan
            quotas and rate limits restrict automated or bulk abuse.
          </li>
          <li>
            <strong>Human review:</strong> reports of violating content are reviewed manually, and confirmed violations
            are actioned under the enforcement ladder below.
          </li>
          <li>
            <strong>Content removal:</strong> AI conversations, translations, or other stored content that violates this
            policy may be deleted.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Reporting</h2>
        <p>
          If AI-generated content on the hosted instance violates this policy — or you encounter output that is harmful,
          abusive, or infringing — email <strong>{SUPPORT_EMAIL}</strong>. Include what the content was, where it
          appeared (for example a reading-assistant reply or a translation), approximately when it happened, and a
          screenshot if possible. Reports are handled confidentially. We aim to acknowledge reports within five business
          days, prioritizing child-safety and credible-threat reports. Deliberately false or abusive reports may
          themselves be actioned.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Enforcement</h2>
        <p>Confirmed violations may lead to one or more of the following, proportionate to severity and repetition:</p>
        <ul className="flex flex-col gap-2">
          <li>Warning.</li>
          <li>Removal of the violating content.</li>
          <li>Quota reset or feature restriction.</li>
          <li>Temporary account suspension.</li>
          <li>Permanent account termination.</li>
          <li>Referral to law enforcement where required by law.</li>
        </ul>
        <p>
          Zero-tolerance content — CSAM, credible threats, or incitement to violence — leads to immediate termination
          and, where appropriate, a report to the authorities.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Appeals</h2>
        <p>
          If you believe an enforcement action was mistaken, email <strong>{SUPPORT_EMAIL}</strong> within 30 days of
          the notice with your account and the context. The decision is re-examined and answered in writing.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2>Changes and contact</h2>
        <p>
          Material changes appear on this page with a new date. Questions and reports: <strong>{SUPPORT_EMAIL}</strong>
        </p>
      </section>
    </LegalPageShell>
  );
}
