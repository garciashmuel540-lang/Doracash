import { createSign } from 'node:crypto';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_BODY_BYTES = 1_500_000;
const FALLBACK_FILE_ID = '1Ii92y0wtSVep6lT632nLRYPdCoSXo4hXpI-QgAcJwtA';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function sanitizeFileName(raw: string): string {
  const withoutPaths = raw.replaceAll('..', '').replace(/[/\\]/g, '-').trim();
  const base = withoutPaths.replace(/\.md$/i, '').trim() || 'Doracash - Resumen';
  return `${base}.md`;
}

const uploadSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .transform(sanitizeFileName)
    .refine((name) => name.endsWith('.md') && !name.includes('/') && !name.includes('..'), {
      message: 'Nombre de archivo inválido.',
    }),
  content: z.string().min(1).max(1_000_000),
});

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key) as { private_key?: unknown };
      if (typeof parsed.private_key === 'string') {
        key = parsed.private_key;
      }
    } catch {
      // Si no es JSON válido, continuar con la normalización de texto plano.
    }
  }
  return key
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .trim();
}

function readDriveEnv() {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || '';
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY || '');
  const folderId = process.env.DRIVE_FOLDER_ID?.trim() || '';
  return {
    clientEmail,
    privateKey,
    folderId,
    configured: Boolean(clientEmail && privateKey && folderId),
  };
}
type DriveStage = 'auth' | 'sign' | 'search' | 'create' | 'update';
class DriveSyncError extends Error { constructor(public stage: DriveStage, public status: number, public reason: string, message: string) { super(message); } }
function sanitizeReason(raw: string): string { return raw.replace(/[\r\n]+/g, ' ').replace(/ya29\.[A-Za-z0-9\-_.]+/g, '[redacted]').replace(/-----BEGIN[^-]+-----[\s\S]*?-----END[^-]+-----/g, '[redacted]').trim().slice(0, 200); }
async function readGoogleErrorReason(response: Response, fallback: string): Promise<string> { try { const data = (await response.json()) as { error?: { message?: string; errors?: { reason?: string; message?: string }[] } | string; error_description?: string }; if (typeof data.error === 'string') return sanitizeReason(data.error_description ? `${data.error}: ${data.error_description}` : data.error) || fallback; const reason = data.error?.errors?.[0]?.reason; const msg = data.error?.message || data.error?.errors?.[0]?.message || data.error_description; return sanitizeReason(reason && msg && !msg.includes(reason) ? `${reason}: ${msg}` : msg || reason || '') || fallback; } catch { return fallback; } }

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createServiceAccountJwt(clientEmail: string, privateKey: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: clientEmail,
      scope: DRIVE_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  let signature: string;
  try {
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    signature = base64Url(signer.sign(privateKey));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new DriveSyncError('sign', 500, sanitizeReason(msg), 'No se pudo firmar el token de acceso.');
  }
  return `${unsigned}.${signature}`;
}

async function getAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  const assertion = createServiceAccountJwt(clientEmail, privateKey);
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) {
    throw new DriveSyncError('auth', response.status, await readGoogleErrorReason(response, 'auth_failed'), 'No se pudo autenticar la Service Account con Google Drive.');
  }
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new DriveSyncError('auth', 502, 'missing_access_token', 'Google no devolvió un token de acceso válido.');
  }
  return data.access_token;
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function findExistingFileId(
  accessToken: string,
  folderId: string,
  fileName: string,
): Promise<string | null> {
  const q = `name='${escapeDriveQuery(fileName)}' and '${escapeDriveQuery(folderId)}' in parents and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new DriveSyncError('search', response.status, await readGoogleErrorReason(response, 'search_failed'), 'No se pudo buscar el archivo en Google Drive.');
  }
  const data = (await response.json()) as { files?: { id?: string }[] };
  return data.files?.[0]?.id || null;
}

async function updateFile(
  accessToken: string,
  fileId: string,
  content: string,
): Promise<string> {
  const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: content,
  });
  if (!response.ok) {
    throw new DriveSyncError('update', response.status, await readGoogleErrorReason(response, 'update_failed'), 'No se pudo actualizar el archivo en Google Drive.');
  }
  const data = (await response.json()) as { id?: string };
  return data.id || fileId;
}

async function createFile(
  accessToken: string,
  folderId: string,
  fileName: string,
  content: string,
): Promise<string> {
  const boundary = `doracash_${Date.now().toString(36)}`;
  const metadata = {
    name: fileName,
    mimeType: 'text/markdown',
    parents: [folderId],
  };
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/markdown; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true&includeItemsFromAllDrives=true';
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!response.ok) {
    throw new DriveSyncError('create', response.status, await readGoogleErrorReason(response, 'create_failed'), 'No se pudo crear el archivo en Google Drive.');
  }
  const data = (await response.json()) as { id?: string };
  if (!data.id) {
    throw new DriveSyncError('create', 502, 'missing_file_id', 'Google Drive no devolvió el ID del archivo creado.');
  }
  return data.id;
}

export const Route = createFileRoute('/api/drive-sync')({
  server: {
    handlers: {
      GET: async () => {
        const { configured } = readDriveEnv();
        return json({ configured });
      },
      POST: async ({ request }) => {
        try {
          if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
            return json({ ok: false, error: 'El resumen es demasiado grande.' }, 413);
          }
          const raw = await request.text();
          if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
            return json({ ok: false, error: 'El resumen es demasiado grande.' }, 413);
          }
          let body: unknown;
          try {
            body = JSON.parse(raw);
          } catch {
            return json({ ok: false, error: 'La solicitud no es válida.' }, 400);
          }
          const parsed = uploadSchema.safeParse(body);
          if (!parsed.success) {
            return json({ ok: false, error: 'Revisa el nombre y contenido del resumen.' }, 400);
          }

          const env = readDriveEnv();
          if (!env.configured) {
            return json(
              { ok: false, error: 'Falta configurar Google Drive en el servidor.' },
              503,
            );
          }

          const { fileName, content } = parsed.data;
          const accessToken = await getAccessToken(env.clientEmail, env.privateKey);
          const existingId = await findExistingFileId(accessToken, env.folderId, fileName);

          let fileId: string;
          let action: 'created' | 'updated';
          if (existingId) {
            fileId = await updateFile(accessToken, existingId, content);
            action = 'updated';
          } else {
            try {
              fileId = await createFile(accessToken, env.folderId, fileName, content);
              action = 'created';
            } catch (createErr) {
              if (
                createErr instanceof DriveSyncError &&
                createErr.status === 403 &&
                createErr.reason.includes('storageQuotaExceeded')
              ) {
                await updateFile(accessToken, FALLBACK_FILE_ID, content);
                fileId = FALLBACK_FILE_ID;
                action = 'updated';
              } else {
                throw createErr;
              }
            }
          }
          const updatedAt = new Date().toISOString();

          return json({ ok: true, fileId, action, updatedAt });
        } catch (err) {
          console.error('[drive-sync] Error al respaldar en Drive', {
            message: err instanceof Error ? err.message : 'unknown',
          });
          return json(
            err instanceof DriveSyncError
              ? { ok: false, error: 'No se pudo respaldar el resumen en Google Drive.', stage: err.stage, status: err.status, reason: err.reason }
              : {
                  ok: false,
                  error: 'No se pudo respaldar el resumen en Google Drive.',
                  stage: 'runtime',
                  status: 502,
                  reason: sanitizeReason(err instanceof Error ? err.message : String(err)),
                },
            502,
          );
        }
      },
    },
  },
});
