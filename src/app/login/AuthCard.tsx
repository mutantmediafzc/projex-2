import Image from "next/image";

/** The card the sign-in and password reset screens sit in, on Cream's own background. */
export default function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="cream-canvas fixed inset-0 z-0 flex items-center justify-center overflow-y-auto px-4 py-10">
      <div className="portal-rise w-full max-w-[420px] rounded-[28px] border border-[#ECEAE4] bg-white px-7 py-9 shadow-[0_1px_2px_rgba(17,17,17,0.04),0_24px_60px_rgba(17,17,17,0.08)] sm:px-9">
        <div className="mb-7 flex justify-center">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} priority className="h-7 w-auto" />
        </div>
        {children}
      </div>
    </div>
  );
}
