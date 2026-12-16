import { appUrl } from "@/lib/basePath";
import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Lock, UserPlus } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordWithConfirmation } from "@/components/ui/password-with-confirmation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordValid, setPasswordValid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [adminExists, setAdminExists] = useState<boolean | null>(null);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState(email);
  const [resetLoading, setResetLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const checkAdminExists = async () => {
      try {
        const { data, error } = await supabase.functions.invoke('check-admin-exists');
        if (!error && data) {
          setAdminExists(data.adminExists);
        }
      } catch (err) {
        console.error('Failed to check admin status:', err);
        setAdminExists(null);
      }
    };
    checkAdminExists();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) throw authError;

      // Check user's admin status via edge function
      const { data: statusData, error: statusError } = await supabase.functions.invoke('check-user-admin-status');

      if (statusError) throw statusError;

      if (!statusData?.hasAdminRole) {
        await supabase.auth.signOut();
        throw new Error("Unauthorized: Admin access required");
      }

      if (statusData.status === 'pending') {
        toast({
          title: "Genehmigung ausstehend",
          description: "Ihr Admin-Antrag wird noch geprüft",
        });
        navigate("/admin/pending");
        return;
      }

      if (statusData.status === 'rejected') {
        await supabase.auth.signOut();
        throw new Error("Your admin request was rejected");
      }

      toast({
        title: "Login erfolgreich",
        description: "Willkommen im Admin-Bereich",
      });

      navigate("/admin/events");
    } catch (error: any) {
      toast({
        title: "Login fehlgeschlagen",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!passwordValid) {
      toast({
        title: "Validierungsfehler",
        description: "Bitte bestätigen Sie Ihr Passwort",
        variant: "destructive",
      });
      return;
    }
    
    setLoading(true);

    try {
      const { data, error: functionError } = await supabase.functions.invoke('create-admin', {
        body: { email, password }
      });

      if (functionError) {
        let errorMessage = 'Signup failed';
        try {
          if (functionError.context) {
            const bodyText = await functionError.context.text();
            const parsed = JSON.parse(bodyText);
            errorMessage = parsed.error || errorMessage;
          }
        } catch {
          errorMessage = functionError.message || errorMessage;
        }
        throw new Error(errorMessage);
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (loginError) throw loginError;

      toast({
        title: "Account erstellt",
        description: "Super Admin-Account erfolgreich erstellt",
      });

      navigate("/admin/events");
    } catch (error: any) {
      toast({
        title: "Registrierung fehlgeschlagen",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!passwordValid) {
      toast({
        title: "Validierungsfehler",
        description: "Bitte bestätigen Sie Ihr Passwort",
        variant: "destructive",
      });
      return;
    }
    
    setLoading(true);

    try {
      const { data, error: functionError } = await supabase.functions.invoke('request-admin-access', {
        body: { email, password }
      });

      if (functionError) {
        let errorMessage = 'Request failed';
        try {
          if (functionError.context) {
            const bodyText = await functionError.context.text();
            const parsed = JSON.parse(bodyText);
            errorMessage = parsed.error || errorMessage;
          }
        } catch {
          errorMessage = functionError.message || errorMessage;
        }
        throw new Error(errorMessage);
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      // Login to get the session for pending page
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (loginError) throw loginError;

      toast({
        title: "Antrag eingereicht",
        description: "Ihr Admin-Zugangsantrag wurde eingereicht",
      });

      navigate("/admin/pending");
    } catch (error: any) {
      toast({
        title: "Antrag fehlgeschlagen",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordValidChange = useCallback((valid: boolean) => {
    setPasswordValid(valid);
  }, []);

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail) return;
    setResetLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
        redirectTo: appUrl('/admin/reset-password'),
      });
      if (error) throw error;
      toast({
        title: "E-Mail gesendet",
        description: "Überprüfen Sie Ihren Posteingang für den Reset-Link",
      });
      setShowForgotPassword(false);
      setResetEmail("");
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-center mb-4">
            <Lock className="h-12 w-12 text-primary" />
          </div>
          <CardTitle className="text-2xl text-center">Admin Access</CardTitle>
          <CardDescription className="text-center">
            {adminExists === false 
              ? "Erstellen Sie das erste Admin-Konto" 
              : "Melden Sie sich an oder beantragen Sie Zugang"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="login" className="w-full">
            <TabsList className={`grid w-full ${adminExists === false ? 'grid-cols-2' : 'grid-cols-2'}`}>
              <TabsTrigger value="login">Login</TabsTrigger>
              {adminExists === false ? (
                <TabsTrigger value="signup">Sign Up</TabsTrigger>
              ) : (
                <TabsTrigger value="request">Zugang beantragen</TabsTrigger>
              )}
            </TabsList>
            
            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="login-email" className="text-sm font-medium">
                    E-Mail
                  </label>
                  <Input
                    id="login-email"
                    type="email"
                    placeholder="admin@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="login-password" className="text-sm font-medium">
                    Passwort
                  </label>
                  <PasswordInput
                    id="login-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Anmelden..." : "Anmelden"}
                </Button>
                <button
                  type="button"
                  className="w-full text-sm text-muted-foreground hover:text-primary transition-colors"
                  onClick={() => { setResetEmail(email); setShowForgotPassword(true); }}
                >
                  Passwort vergessen?
                </button>
              </form>
            </TabsContent>
            
            {adminExists === false && (
              <TabsContent value="signup">
                <form onSubmit={handleSignup} className="space-y-4">
                  <div className="space-y-2">
                    <label htmlFor="signup-email" className="text-sm font-medium">
                      E-Mail
                    </label>
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="admin@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      disabled={loading}
                    />
                  </div>
                  <PasswordWithConfirmation
                    id="signup-password"
                    value={password}
                    onChange={setPassword}
                    isValid={passwordValid}
                    onValidChange={handlePasswordValidChange}
                    required
                    disabled={loading}
                    minLength={6}
                  />
                  <Button type="submit" className="w-full" disabled={loading || !passwordValid}>
                    {loading ? "Registrieren..." : "Super Admin erstellen"}
                  </Button>
                </form>
              </TabsContent>
            )}
            
            {adminExists !== false && (
              <TabsContent value="request">
                <form onSubmit={handleRequestAccess} className="space-y-4">
                  <div className="bg-muted/50 rounded-lg p-3 mb-2">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <UserPlus className="h-4 w-4" />
                      <span>Ihr Antrag muss von einem Admin genehmigt werden</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="request-email" className="text-sm font-medium">
                      E-Mail
                    </label>
                    <Input
                      id="request-email"
                      type="email"
                      placeholder="ihre-email@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      disabled={loading}
                    />
                  </div>
                  <PasswordWithConfirmation
                    id="request-password"
                    value={password}
                    onChange={setPassword}
                    isValid={passwordValid}
                    onValidChange={handlePasswordValidChange}
                    required
                    disabled={loading}
                    minLength={6}
                  />
                  <Button type="submit" className="w-full" disabled={loading || !passwordValid}>
                    {loading ? "Wird gesendet..." : "Zugang beantragen"}
                  </Button>
                </form>
              </TabsContent>
            )}
          </Tabs>
        </CardContent>
      </Card>

      <Dialog open={showForgotPassword} onOpenChange={setShowForgotPassword}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Passwort zurücksetzen</DialogTitle>
            <DialogDescription>
              Geben Sie Ihre E-Mail-Adresse ein, um einen Reset-Link zu erhalten
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="reset-email" className="text-sm font-medium">
                E-Mail
              </label>
              <Input
                id="reset-email"
                type="email"
                placeholder="admin@example.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                required
                disabled={resetLoading}
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForgotPassword(false)} className="flex-1">
                Abbrechen
              </Button>
              <Button type="submit" className="flex-1" disabled={resetLoading || !resetEmail}>
                {resetLoading ? "Wird gesendet..." : "Link senden"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}