import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Logo } from "@/components/ui/display";
import { COUNSEL_NOTES, LEGAL_VERSION, type Block, type LegalDoc } from "@/lib/legal";

// A [placeholder], allowing one level of brackets inside, e.g. "[the greater of ₦[amount] or …]".
const PLACEHOLDER = /(\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\])/g;

/** Highlights the [placeholders] still to fill in, so they're easy to spot in review. */
function Text({ children }: { children: string }) {
  return (
    <>
      {children.split(PLACEHOLDER).map((part, i) =>
        i % 2 ? (
          <mark key={i} className="rounded bg-danfo-soft px-1 font-semibold text-ink">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border-l-4 border-danfo bg-surface-2 px-3.5 py-2.5 text-[0.88rem]">
      <b>Note for counsel: </b>
      {children}
    </p>
  );
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === "string") {
    return (
      <p>
        <Text>{block}</Text>
      </p>
    );
  }
  if ("list" in block) {
    return (
      <ul className="grid list-disc gap-1.5 pl-5 marker:text-muted">
        {block.list.map((item) => (
          <li key={item}>
            <Text>{item}</Text>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Note>
      <Text>{block.note}</Text>
    </Note>
  );
}

/** Terms of Service and Privacy Policy pages, rendered from lib/legal.ts. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  const other = doc.slug === "terms" ? { href: "/privacy", label: "Privacy Policy" } : { href: "/terms", label: "Terms of Service" };
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" aria-label="Maza-Maza home">
            <Logo dark={false} />
          </Link>
          <nav className="flex gap-4 text-[0.9rem] font-semibold" aria-label="Legal">
            <Link href="/terms" aria-current={doc.slug === "terms" ? "page" : undefined} className="aria-[current=page]:underline">
              Terms
            </Link>
            <Link href="/privacy" aria-current={doc.slug === "privacy" ? "page" : undefined} className="aria-[current=page]:underline">
              Privacy
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 pb-[calc(32px+env(safe-area-inset-bottom))] text-[0.98rem] leading-relaxed">
        <p className="rounded-2xl bg-danfo px-4 py-3 text-[0.9rem] font-semibold text-on-danfo" role="note">
          Draft for legal review. This is not yet in force. Highlighted text is still to be filled in.
        </p>
        <div className="grid gap-2">
          <h1 className="font-display text-[2rem] leading-tight font-bold tracking-tight">{doc.title}</h1>
          <p className="text-[0.86rem] text-muted">{LEGAL_VERSION}</p>
          <p>{doc.intro}</p>
        </div>

        <nav aria-label="Contents" className="rounded-2xl border-[1.5px] border-line bg-surface p-4">
          <h2 className="mb-2 font-bold">Contents</h2>
          <ol className="grid list-decimal gap-1 pl-5 text-[0.92rem] sm:grid-cols-2 sm:gap-x-6">
            {doc.sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((s, i) => (
          <section key={s.id} id={s.id} className="grid scroll-mt-4 gap-3">
            <h2 className="text-[1.2rem] font-bold tracking-tight">
              {i + 1}. {s.title}
            </h2>
            {s.blocks.map((b, j) => (
              <BlockView key={j} block={b} />
            ))}
          </section>
        ))}

        <section className="grid gap-3 rounded-2xl border-[1.5px] border-dashed border-line p-4">
          <h2 className="font-bold">Notes for counsel (both documents)</h2>
          <ul className="grid list-disc gap-1.5 pl-5 text-[0.92rem]">
            {COUNSEL_NOTES.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>

        <p className="text-[0.92rem]">
          See also our{" "}
          <Link href={other.href} className="font-bold underline">
            {other.label}
          </Link>
          .
        </p>
      </main>
    </div>
  );
}
