# Imagine Library

Browse, search and group your Grok Imagine generations — Android, Material 3 dark.
Svelte 5 + TypeScript + Tailwind v4, packaged as a PWA **and** a native Android app (Capacitor 8).

## Run it on your phone

### A) Android APK, no tools on your PC (GitHub Actions)
1. Push this folder to a GitHub repo (`main` branch).
2. Actions → **Android APK** builds `app-debug.apk` automatically (~4 min).
3. Open the run on your phone → *Artifacts* → download, unzip, install
   (allow "Install unknown apps" for your browser once).

### B) Android APK built locally
Requires Android Studio (or the Android SDK + JDK 21).
```bash
npm install
npm run android:apk          # → android/app/build/outputs/apk/debug/app-debug.apk
# or: npm run android:sync && npm run android:open   (then Run ▶ in Android Studio)
```
Install via USB: `adb install android/app/build/outputs/apk/debug/app-debug.apk`

### C) Installable web app (PWA)
- **GitHub Pages:** Settings → Pages → Source: *GitHub Actions*; the **Deploy PWA** workflow
  publishes on every push. Open the URL in Chrome on the phone → ⋮ → *Install app*.
- **Same Wi-Fi, quick test:** `npm run build && npm run preview` → open
  `http://<PC-IP>:4173` on the phone. (Install/offline needs HTTPS, so use Pages for that.)

## Getting your data in
**Import** tab → *Import export file* (or *Paste*). Accepts the Grok/Imagine export JSON
(conversation list with `latestAssetMetadata`: `assetId`, `key`, `prompt`, `modelName`,
`aspectRatio`, `rRated`, `thumbhash`). The importer walks the whole JSON tree, so nesting
differences don't matter; duplicate `assetId`s are merged. Re-importing keeps your
favorites, ratings, notes and collections.

- Media comes from `https://assets.grok.com/<key>` and is downloaded onto the phone
  (see **Offline** below). Items not downloaded yet are streamed, or fall back to the
  thumbhash preview.
- Videos in the same conversation as an image become an **image → video chain**; several
  images in one conversation become **Variations**.
- Everything is stored locally (IndexedDB). Nothing is uploaded.

### Updating the Android app
Every CI build gets a higher version (`1.<run number>`, shown at the bottom of the
Import screen) and is signed with the same key (`android/app/imagine-debug.keystore`),
so a new APK installs over the old one and keeps your library and downloads.
Builds made before this change were signed with random keys: uninstall that old app
once, then install the new APK.

## Desktop app (Windows)
Same app in an Electron window, with a desktop layout: navigation rail, up to 9 grid
columns, detail view with media left and info right, arrow keys / Esc.
- **Get it:** GitHub → Actions → *Desktop (Windows)* → latest run → *Artifacts* →
  `imagine-library-windows` (setup `.exe` and a portable `.exe`, unsigned: on the
  SmartScreen prompt choose *More info → Run anyway*).
- **Grok sign-in:** Offline → *Sign in* opens grok.com in its own window. Downloads then
  use that session's cookies (stored only in the app, `persist:grok` partition).
- **Download folder:** default `Pictures\Imagine Library` (`media\`, `thumbs\`), changeable
  in Offline (existing files are moved). *Save to folder* copies a collection/selection
  to `<folder you pick>\<collection>\` with readable file names.
- Run from source: `npm install && npm run desktop`. Build: `npm run desktop:win`
  (Windows) or `npm run desktop:dist` (current OS).
- Code: `electron/main.ts` (window, `app://` protocol with Range support, downloads,
  dialogs), `electron/preload.ts` (bridge), `src/lib/desktop.ts` (types).

## Home
The start screen shows what you're working on:
- **Review** – requests (`responseId`) with several results where not every result is
  decided yet. One request at a time, side by side: tap the takes to keep, then
  *Keep n · reject the rest* (or *Keep all*, skip, back). Keys: 1–9 toggle, Enter, A, S, ←/→.
  Rejected items are hidden in the library and in projects (dimmed in chains / lineage);
  the **Rejected** filter in the library shows them to bring some back. Keep / Reject are
  also in the detail view (keys K / X).
- **Backup** – how much is on this device, and how much was deleted on Grok (see Backup).
- **New** – items created since you last tapped *Mark seen* (first time: last two days).
- **Scenes without a clip** – open storyboard scenes of all projects, with the number of
  clips already made from the start frame.
- **Chains that grew last**, and your **projects**.

## Projects
A project is what used to be a collection plus a film: the assets you gathered for an idea
(*Assets* tab) and the scenes planned from them (*Storyboard* tab). Old films are moved into
projects on first start: a film with one pool collection moves into it; otherwise a new
project named after the film gets the pool's items and the scenes. Picking a start frame or
clip from elsewhere adds it to the project.

## Views and filters
Library views (`src/lib/libraryViews.ts`). Every view is a flat list of sections – a
heading (day, conversation, chain, video) plus its items as a wrapping grid or a
left-to-right row – rendered the same way, in steps of 60 tiles:
1. **Date** – grouped by day (⇅ newest / oldest first).
2. **Date › Conversation** – days, and inside each day its conversations
   (`sourceConversationId`, named after the conversation title or its first prompt) and
   the items without one. *Auto-group* sits here.
3. **Chains** – generation chains (`inputAssets` / `rootAssetId` / parent links) left to
   right in the order they were made; sorted **Recent** (last updated first) or
   **Longest**. Filters pick chains without cutting them apart.
4. **Videos** – every generated video by creation date with its whole line: all sources
   it was made from (any depth), the video (highlighted, scrolled into view) and what was
   made from it afterwards.
5. **Grouped** – projects as stacks among the items that aren't in one.
Every section can be added to a project as a whole (**Group**); sections already fully
in a project show "In …".

Filters: **Ungrouped** (hides everything you've already sorted into a project),
**Generated / Uploads** (`isModelGenerated`, `fileSource`), **Images / Videos**,
**Rejected** (only rejected items), plus favorites only (♥).
Tiles are laid out in rows (`flex-wrap`); the size button sets the tile height
(60–480 px, also Ctrl/⌘ + mouse wheel) and *Aspect* / *Square*. The scroll position
stays when you open an item and come back, or switch tabs. The detail view shows source
and generation type (`mediaGenInput`: text-to-image, image edit, text-to-video,
image-to-video …), links to the item's conversation / chain, **Lineage** (up to six levels
before and after: what it was made from, and what was made from it), *Same request*
(`responseId`), and – when it was made from a step with a similar prompt – a word diff
*Changed from the step before* (otherwise that step's prompt).

Data model: every asset has an optional `origin` (absent = Grok Imagine; prepared:
`comfyui`, `hf`, `local`), and lineage only uses the generic links `inputs` / `parent`, so
other sources can join later without changes to the views. Review decisions are `pick`
(`keep` / `reject`), the archive state `listed` / `gone`.

Everything comes from Grok's data, no guessing. The official data export has no
conversation ids, inputs or upload flags; those come from **live sync**, which reads
`GET /rest/assets?includeImagineFiles=true&source=SOURCE_ANY&pageSize=100&pageToken=…`
(the list behind grok.com/files) before the Imagine post list. Both passes run
independently; incremental runs stop after two pages that bring nothing new.

Storyboard and film (project → *Storyboard* tab):
1. **Pool**: the project's assets (rejected ones left out).
2. **Storyboard**: scenes in order. Each scene has a start frame from the pool, a video
   prompt (the image prompt is one tap away) and its clip. *Generate in Grok* copies the
   prompt and opens the start frame in Grok; after the next sync the videos made from that
   frame (inputAssets / parent) show up under the scene – tap one to use it. Any pool
   video can also be picked as a clip directly. Scenes move up / down.
3. **Film**: *Play* runs all clips back to back (two players take turns, so the next clip
   is preloaded). *Export* records them into one file: clips are made offline first, each
   frame is drawn onto a canvas of one size (the first clip's, letterboxed), the sound
   goes through Web Audio (silence where a clip has none), and MediaRecorder writes MP4
   (H.264/AAC) where supported, otherwise WebM. It takes as long as the film runs and
   works the same on desktop (→ <library folder>/Films), Android
   (→ Documents/Imagine Library/Films) and in the browser (download).

Design: **Adtron design system** (dark theme) – graphite neutrals (`bg` #1a1c20, `panel`
#212429, `chip` #262a30), one warm terracotta accent (#d97757) for where you are and what to
do next (active nav item, primary buttons, toggles, progress, selection), borders instead of
shadows (panels: 1px hairline, 16px radius; media tiles 14px), everything you press is a pill,
quiet uppercase section labels and loud tabular numbers. Geist for everything (`ss01`,
`cv01`), Instrument Serif italic only for the page-title qualifier ("Library *14,122 items*").
Desktop: 236px sidebar with wordmark. Tokens and recipes (`panel`, `section-label`,
`page-title`, `title-q`, `chip-fill`) in `src/app.css`; source: the *Adtron Design System*
artifact.

Performance (14k library):
- Storage is split into 32 buckets (`il2:b:<n>`, bucket = hash(id) % 32) plus a small
  `il2:meta` (collections, settings, history) and `il2:order`. One effect per bucket
  watches only its items, so a favorite rewrites ~1/32 of the library instead of all of
  it (main thread blocked ~830 ms → ~20 ms on desktop). v1 data is migrated on first start.
- Filtering / grouping runs on `app.lite`, plain copies of the fields it needs, rebuilt
  only when such a field changes (`app.rev.struct`); favorites / collections have their
  own counters, so they don't regroup the library.
- The library stays mounted across tabs; tiles render in steps of 60.
- Offline file list: written 0.7 s after a change, at most every 3 s while downloading.

Thumbnails and videos from assets.grok.com are loaded with the Grok sign-in cookies:
the app page is another site than grok.com (https://localhost on Android, app://imagine
on desktop), so the WebView would not send them and private assets were refused.
Android intercepts those requests natively (`GrokAssets.java`, Range passed through for
video seeking); the desktop app adds the `persist:grok` cookies via `webRequest`.
There are no blurred placeholders any more (thumbhash was removed); tiles that can't load
show the striped placeholder.

Auto-group conversations (Import & settings → Organize, or the Auto-group button in the
Conversations view): every conversation with 2+ items gets a collection named after it;
new items of a linked conversation join it after sync / import. Items taken out by hand
stay out (`removed`), and a deleted auto collection isn't created again (`autoSkip`).
The Group button in the Conversations view links the conversation the same way.

Grid thumbnails on Android: tiles request `…?il-thumb=<px>`; `GrokAssets.java` downloads
the image once, scales it down (inSampleSize + scale) and keeps it in the cache folder
(LRU, 400 MB). Detail view loads the original. Import / sync batches merge in place
(only changed fields of affected items), so a batch no longer rebuilds or re-saves the
whole library.

Android back button / gesture: `MainActivity` asks the web app first (`window.ilBack`):
it closes the detail view, sheets, selection or goes back a screen; on the start screen
the first press shows "Press back again to close", the second one puts the app in the
background.

## Live sync (Android + desktop)
Import tab → **Live sync with Grok**. After signing in (Offline tab or the button on the
card) the app reads your asset list (see *Views*) and the same list grok.com/imagine loads — `POST /rest/media/post/list`
`{ limit, filter: { source }, cursor }` → `{ posts[…childPosts], nextCursor }` — from a
hidden grok.com page, so requests carry your session like the website's own.
- **Sync now** is incremental: newest first, stops after two pages with nothing new.
  **Full sync** walks everything and refreshes sizes, models and image→video links.
- Which `source` covers the whole library is undocumented; the app probes a few values
  and keeps the one returning the newest posts (re-checked weekly). *Liked* limits it to
  liked/saved posts.
- Optional quiet sync on app start (at most every 30 min). New items are downloaded
  automatically if *Download automatically* is on.
- Unofficial endpoint: it can change without notice. The data export import stays as a
  fallback. Re-importing an export never overwrites better data (size, length, model,
  links) the library already has.

## Official xAI export
The account export from grok.com (Settings → Data → *Download your data*, file
`prod-grok-backend.json`) is imported directly: every entry of `media_posts`
becomes an item. The post id is the asset id, so files are fetched from
`assets.grok.com/users/<user_id>/generated/<id>/image.jpg` and
`…/generated_video_hd.mp4` (falls back to `generated_video.mp4`, `original_image.jpg`).
That export has no aspect ratio, so tiles start square and get their real size
once the file is downloaded.

## Backup & downloads
**Backup** tab → *Download all*. Every image and video is copied onto the device; the app
then works with no connection at all.
- **Android app:** native downloads (no CORS limits) into the app's private storage
  (`files/media/<id>.<ext>`) plus a 384 px JPEG thumbnail per item (`files/thumbs/`) so the
  grid stays fast with thousands of items. Real pixel size and video length are read from
  the file. Optional **grok.com cookie** (Offline → cookie) if Grok answers 401/403.
- **Browser/PWA:** stored in Cache Storage and served by the service worker from
  `./offline/…` — only works if assets.grok.com allows CORS.
- Videos: HD / SD / off (off keeps them online-only to save space).
- Automatic after each import and on app start (toggle), Wi-Fi-only mode, 1–6 parallel
  downloads, pause / resume / stop, retry failed, per-file progress.
- **Per project:** download for offline, or **Save to phone** → copies the files to
  `Documents/Imagine Library/<project>/` (Files app; browser: normal downloads).
- **Archive:** a *full* live sync walks the whole asset list. Every asset in it is marked
  as listed; an asset that was listed before and is missing from a later complete listing
  was deleted on Grok – it stays here, marked *Archived* (Backup tab, Home, detail view).
  Assets never seen in a listing (only from an old export) aren't judged.
  Also from the detail page and the multi-select bar (*Save*).
- Downloads pause while Android puts the app in the background; keep it open for big runs.

## Features
- Library: rows with adjustable tile size (aspect or square), day sections, filters (Images / Videos / Favorites / Ungrouped / Rejected),
  progressive rendering for large libraries
- Long-press a tile → multi-select → Add to project / Group / Favorite / Save
- Every group in the library (conversation, chain, day) has a **Group** button:
  adds the whole group to an existing or new project (named after the group); groups
  already fully in a project show "In …". Not offered for "Without conversation id"
- Projects are editable: rename (✎), a note per project (e.g. where the scene goes next),
  *Add items* (opens the library in select mode), select items → Remove / Move to / Add to,
  *Merge into…* another project. In the overview, long-press projects → **Merge**
  (the first selected one is kept; notes and storyboards are combined) or Delete
- Detail: real image/video, favorite, 5-star rating, notes (searchable), chain, variations,
  projects, keep / reject, lineage, prompt diff, metadata with copy, Open/Remix in Grok
- **Prompt-type filter** in search and in every library view (chips with counts, several at
  once): Grok's generation type – text-to-image, image edit, text-to-video, image-to-video
  (also video edit / extend and template when Grok reports them), uploads. Without
  `mediaGenInput` (official export) the type comes from the links: an image made from an
  image = image edit, a video made from an image = image-to-video; the rest shows as
  "unknown type" until live sync fetches the asset details.
- Search results sorted **Newest / Oldest** and optionally **grouped by prompt** (same words,
  ignoring case / spacing / trailing punctuation): one row per prompt with the number of
  results, their types and date range; tap to expand all results. The detail view steps
  through results in the order shown.
- Search with highlights, scopes (All / Prompt / Notes / Metadata) and field filters:
  `seed:` `mode:` `model:` `kind:` `ratio:` `note:` `prompt:`
- Projects: create, rename (tap title), delete, save a conversation / chain as a project
- Android back gesture/button navigates inside the app

## Project layout
```
src/App.svelte                 shell: nav bar, bulk bar, sheets, toast
src/lib/app.svelte.ts          app state (runes), navigation + history, import, persistence
src/lib/importer.ts            tolerant Grok export parser + merge
src/lib/offline.svelte.ts      download queue, on-device storage, thumbnails, export
src/lib/views.ts               date / conversation / chain views, filters
src/lib/search.ts              query parsing, matching, highlight segments
src/lib/lineage.ts             lineage levels, prompt word diff, origin labels
src/lib/screens/*.svelte       Home, Review, Library, Detail, Search, Collections (projects), CollectionView (project), Offline (Backup), Sync (Import)
src/lib/components/*.svelte    Tile, Media, Chip, Toggle, Sheet, Icon…
scripts/subset-icons.py        rebuilds the 42 KB Material Symbols subset from scripts/icons.txt
android/                       Capacitor Android project
```
New icon? Add its name to `scripts/icons.txt`, then
`pip install fonttools brotli && python3 scripts/subset-icons.py`.
