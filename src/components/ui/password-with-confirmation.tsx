import * as React from "react";
import { PasswordInput } from "./password-input";
import { Label } from "./label";
import { cn } from "@/lib/utils";

export interface PasswordWithConfirmationProps {
  value: string;
  onChange: (value: string) => void;
  isValid: boolean;
  onValidChange: (isValid: boolean) => void;
  label?: string;
  confirmLabel?: string;
  placeholder?: string;
  confirmPlaceholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  minLength?: number;
  maxLength?: number;
}

const PasswordWithConfirmation = React.forwardRef<
  HTMLDivElement,
  PasswordWithConfirmationProps
>(
  (
    {
      value,
      onChange,
      isValid,
      onValidChange,
      label = "Passwort",
      confirmLabel = "Passwort bestätigen",
      placeholder = "••••••••",
      confirmPlaceholder = "Passwort wiederholen",
      required = false,
      disabled = false,
      id = "password",
      className,
      minLength = 4,
      maxLength = 100,
    },
    ref
  ) => {
    const [confirmValue, setConfirmValue] = React.useState("");
    const [touched, setTouched] = React.useState(false);

    const passwordsMatch = value === confirmValue;
    const hasMinLength = value.length >= minLength;
    const showError = touched && confirmValue.length > 0 && !passwordsMatch;

    React.useEffect(() => {
      const valid = value.length > 0 && confirmValue.length > 0 && passwordsMatch && hasMinLength;
      onValidChange(valid);
    }, [value, confirmValue, passwordsMatch, hasMinLength, onValidChange]);

    // Clear confirmation when password changes significantly
    React.useEffect(() => {
      if (confirmValue.length > 0 && value.length === 0) {
        setConfirmValue("");
        setTouched(false);
      }
    }, [value, confirmValue.length]);

    return (
      <div ref={ref} className={cn("space-y-4", className)}>
        <div className="space-y-2">
          <Label htmlFor={id}>
            {label}
            {required && " *"}
          </Label>
          <PasswordInput
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            required={required}
            disabled={disabled}
            maxLength={maxLength}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-confirm`}>
            {confirmLabel}
            {required && " *"}
          </Label>
          <PasswordInput
            id={`${id}-confirm`}
            value={confirmValue}
            onChange={(e) => {
              setConfirmValue(e.target.value);
              setTouched(true);
            }}
            placeholder={confirmPlaceholder}
            required={required}
            disabled={disabled}
            maxLength={maxLength}
            className={cn(showError && "border-destructive focus-visible:ring-destructive")}
          />
          {showError && (
            <p className="text-sm text-destructive">
              Passwörter stimmen nicht überein
            </p>
          )}
        </div>
      </div>
    );
  }
);

PasswordWithConfirmation.displayName = "PasswordWithConfirmation";

export { PasswordWithConfirmation };
