import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Lock, AlertTriangle } from "lucide-react";
import { PasswordWithConfirmation } from "@/components/ui/password-with-confirmation";

export default function AdminResetPassword() {
  const [password, setPassword] = useState("");
  const [passwordValid, setPasswordValid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [timeoutReached, setTimeoutReached] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryReady(true);
      }
    });

    // Only treat as recovery if URL hash contains type=recovery
    const hash = window.location.hash;
    if (hash.includes("type=recovery")) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session) {
          setRecoveryReady(true);
        }
      });
    }

    // Timeout after 10 seconds
    const timer = setTimeout(() => {
      setTimeoutReached(true);
    }, 10000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  const handlePasswordValidChange = useCallback((valid: boolean) => {
    setPasswordValid(valid);
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordValid) return;

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      toast({
        title: "Passwort geändert",
        description: "Ihr Passwort wurde erfolgreich zurückgesetzt",
      });

      await supabase.auth.signOut();
      navigate("/admin");
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!recoveryReady) {
    if (timeoutReached) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
              <CardTitle>Link ungültig oder abgelaufen</CardTitle>
              <CardDescription>
                Der Reset-Link ist ungültig oder bereits abgelaufen. Bitte fordern Sie einen neuen Link an.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button onClick={() => navigate("/admin")} className="w-full">
                Zurück zum Login
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <Lock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <CardTitle>Link wird überprüft...</CardTitle>
            <CardDescription>
              Bitte warten Sie, während Ihr Reset-Link überprüft wird.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-center mb-4">
            <Lock className="h-12 w-12 text-primary" />
          </div>
          <CardTitle className="text-2xl text-center">Neues Passwort setzen</CardTitle>
          <CardDescription className="text-center">
            Geben Sie Ihr neues Passwort ein
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleResetPassword} className="space-y-4">
            <PasswordWithConfirmation
              id="reset-password"
              value={password}
              onChange={setPassword}
              isValid={passwordValid}
              onValidChange={handlePasswordValidChange}
              required
              disabled={loading}
              minLength={6}
            />
            <Button type="submit" className="w-full" disabled={loading || !passwordValid}>
              {loading ? "Wird gespeichert..." : "Passwort ändern"}
            </Button>
            <button
              type="button"
              className="w-full text-sm text-muted-foreground hover:text-primary transition-colors"
              onClick={() => navigate("/admin")}
            >
              Zurück zum Login
            </button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
