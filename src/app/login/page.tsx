import Image from "next/image";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] w-full items-center justify-center">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-7 py-8 shadow-[0_18px_40px_rgba(60,40,20,0.08)]">
        <div className="mb-6 flex justify-center">
          <Image src="/logos/cream-logo.png" alt="Cream" width={1200} height={255} priority className="h-6 w-auto" />
        </div>
        <div className="mb-6 space-y-1 text-center">
          <h1 className="text-lg font-semibold text-slate-900">Sign in</h1>
          <p className="text-sm text-slate-500">Use the details your administrator gave you.</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
