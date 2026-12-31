import Image from "next/image";
import Link from "next/link";

/**
 * The sign-in and password reset screens. Larger screens: a card on Cream's own background. Phones: a full
 * white screen like an app sign-in, everything left-aligned from the top, with a round back button when
 * there is somewhere to go back to.
 */
export default function AuthCard({ children, back }: { children: React.ReactNode; back?: string }) {
  return (
    <div className="cream-canvas fixed inset-0 z-0 flex overflow-y-auto sm:items-center sm:justify-center sm:px-4 sm:py-10">
      <div className="portal-rise w-full bg-white px-6 pb-10 pt-[calc(env(safe-area-inset-top)+1.25rem)] sm:max-w-[420px] sm:rounded-[28px] sm:border sm:border-[#ECEAE4] sm:px-9 sm:py-9 sm:shadow-[0_1px_2px_rgba(17,17,17,0.04),0_24px_60px_rgba(17,17,17,0.08)]">
        <div className="mb-8 flex h-11 items-center sm:hidden">
          {back && (
            <Link href={back} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F4F3EF] text-[#111111]">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m15 18-6-6 6-6" />
              </svg>
            </Link>
          )}
        </div>
        <div className="mb-8 flex justify-start sm:mb-7 sm:justify-center">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} priority className="h-8 w-auto sm:h-7" />
        </div>
        {children}
      </div>
    </div>
  );
}

/** The screen's heading: big and left-aligned on phones, centred in the card on larger screens. */
export function AuthHeading({ title, phoneTitle, sub }: { title: string; phoneTitle?: string; sub: string }) {
  return (
    <div className="mb-8 space-y-2 text-left sm:mb-7 sm:space-y-1.5 sm:text-center">
      <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.035em] text-[#111111] sm:text-[24px] sm:tracking-[-0.02em]">
        <span className="sm:hidden">{phoneTitle ?? title}</span>
        <span className="hidden sm:inline">{title}</span>
      </h1>
      <p className="text-[15px] text-[#6B6A65] sm:text-[14px]">{sub}</p>
    </div>
  );
}
