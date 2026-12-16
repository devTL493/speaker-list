import { Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  isPresentationThemeId,
  PRESENTATION_THEMES,
  type PresentationThemeId,
} from "@/lib/presentationThemes";
import { cn } from "@/lib/utils";

interface PresentationThemeSwitcherProps {
  value: PresentationThemeId;
  onValueChange: (theme: PresentationThemeId) => void;
}

export function PresentationThemeSwitcher({ value, onValueChange }: PresentationThemeSwitcherProps) {
  const activeTheme = PRESENTATION_THEMES.find((theme) => theme.id === value) ?? PRESENTATION_THEMES[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className="h-11 px-3"
          aria-label={`Präsentationsdesign: ${activeTheme.label}`}
          title="Präsentationsdesign wählen"
        >
          <Palette className="h-5 w-5" />
          <span>Design</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className={cn("w-80 max-w-[calc(100vw-2rem)]", activeTheme.className)}
      >
        <DropdownMenuLabel>Präsentationsdesign</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(nextValue) => {
            if (isPresentationThemeId(nextValue)) onValueChange(nextValue);
          }}
        >
          {PRESENTATION_THEMES.map((theme) => (
            <DropdownMenuRadioItem key={theme.id} value={theme.id} className="min-h-16 cursor-pointer py-2">
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex shrink-0 -space-x-1" aria-hidden="true">
                  {theme.swatches.map((color) => (
                    <span
                      key={color}
                      className="h-5 w-5 rounded-full border border-border"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{theme.label}</span>
                  <span className="block text-xs leading-4 text-muted-foreground">{theme.description}</span>
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
