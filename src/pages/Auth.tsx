import { useState } from "react";
import { useNavigate, useSearchParams } from "@/lib/router-compat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import { wpRequestPasswordReset } from "@/services/wp-auth";
import { safeNextPath, withNext } from "@/lib/return-path";
import { BrandMark } from "@/components/BrandMark";
import { Checkbox } from "@/components/ui/checkbox";

export default function Auth() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode") === "signup" ? "signup" : "login";
  // A page that sent the visitor here to sign in (e.g. a group link) — return to it.
  const nextPath = safeNextPath(searchParams.get("next"));
  const navigate = useNavigate();
  const { login, signup } = useAuth();
  const site = useSite();
  const { toast } = useToast();
  const { t } = useTranslation();

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupPassword2, setSignupPassword2] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  const passwordStrength = (pw: string) => {
    if (!pw) return { score: 0, label: "", color: "" };
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    if (score <= 1) return { score, label: t("common.weak"), color: "bg-destructive" };
    if (score <= 2) return { score, label: t("common.fair"), color: "bg-warning" };
    if (score <= 3) return { score, label: t("common.good"), color: "bg-primary" };
    return { score, label: t("common.strong"), color: "bg-success" };
  };

  const pwStrength = passwordStrength(signupPassword);

  const handleLogin = async () => {
    if (!loginEmail || !loginPassword) {
      toast({ title: t("auth.fillAllFields"), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await login(loginEmail, loginPassword);
      toast({ title: t("auth.welcomeBack") });
      navigate(nextPath || "/dashboard");
    } catch (err: any) {
      toast({ title: t("auth.loginFailed"), description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  // Temporary development shortcut: remove before launch.
  const handleProofreaderLogin = async () => {
    setLoading(true);
    try {
      await login("researcher", "superstrongpassword");
      toast({ title: t("auth.welcomeBack") });
      navigate(nextPath || "/dashboard");
    } catch (err: any) {
      toast({ title: t("auth.loginFailed"), description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    if (!signupName || !signupEmail || !signupPassword) {
      toast({ title: t("auth.fillAllFields"), variant: "destructive" });
      return;
    }
    if (signupPassword.length < 8) {
      toast({ title: t("auth.passwordTooShort"), description: t("auth.passwordTooShortDesc"), variant: "destructive" });
      return;
    }
    if (signupPassword !== signupPassword2) {
      toast({ title: t("auth.passwordsDoNotMatch", { defaultValue: "Passwords do not match" }), variant: "destructive" });
      return;
    }
    if (!termsAccepted) {
      toast({ title: t("auth.mustAcceptTerms", { defaultValue: "Please accept the terms and privacy notice first" }), variant: "destructive" });
      return;
    }
    if (pwStrength.score < 2) {
      toast({ title: t("auth.passwordTooWeak"), description: t("auth.passwordTooWeakDesc"), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await signup(signupName, signupEmail, signupPassword, "care-seeker");
      toast({ title: t("auth.accountCreated") });
      // Signing up already signed you in, so land on the setup screen instead
      // of leaving the sign-up form on screen.
      navigate(nextPath === "/caregiver-setting" ? nextPath : withNext("/onboarding", nextPath));
    } catch (err: any) {
      toast({ title: t("auth.signupFailed"), description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md border-transparent card-elevated">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-3">
            <BrandMark size={56} />
          </div>
          <h1 className="text-2xl font-semibold leading-none tracking-tight">{site.name}</h1>
          {t(`site.${site.id}.authSubtitle`) && (
            <CardDescription>{t(`site.${site.id}.authSubtitle`)}</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <Tabs defaultValue={initialMode}>
            <TabsList className="grid w-full grid-cols-2 h-auto">
              <TabsTrigger value="login" className="text-xs sm:text-sm px-1.5 py-1.5">{t("common.signIn")}</TabsTrigger>
              <TabsTrigger value="signup" className="text-xs sm:text-sm px-1.5 py-1.5">{t("common.signUp")}</TabsTrigger>
            </TabsList>
            <TabsContent value="login" className="space-y-4 mt-4">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleLogin();
                }}
              >
                <div>
                  <Label htmlFor="login-identifier">{t("auth.emailOrUsername", { defaultValue: "Email or username" })}</Label>
                  <Input id="login-identifier" name="username" type="text" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} value={loginEmail} onChange={e => setLoginEmail(e.target.value)} placeholder={t("auth.emailOrUsernamePlaceholder", { defaultValue: "you@example.com" })} />
                </div>
                <div>
                  <Label htmlFor="login-password">{t("common.password")}</Label>
                  <PasswordInput id="login-password" name="password" autoComplete="current-password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} placeholder={t("auth.passwordPlaceholder")} />
                </div>
                <Button type="submit" variant="coral" className="w-full" disabled={loading}>
                  {loading ? t("auth.signingIn") : t("common.signIn")}
                </Button>
              </form>
              <Button type="button" variant="outline" className="w-full" data-inspector-passthrough disabled={loading} onClick={() => void handleProofreaderLogin()}>
                核对者登录 / Proofreader sign in
              </Button>
              <div className="text-center">
                <button type="button" className="text-sm text-primary hover:underline" onClick={() => setForgotOpen(true)}>{t("auth.forgotPassword")}</button>
              </div>
              {forgotOpen && (
                <div className="border rounded-lg p-4 mt-2 space-y-3 bg-muted/30">
                  <p className="text-sm text-foreground font-medium">{t("auth.resetPassword")}</p>
                  <Label htmlFor="forgot-email">{t("auth.enterEmail")}</Label>
                  <Input id="forgot-email" name="email" autoComplete="email" type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} placeholder={t("auth.enterEmail")} />
                  <Button type="button" variant="outline" className="w-full" disabled={forgotLoading} onClick={async () => {
                    if (!forgotEmail) { toast({ title: t("auth.enterEmail"), variant: "destructive" }); return; }
                    setForgotLoading(true);
                    try {
                      await wpRequestPasswordReset(forgotEmail);
                      toast({ title: t("auth.resetLinkSent", "Reset Link Sent"), description: t("auth.resetLinkSentDesc", "Check your email for a password reset link.") });
                      setForgotOpen(false);
                    } catch (err: any) {
                      toast({ title: t("common.errorOccurred"), description: err.message, variant: "destructive" });
                    } finally {
                      setForgotLoading(false);
                    }
                  }}>
                    {forgotLoading ? t("auth.sendingResetLink") : t("auth.sendResetLink")}
                  </Button>
                </div>
              )}
            </TabsContent>
            <TabsContent value="signup" className="space-y-4 mt-4">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSignup();
                }}
              >
                <div>
                  <Label htmlFor="signup-name">{t("common.fullName")}</Label>
                  <Input id="signup-name" name="name" autoComplete="name" value={signupName} onChange={e => setSignupName(e.target.value)} placeholder={t("auth.namePlaceholder")} />
                </div>
                <div>
                  <Label htmlFor="signup-email">{t("common.email")}</Label>
                  <Input id="signup-email" name="email" autoComplete="email" type="email" value={signupEmail} onChange={e => setSignupEmail(e.target.value)} placeholder={t("auth.emailPlaceholder")} />
                </div>
                <div>
                  <Label htmlFor="signup-password">{t("common.password")}</Label>
                  <PasswordInput id="signup-password" name="new-password" autoComplete="new-password" value={signupPassword} onChange={e => setSignupPassword(e.target.value)} placeholder={t("auth.passwordHint")} />
                  {signupPassword && (
                    <div className="mt-2 space-y-1">
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map(i => (
                          <div key={i} className={`h-1.5 flex-1 rounded-full ${i <= pwStrength.score ? pwStrength.color : "bg-muted"}`} />
                        ))}
                      </div>
                      <p className={`text-xs ${pwStrength.score <= 1 ? "text-destructive" : pwStrength.score <= 2 ? "text-warning" : "text-success"}`}>{pwStrength.label}</p>
                    </div>
                  )}
                </div>
                <div>
                  <Label htmlFor="signup-password-confirm">{t("auth.confirmPassword", { defaultValue: "Confirm password" })}</Label>
                  <PasswordInput
                    id="signup-password-confirm"
                    name="confirm-password"
                    autoComplete="new-password"
                    value={signupPassword2}
                    onChange={e => setSignupPassword2(e.target.value)}
                    placeholder={t("auth.confirmPasswordPlaceholder", { defaultValue: "Type your password again" })}
                  />
                  {signupPassword2 && signupPassword2 !== signupPassword && (
                    <p className="text-xs text-destructive mt-1">
                      {t("auth.passwordsDoNotMatch", { defaultValue: "Passwords do not match" })}
                    </p>
                  )}
                </div>
                <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={termsAccepted}
                    onCheckedChange={v => setTermsAccepted(v === true)}
                    className="mt-0.5"
                    aria-label={t("auth.acceptTerms", { defaultValue: "I accept the terms and the privacy notice" })}
                  />
                  <span>{t("auth.acceptTerms", { defaultValue: "I accept the terms and the privacy notice, including the storage of health and location information I choose to add." })}</span>
                </label>
                <Button type="submit" variant="coral" className="w-full" disabled={loading}>
                  {loading ? t("auth.creatingAccount") : t("common.signUp")}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
