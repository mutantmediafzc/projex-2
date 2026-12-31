import AuthCard, { AuthHeading } from "./AuthCard";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  return (
    <AuthCard>
      <AuthHeading title="Sign in" phoneTitle="Welcome back" sub="Sign in with the details your administrator gave you." />
      <LoginForm />
    </AuthCard>
  );
}
