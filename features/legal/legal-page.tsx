import Link from 'next/link';
import type { ReactNode } from 'react';

import { APP_NAME } from '@/constants';

/** Static legal copy for the hosted instance; self-hosted deployments never render these pages. */
export function LegalPageShell({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="relative z-10 flex min-h-full flex-1 flex-col">
      <header className="border-b border-outline-variant bg-background">
        <div className="mx-auto flex w-full max-w-[820px] items-center justify-between gap-4 px-6 py-5">
          <Link href="/" className="font-heading text-lg font-semibold text-foreground">
            {APP_NAME}
          </Link>
          <span className="font-sans text-xs text-muted-foreground">{updated}</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[820px] flex-1 px-6 py-14">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">{title}</h1>
        <article className="mt-8 flex flex-col gap-5 font-sans text-sm leading-7 text-muted-foreground [&_h2]:mt-3 [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-foreground">
          {children}
        </article>
      </main>
    </div>
  );
}
