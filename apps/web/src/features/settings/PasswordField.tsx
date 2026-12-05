import { useId } from "react";

/** Verdecktes Passwortfeld ohne Vorbelegung und ohne Eingabespeicher des Browsers (`TextField` kennt keinen Typ „password“). */
export function PasswordField({
  label,
  value,
  onChange,
  hint,
  disabled = false,
  autoComplete,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly autoComplete: "new-password" | "current-password";
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <input
        id={id}
        className="field__input"
        type="password"
        value={value}
        maxLength={256}
        disabled={disabled}
        autoComplete={autoComplete}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint === undefined ? null : <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
