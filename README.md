# Statehouse Briefings

A client library of neutral, on-the-record briefings on Maryland General Assembly committee hearings and meetings of state boards and commissions. Kress Hammen Government Affairs, Annapolis, publishes a new set each week.

Summaries and summary audio are public. The full note, the full narration, and the Word and PDF copies are for signed-in clients. Nothing in a packet is visible until an editor publishes that week.

## Stack

Node.js and TypeScript. Express serves the API and, in production, the built client. React, Vite, and Tailwind render the library. Postgres is reached through `DATABASE_URL` and Drizzle. Uploads go through a small storage adapter: the local disk by default, Replit App Storage when that driver is selected.

## Run it locally

PostgreSQL must already be running.

```bash
cp .env.example .env
# Set DATABASE_URL and SESSION_SECRET. The other values can stay blank for a first look.
npm install
npm run packet:example   # only needed to rebuild examples/sample-packet.zip
npm run dev
```

Open the URL printed in the log (port 5000 unless `PORT` is set). On an empty database in development, the sample week is loaded automatically. `npm run dev` is the only process you need: Vite runs inside Express, so the API and the pages share one port.

With no `RESEND_API_KEY`, sign-in links are printed in the server log instead of being mailed. The seeded client address is `client@example.com`. An editor address is whatever you put in `ADMIN_EMAILS`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Migrate, seed in development, serve the app with live reload |
| `npm run build` | Build the client and bundle the server into `dist/` |
| `npm start` | Serve the production build (`NODE_ENV=production`) |
| `npm test` | Packet validation, access control, and magic-link tests |
| `npm run db:migrate` | Apply Drizzle migrations |
| `npm run db:seed` | Load the sample week if the database is empty |
| `npm run packet:example` | Rebuild `examples/sample-packet.zip` |
| `npm run typecheck` | Typecheck the server, client, and tests |

The production path is `npm run build && npm start`. Migrations run again when the server boots, so a deploy applies new SQL before it listens.

## Environment

Every secret comes from the environment. `.env.example` lists them.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_SECRET` | Signs session cookies and file links. At least 16 characters |
| `RESEND_API_KEY` | Sends magic links and inquiry mail through [Resend](https://resend.com). Blank in development prints the link to the log |
| `MAIL_FROM` | From address, for example `Statehouse Briefings <briefings@statehousebriefings.com>` |
| `ADMIN_EMAILS` | Comma-separated editor addresses. They sign in with a magic link and are not added to the client allow-list |
| `OPENAI_API_KEY` | Used only when an editor generates narration, or when publishing a briefing that has no audio file |
| `TTS_VOICE` | Narrator voice. Default `alloy`. This is the only voice setting |
| `TTS_MODEL` | Speech model. Default `tts-1`. This is the only model setting |
| `APP_BASE_URL` | Public origin with no trailing slash, used in magic links, the sitemap, and Open Graph URLs |
| `STORAGE_DRIVER` | `local` or `replit`. On Replit, an unset driver uses App Storage |
| `STORAGE_DIR` | Directory for local files. Default `./data/uploads`. Also used when Replit storage has no bucket |
| `STORAGE_BUCKET_ID` | Optional App Storage bucket override. Wins over the ids Replit provides |
| `DEFAULT_OBJECT_STORAGE_BUCKET_ID` | Bucket id Replit sets when App Storage is provisioned. Read when `STORAGE_BUCKET_ID` is empty |
| `REPLIT_DEFAULT_BUCKET_ID` | Accepted alias for the same bucket id, read after `DEFAULT_OBJECT_STORAGE_BUCKET_ID` |
| `ANALYTICS_SRC` | Optional HTTPS URL of a measurement script. Empty means no analytics |
| `PORT` | Listen port. Default `5000` |
| `SEED_SAMPLE` | Load the labeled sample week into an empty database. Defaults to on in development and off in production |

## Database

Schema lives in `src/server/db/schema.ts`. SQL migrations live in `drizzle/`. Generate a new one after a schema change with:

```bash
npx drizzle-kit generate
```

The server applies `drizzle/` on startup. `npm run db:migrate` does the same thing without listening.

A few columns are reserved so later work does not require a redesign. They are not shown in the interface:

- `briefings.body_plain` for a future full-text archive
- `users.feed_token` for a future private podcast feed
- `users.digest_opt_in` for a future weekly digest
- `users.external_crm_id` and `allowlist.external_crm_id` for a future CRM link

## Editors

1. Set `ADMIN_EMAILS` to the firm addresses that may publish.
2. Start the app and open `/login`.
3. Request a link for one of those addresses. In development, copy it from the server log. In production, Resend delivers it.
4. Links expire after 15 minutes and work once.
5. The desk is at `/admin`.

From the desk an editor can stage a zip, preview each briefing on the same page clients will see, generate narration, publish or unpublish a week, edit the client allow-list, and read inquiries.

Add a client by email on the allow-list. Anyone else who asks to sign in is sent to the inquiry form. Removing an address ends that client's access on the next request.

## Weekly packet

The zip holds one JSON file per briefing plus the files that JSON names. Every briefing in the zip must share one `week_of`. File names are a single plain name (`bpw.pdf`), never a path. A bad packet is rejected as a whole and the errors name the file and the field.

```json
{
  "id": "2026-12-02-bpw",
  "week_of": "2026-11-30",
  "body": "Board of Public Works",
  "title": "Board of Public Works Meeting",
  "meeting_date": "2026-12-02",
  "tags": ["Energy", "Labor"],
  "summary_bullets": ["Three to five short points."],
  "body_html": "<p>Full briefing HTML. A citation [01:12:05] becomes a link into the recording.</p>",
  "sources": [{ "label": "Official agenda", "url": "https://example.com/agenda" }],
  "recording_url": "https://www.youtube.com/watch?v=VIDEOID",
  "timestamps": [{ "label": "Item 12 discussion", "seconds": 4325 }],
  "docx_file": "bpw.docx",
  "pdf_file": "bpw.pdf",
  "summary_audio": "bpw_summary.mp3",
  "full_audio": "bpw_full.mp3"
}
```

Tags are Energy, Health Care, Gaming, Labor, and Hospitality. Audio fields are optional. HTML is sanitized before it is stored. YouTube and youtu.be recording links receive a `t=` parameter. Other recording links receive a `#t=` fragment.

`examples/packet-src/` holds three sample JSON files. `examples/sample-packet.zip` is the built packet, including placeholder Word, PDF, and spoken-summary files. Rebuild it with `npm run packet:example` (that script needs `espeak-ng` and `ffmpeg` on the machine that builds the zip; the running app does not). The spoken samples are placeholder narration of the sample text. Production narration uses the configured speech provider.

Uploading a packet stages that week. If the week was already published, the replacement stays published and the desk says so. A new week stays a draft until **Publish this week**. Unpublish returns it to the desk. Publishing also generates any missing narration when `OPENAI_API_KEY` is set, and still publishes if narration fails.

## Access

Public readers see the home feed, summary bullets, and summary audio. Clients also receive the full HTML, full narration, and the Word and PDF downloads. Editors can open drafts. The server checks the session, or a short-lived signed file link, on every full note and file. Hiding a button is not the control.

Sign-in is a magic link only. Session cookies are HTTP-only and, in production, secure. State-changing requests require a CSRF token. The inquiry form uses a honeypot field and a per-address rate limit.

## Speech

`src/server/services/tts.ts` defines a `TtsProvider` with a single `synthesize` method. `OpenAiTtsProvider` is the default. Voice and model always come from `TTS_VOICE` and `TTS_MODEL`. To swap providers, implement the interface and return it from `createTtsProvider`.

## Import into Replit

1. Create the Git repository from this project (the Create repo control in the agent view, if this checkout does not have a permanent remote yet).
2. In Replit, create a new App and choose **Import from Git**. Point it at that repository. The `.replit` file starts `npm run dev` and the deployment runs `npm run build` then `npm start`.
3. Open the App Storage tool and create a bucket so uploaded packets survive a restart. Leave `STORAGE_DRIVER` unset, or set it to `replit`. The app selects Replit storage when it sees `REPL_ID`. It uses the bucket in `STORAGE_BUCKET_ID` if you set one, otherwise `DEFAULT_OBJECT_STORAGE_BUCKET_ID` (the id Replit writes when App Storage is provisioned), then `REPLIT_DEFAULT_BUCKET_ID`, then the default bucket from the Replit sidecar. If none of those is set, it stores files under `STORAGE_DIR` and logs a warning instead of exiting.
4. Add a Postgres database. Replit sets `DATABASE_URL`.
5. In Secrets, set `SESSION_SECRET`, `ADMIN_EMAILS`, `MAIL_FROM`, `APP_BASE_URL`, and `RESEND_API_KEY`. Add `OPENAI_API_KEY` when you want generated narration. Set `TTS_VOICE` and `TTS_MODEL` only if alloy / tts-1 is not the voice you want.
6. Set `APP_BASE_URL` to the Replit dev URL while you are trying sign-in, then to `https://statehousebriefings.com` before the domain goes live. Magic links use this value.
7. Run the app once. Migrations run on boot. In production, sample data is not loaded unless `SEED_SAMPLE=true`. For a dry run, set that once, confirm the library, then remove the sample client `client@example.com` from the allow-list and unpublish or delete the sample week before inviting real clients.
8. Publish the app (Autoscale). The build command is `npm run build` and the run command is `npm start`. The process listens on `0.0.0.0` and `PORT` (5000 in `.replit`).

## Point statehousebriefings.com at it

1. Deploy the Replit app first and confirm the `.replit.app` URL loads the library.
2. In the deployment pane, open **Settings → Custom domains** (Replit labels this Linking or Domains, depending on the current UI) and add `statehousebriefings.com`. Add `www.statehousebriefings.com` as well if you want it.
3. Replit shows the DNS records. At the registrar, create the records it displays. For an apex domain that is typically an `A` record and sometimes a `TXT` verification record. For `www`, it is a `CNAME` to the host Replit names. Use the values on screen; they are specific to the deployment.
4. Wait until Replit reports the certificate as active.
5. Set the secret `APP_BASE_URL` to `https://statehousebriefings.com` and restart. Request a fresh sign-in link and confirm it uses that host.
6. In Resend, verify the domain you used in `MAIL_FROM` (SPF and DKIM) so the magic links are delivered.

## What this version does not do

Full-text archive search, a private per-client podcast feed, a weekly digest email, and a CRM connection are not built. The columns listed above are the seam for that work.

The sample briefings are labeled Sample. They are placeholder text for layout and access review. They are not records of hearings, and they do not name people or quote anyone.

## Photograph

The hero and the Open Graph image are from “Maryland State House located in Annapolis, Maryland,” Carol M. Highsmith, Library of Congress Prints and Photographs Division, [item 2011631168](https://www.loc.gov/item/2011631168/). The photograph is in the public domain. The hero crop is served from `public/images/maryland-state-house.jpg`.

The navy, gold, Playfair Display, and DM Sans pairing follows the public site at [kresshammen.com](https://kresshammen.com). Gold is used on navy and as a rule. Body text on the cream page is navy, which meets WCAG AA.
