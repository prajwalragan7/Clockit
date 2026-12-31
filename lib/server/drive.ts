import { backupOf, getSecret, readState, setSecret } from "./repo";

/**
 * Nightly backup of the whole database to the admin's Google Drive.
 *
 * The admin connects Drive once (Admin → Settings → Google Drive backups). We keep the OAuth
 * refresh token in the `secrets` table and use the `drive.file` scope, which only lets CLOCKIT
 * see the files it created itself — not the rest of the Drive.
 */
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_NAME = "CLOCKIT backups";
const KEEP = 30;

export type DriveStatus = {
  connected: boolean;
  account?: string;
  lastBackupAt?: string;
  lastFile?: string;
  lastError?: string;
  lastErrorAt?: string;
};
type DriveSecret = DriveStatus & { refreshToken?: string; folderId?: string };

export const driveConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function redirectUri(origin: string) {
  return `${process.env.APP_URL?.replace(/\/$/, "") || origin}/api/google/callback`;
}

export function consentUrl(origin: string, state: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: `${SCOPE} openid email`,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
  });
  const body = (await res.json()) as { access_token?: string; refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description ?? body.error ?? res.status}`);
  return body;
}

/** Finish the "Connect Google Drive" step: swap the one-time code for a refresh token. */
export async function connect(code: string, origin: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove CLOCKIT from your Google account's third-party access and connect again.");
  const account = t.id_token ? (JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()) as { email?: string }).email : undefined;
  const prev = (await getSecret<DriveSecret>("drive")) ?? { connected: false };
  await setSecret("drive", { ...prev, connected: true, account, refreshToken: t.refresh_token, folderId: undefined, lastError: undefined });
}

export async function disconnect() {
  const prev = await getSecret<DriveSecret>("drive");
  if (prev?.refreshToken) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(prev.refreshToken)}`, { method: "POST" }).catch(() => {});
  await setSecret("drive", { connected: false, lastBackupAt: prev?.lastBackupAt, lastFile: prev?.lastFile });
}

export async function driveStatus(): Promise<DriveStatus & { configured: boolean }> {
  const s = (await getSecret<DriveSecret>("drive")) ?? { connected: false };
  return { configured: driveConfigured(), connected: !!s.refreshToken, account: s.account, lastBackupAt: s.lastBackupAt, lastFile: s.lastFile, lastError: s.lastError, lastErrorAt: s.lastErrorAt };
}

async function drive(accessToken: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { Authorization: `Bearer ${accessToken}`, ...init.headers } });
  if (!res.ok) throw new Error(`Google Drive error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

async function ensureFolder(accessToken: string, known?: string) {
  if (known) {
    const f = (await drive(accessToken, `/drive/v3/files/${known}?fields=id,trashed`).catch(() => null)) as { trashed?: boolean } | null;
    if (f && !f.trashed) return known;
  }
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = (await drive(accessToken, `/drive/v3/files?q=${q}&fields=files(id)`)) as { files: { id: string }[] };
  if (found.files[0]) return found.files[0].id;
  const made = (await drive(accessToken, "/drive/v3/files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  })) as { id: string };
  return made.id;
}

/** Upload today's backup into "CLOCKIT backups" and keep only the newest 30. */
export async function runBackup() {
  const secret = await getSecret<DriveSecret>("drive");
  if (!driveConfigured()) throw new Error("Google Drive isn't set up: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel.");
  if (!secret?.refreshToken) throw new Error("Google Drive isn't connected yet. An admin needs to click “Connect Google Drive” in Admin → Settings.");
  try {
    const { access_token } = await token({ refresh_token: secret.refreshToken, grant_type: "refresh_token" });
    const folderId = await ensureFolder(access_token!, secret.folderId);
    const stamp = new Date().toLocaleString("sv-SE", { timeZone: process.env.TZ }).replace(" ", "_").replace(/:/g, "-").slice(0, 16);
    const name = `clockit-backup-${stamp}.json`;
    const content = JSON.stringify(backupOf(await readState()));

    const boundary = "clockit" + Math.random().toString(36).slice(2);
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folderId], mimeType: "application/json" })}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
    await drive(access_token!, "/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });

    const list = (await drive(access_token!, `/drive/v3/files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&orderBy=createdTime%20desc&fields=files(id)&pageSize=200`)) as { files: { id: string }[] };
    for (const f of list.files.slice(KEEP)) await drive(access_token!, `/drive/v3/files/${f.id}`, { method: "DELETE" }).catch(() => {});

    await setSecret("drive", { ...secret, folderId, lastBackupAt: new Date().toISOString(), lastFile: name, lastError: undefined, lastErrorAt: undefined });
    return { file: name, bytes: content.length };
  } catch (e) {
    await setSecret("drive", { ...secret, lastError: e instanceof Error ? e.message : String(e), lastErrorAt: new Date().toISOString() });
    throw e;
  }
}
