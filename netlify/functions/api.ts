import { JWT, OAuth2Client } from 'google-auth-library';
import { createApi } from '../../server/api';
import { Repo } from '../../server/repo';
import { SheetsBackend } from '../../server/sheets';
import { ApiError } from '../../server/types';

const env = (name: string) => process.env[name] ?? '';

let cached: Repo | undefined;

function repo(): Repo {
  if (cached) return cached;
  const id = env('CFM_SPREADSHEET_ID');
  const email = env('CFM_SA_EMAIL');
  const key = env('CFM_SA_PRIVATE_KEY').replace(/\\n/g, '\n');
  if (!id || !email || !key) throw new ApiError(500, 'not_configured');
  const client = new JWT({ email, key, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  cached = new Repo(new SheetsBackend(id, (options) => client.request(options)));
  return cached;
}

const oauth = new OAuth2Client();

export default createApi({
  settings: {
    googleClientId: env('CFM_GOOGLE_CLIENT_ID'),
    environment: env('CFM_ENVIRONMENT') || 'Development',
    orgName: env('CFM_ORG_NAME') || 'Church Finance Manager',
    contactEmail: env('CFM_CONTACT_EMAIL'),
    sessionSecret: env('CFM_SESSION_SECRET'),
    bootstrapAdmin: env('CFM_BOOTSTRAP_ADMIN'),
    timeZone: env('CFM_TIMEZONE') || 'America/Toronto',
  },
  repo,
  verifyGoogle: async (credential) => {
    const audience = env('CFM_GOOGLE_CLIENT_ID');
    if (!audience) throw new Error('CFM_GOOGLE_CLIENT_ID is not set');
    const payload = (await oauth.verifyIdToken({ idToken: credential, audience })).getPayload();
    return { email: payload?.email ?? '', name: payload?.name ?? '', emailVerified: payload?.email_verified === true };
  },
});

export const config = { path: '/api/*' };
