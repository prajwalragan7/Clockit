"use client";

import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { DEFAULT_PASSWORD, MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/auth";
import { useStore } from "@/lib/store";
import { Button, Dialog, Field, Input } from "./ui";

function SecretInput({ value, onChange, autoFocus, autoComplete }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} autoComplete={autoComplete} className="pr-10" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

/** Anyone: change your own password (requires the current one). */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const { me, actions } = useStore();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!current) return setError("Enter your current password");
    const problem = passwordProblem(pw, confirm);
    if (problem) return setError(problem);
    setBusy(true);
    const err = await actions.changePassword(current, pw);
    setBusy(false);
    if (err) return setError(err);
    setSaved(true);
    setTimeout(onClose, 1200);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Change your password"
      description={me.passwordChanged ? "Use this password next time you sign in." : `Your current password is the default one (${DEFAULT_PASSWORD}).`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} variant={saved ? "success" : "default"} disabled={saved || busy}>
            {saved ? (
              <>
                <CheckCircle2 className="size-4" /> Password changed
              </>
            ) : (
              "Change password"
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Current password">
          <SecretInput value={current} onChange={(v) => (setCurrent(v), setError(null))} autoFocus autoComplete="current-password" />
        </Field>
        <Field label="New password" hint={`At least ${MIN_PASSWORD_LENGTH} characters, with a letter and a number`}>
          <SecretInput value={pw} onChange={(v) => (setPw(v), setError(null))} autoComplete="new-password" />
        </Field>
        <Field label="Type the new password again">
          <SecretInput value={confirm} onChange={(v) => (setConfirm(v), setError(null))} autoComplete="new-password" />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
