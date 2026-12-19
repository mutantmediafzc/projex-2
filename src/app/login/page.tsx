import Image from "next/image";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center">
      <div className="w-full max-w-md rounded-3xl border border-white/70 bg-white/90 p-6 text-sm shadow-[0_22px_50px_rgba(15,23,42,0.18)] backdrop-blur-xl">
        <div className="mb-5 flex items-center justify-between gap-4">
          <Image
            src="/logos/cream-logo.png"
            alt="Cream logo"
            width={1200}
            height={256}
            className="h-8 w-auto"
          />
          <Image
            src="/logos/mutant-logo.avif"
            alt="Maison Tōa logo"
            width={96}
            height={32}
            className="h-7 w-auto"
          />
        </div>
        <div className="mb-5 space-y-1 text-center">
          <h1 className="text-base font-semibold text-slate-900">
            Sign in to your CRM
          </h1>
          <p className="text-xs text-slate-500">
            Use the credentials provided by your administrator.
          </p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
