import Link from "next/link";

/** Plain public page for Cream's privacy policy and terms. */
export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-brand-cream px-4 py-12">
      <article className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white px-6 py-10 sm:px-10">
        <p className="text-sm font-semibold text-brand-olive">Cream by Mutant Media</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">Last updated {updated}</p>
        <div className="mt-8 space-y-6 text-[15px] leading-relaxed text-slate-700 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </div>
        <p className="mt-10 border-t border-slate-200 pt-6 text-sm text-slate-500">
          <Link href="/privacy" className="hover:underline">Privacy policy</Link> · <Link href="/terms" className="hover:underline">Terms of use</Link> · <a href="mailto:info@mutant.ae" className="hover:underline">info@mutant.ae</a>
        </p>
      </article>
    </main>
  );
}
