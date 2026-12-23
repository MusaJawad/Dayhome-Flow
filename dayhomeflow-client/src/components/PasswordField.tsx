import { useId, useState } from "react";

type Props = { label: string; isNew?: boolean };

function PasswordField({ label, isNew = false }: Props) {
  const id = useId();
  const [isShown, setIsShown] = useState(false);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input
          id={id}
          name="password"
          type={isShown ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          minLength={isNew ? 8 : undefined}
          required
        />
        <button type="button" aria-pressed={isShown} onClick={() => setIsShown((value) => !value)}>
          {isShown ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

export default PasswordField;
