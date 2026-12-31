import AuthCard from "./AuthCard";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <AuthCard>
      <div className="mb-7 space-y-1.5 text-center">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#111111]">Sign in</h1>
        <p className="text-[14px] text-[#6B6A65]">Use the details your administrator gave you.</p>
      </div>
      <LoginForm />
    </AuthCard>
  );
}
