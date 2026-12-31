import AuthCard from "../AuthCard";
import ForgotPasswordFlow from "./ForgotPasswordFlow";

export default function ForgotPasswordPage() {
  return (
    <AuthCard back="/login">
      <ForgotPasswordFlow />
    </AuthCard>
  );
}
