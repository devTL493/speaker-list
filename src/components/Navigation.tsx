import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Home } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ClockDisplay } from "@/components/ClockDisplay";

export function Navigation() {
  const location = useLocation();
  const isHome = location.pathname === "/";

  if (isHome) return null;

  return (
    <nav className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="max-w-6xl mx-auto px-3 py-2 sm:px-6 sm:py-4 flex justify-between items-center gap-2">
        <Link to="/">
          <Button variant="ghost" size="sm" className="h-11 sm:h-9">
            <Home className="mr-2 h-4 w-4" />
            <span className="sm:hidden">Start</span>
            <span className="hidden sm:inline">Zurück zur Startseite</span>
          </Button>
        </Link>
        <ClockDisplay />
        <ThemeToggle />
      </div>
    </nav>
  );
}
