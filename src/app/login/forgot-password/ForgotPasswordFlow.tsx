"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseClient } from "@/lib/supabaseClient";

type Step = "email" | "code" | "password";

const input = "block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-olive focus:outline-none";
const label = "mb-1.5 block text-xs font-medium text-slate-600";
const primary = "inline-flex h-11 w-full items-center justify-center rounded-full bg-brand-brown px-4 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";

async function post(path: string, body: Record<string, string>) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data } as { ok: boolean; data: { error?: string; retryAfter?: number; email?: string } };
}

export default function ForgotPasswordFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    setBusy(true);
    const { ok, data } = await post("/api/auth/forgot-password", { email });
    setBusy(false);
    if (!ok) {
      setError(data.error ?? "Something went wrong. Try again.");
      if (data.retryAfter) setCooldown(data.retryAfter);
      return;
    }
    setCode("");
    setStep("code");
    setCooldown(60);
    setNotice(`We sent a 6-digit code to ${email.trim()}. It works for 10 minutes.`);
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const { ok, data } = await post("/api/auth/verify-reset-code", { email, code });
    setBusy(false);
    if (!ok) {
      setError(data.error ?? "That code is not right.");
      return;
    }
    setNotice(null);
    setStep("password");
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    const { ok, data } = await post("/api/auth/reset-password", { email, code, password });
    if (!ok) {
      setBusy(false);
      setError(data.error ?? "Could not change the password.");
      if (data.error?.includes("expired") || data.error?.includes("new code")) setStep("code");
      return;
    }
    const { error: signInError } = await supabaseClient.auth.signInWithPassword({ email: data.email ?? email.trim(), password });
    if (signInError) {
      setBusy(false);
      setNotice("Your password is changed. Sign in with it now.");
      router.replace("/login");
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  const heading = { email: "Forgot your password?", code: "Check your email", password: "Choose a new password" }[step];
  const sub = {
    email: "Enter the email you sign in with and we'll send you a code.",
    code: notice ?? "Enter the 6-digit code we sent you.",
    password: "Type it twice to make sure it's right.",
  }[step];

  return (
    <div>
      <div className="mb-6 space-y-1 text-center">
        <h1 className="text-lg font-semibold text-slate-900">{heading}</h1>
        <p className="text-sm text-slate-500">{sub}</p>
      </div>

      {step === "email" && (
        <form onSubmit={sendCode} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className={label}>
              Email
            </label>
            <input id="reset-email" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button type="submit" disabled={busy || cooldown > 0} className={primary}>
            {busy ? "Sending..." : cooldown > 0 ? `Send code again in ${cooldown}s` : "Send code"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verifyCode} className="space-y-4">
          <div>
            <label htmlFor="reset-code" className={label}>
              Code
            </label>
            <input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className={`${input} text-center font-mono text-xl tracking-[0.5em]`}
            />
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button type="submit" disabled={busy || code.length !== 6} className={primary}>
            {busy ? "Checking..." : "Continue"}
          </button>
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
                setNotice(null);
              }}
              className="font-semibold text-slate-500 hover:text-slate-800"
            >
              Use a different email
            </button>
            <button type="button" onClick={() => void sendCode()} disabled={busy || cooldown > 0} className="font-semibold text-brand-olive hover:underline disabled:text-slate-400 disabled:no-underline">
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={savePassword} className="space-y-4">
          <div>
            <label htmlFor="new-password" className={label}>
              New password
            </label>
            <input
              id="new-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
            <p className="mt-1 text-[11px] text-slate-400">At least 8 characters.</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className={label}>
              Type it again
            </label>
            <input id="confirm-password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            Show passwords
          </label>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Saving..." : "Save and sign in"}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-xs">
        <Link href="/login" className="font-semibold text-slate-500 hover:text-slate-800">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
