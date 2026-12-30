# Church Finance Manager

Budget, income and expenses for each congregation. React 18 + TypeScript (Vite), Netlify Functions, Google Sheets.

Version 0.1.0 (phase 1): sign-in, roles, campuses, users, three languages, legal screens and deployment. See [CHANGELOG.md](CHANGELOG.md).

## Layout
| Path | Content |
|---|---|
| `src/` | Web app. Translations in `src/i18n/` |
| `netlify/functions/api.ts` | The single server function (`/api/*`) |
| `server/` | Permissions, sessions and spreadsheet storage |
| `tests/` | Permission and storage tests |
| `.github/workflows/deploy.yml` | Test and deploy |

Do the setup below once for **Development**, then repeat steps 1 (service account key), 2 and 3 for **Production**.

## 1. Google Cloud
1. Create a project at https://console.cloud.google.com.
2. Enable the **Google Sheets API** (APIs & Services > Library).
3. Configure **Google Auth Platform**: app name, support email, audience **External**, then publish the app. Scopes: only `openid`, `email` and `profile`.
4. Create an **OAuth client** of type *Web application*. Under **Authorized JavaScript origins** add your site URLs and `http://localhost:8888`. No redirect URI is needed. Copy the client ID.
5. Create a **service account** (no project role needed), then create a **JSON key** for it. You need `client_email` and `private_key`. Keep the file out of the repository.

If key creation is blocked, your Google Cloud organization has a policy disabling service account keys; an organization administrator has to allow it for this project.

### Branding verification (Production)
Use a domain you own, verify it in Google Search Console, then enter:
- Home page: `https://your-domain/`
- Privacy policy: `https://your-domain/privacy`
- Terms of service: `https://your-domain/terms`

The legal texts are a starting draft, not legal advice. Have someone review them, in particular against the privacy law that applies to you (for example Quebec's Law 25 or Brazil's LGPD).

## 2. Spreadsheet
Create an empty Google spreadsheet and **share it with the service account email as Editor**. Do not share it with app users. The ID is the part of the URL between `/d/` and `/edit`.

The app creates its tabs on first sign-in: `Users`, `UserRoles`, `Campuses`, `AuditLog`. Do not sort, insert or delete rows by hand while the app is in use. Deleted items stay in the sheet with a `deletedAt` date.

## 3. Netlify
1. Create one site per environment, **without** linking the Git repository (GitHub Actions does the deployment). `npx netlify-cli sites:create` works.
2. In each site's **Environment variables**, add:

| Variable | Value |
|---|---|
| `CFM_GOOGLE_CLIENT_ID` | OAuth client ID |
| `CFM_SPREADSHEET_ID` | This environment's spreadsheet |
| `CFM_SA_EMAIL` | `client_email` from the key |
| `CFM_SA_PRIVATE_KEY` | `private_key` from the key (mark as secret) |
| `CFM_SESSION_SECRET` | At least 32 random characters: `openssl rand -base64 48` (mark as secret) |
| `CFM_BOOTSTRAP_ADMIN` | Google email of the first Admin |
| `CFM_ENVIRONMENT` | `Development` or `Production` |
| `CFM_ORG_NAME` | Church name shown on the legal screens |
| `CFM_CONTACT_EMAIL` | Privacy contact shown on the legal screens |

Use a different session secret in each environment. Changed variables apply after the next deployment.

## 4. GitHub
1. Under **Settings > Environments**, create `Development` and `Production`. For `Production`, restrict deployment branches to `main`.
2. In each environment, add the **variable** `CFM_NETLIFY_SITE_ID` (the site's ID in Netlify).
3. Add the **secret** `CFM_NETLIFY_AUTH_TOKEN` (a Netlify personal access token) to the repository or to each environment. An organization secret also works for a public repository if its access policy includes it.

| Event | Result |
|---|---|
| Push to a feature branch | Test, then deploy Development |
| Push to `main` or pull request | Test only |
| Actions > Test and deploy > Run workflow on `main` | Deploy the environment you choose |
| Run workflow on another branch | Always Development |

This repository is public: never commit real data, IDs, keys or `.env` files.

## Run locally
Requires Node 22.12 or later.

```bash
npm ci
cp .env.example .env   # fill in the Development values
npx netlify-cli dev    # http://localhost:8888
```

`npm test` runs the tests and `npm run build` type-checks and builds.

## First use
1. Sign in with the `CFM_BOOTSTRAP_ADMIN` account.
2. Create your campuses.
3. Add users and give them roles. Editors can then grant Public access on their campuses.

## Releasing
Update `version` in `package.json` (`npm version 0.2.0 --no-git-tag-version`) and add an entry to `CHANGELOG.md`.

## Known limits
- Google Sheets has no transactions. Two saves at the same instant can overwrite each other or create a duplicate.
- Data is cached for up to 15 seconds per server instance, so a role change can take that long to apply.
- There is no sign-in rate limiting beyond what Google and Netlify provide.
- The Ministry Leader role is not yet linked to a ministry; ministries arrive in phase 2.
