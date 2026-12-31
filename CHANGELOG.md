# Changelog

## 2.2.0 — 2027-01-01

- Add Q-Music Player, a widget for Home in Qortal Hub and GO. It plays the latest
  songs, a random mix of all songs, or your favorites, and opens the song in
  Q-Music. It is built from `widget/` into one file and published separately.
- The app and the widget pause each other, so only one plays at a time.
- The app remembers which Library is in use on this device, so the widget can show
  its favorites.

## 2.1.1 — 2026-12-31

- Search covers every song and playlist known to the node. It used to check only
  the newest 50 of each, so most songs were not found.
- Search ignores capital letters, accents and punctuation, finds Cyrillic names
  by their Latin spelling, finds songs by source app (nodefm, ear-bump, q-music)
  and lists the best title and artist matches first.
- Show the real title and artist of about 1300 songs and playlists that nodes
  list without them. They used to appear under the publisher's name. Known
  details ship with the app; missing ones are read in the background.
- Show 80 small playlists that were hidden as if they had been removed.
- Browse: letter buttons by artist or song title, with 0–9 and Other, disabled
  when empty, and the number of matching songs.
- Song pickers for playlists search the whole song list. Discover Mix picks
  evenly from it.
- Faster: all pages share one song list instead of loading their own, song
  details open from it at once, and missing covers are not requested repeatedly.

## 2.1.0 — 2026-12-31

- Accounts with several Qortal names: choose the active name from the account
  button. The choice is remembered per wallet on this device. Without a choice,
  Q-Music uses the name selected in Hub, then the primary name.
- List songs published through NodeFM with a Published @ NodeFM label, their
  titles, artists and covers. Numbered station jingles are left out. The
  originals stay read-only in Q-Music.
- Show a default cover for songs and playlists published without one.
- New default appearance: Modern layout and light theme. An explicit choice made
  with the Classic/Modern selector is kept; the light/dark choice made in earlier
  versions is not, because they also saved it without a choice.
- Wait as long as the Hub approval window for sign-in, tips, support payments
  and follow rules. An unanswered payment is reported as unknown, not failed.

## 2.0.4 — 2026-11-22

- Add remembered Classic/Modern skins via Appearance, independently of light/dark
  mode, sharing the same player, Library and publishing logic.
- Refresh Home/Browse layouts, responsive shared cards, square artwork, themed
  horizontal rails, Modern icon-only collapsed navigation, numeric pagination,
  and detail dialogs preserving their originating collection.
- Bring Library/My Music into the shared visual system with independent sections.
- Add repeat-one/repeat-queue and current-queue shuffle with traversal history.
- Link artist/publisher names from cards, details, playlist tracks and the player
  to scoped publisher and incrementally searched artist collections.
- Add unified search with result categories, available indexed metadata/tags,
  partial-result labels, manual continuation and retained independent cursors.
- Add Discover Mix with bounded recent/older chronological sampling, preview and
  explicit playback, without a full-catalog scan or interrupting existing audio.
- Add explicit own-node publisher-follow mirroring and management of Q-Music's
  follow rules. Scope includes all publisher content; retention/downloads depend
  on native node policy/capacity, not a dApp permanent-pin guarantee.
- Add in-app Help and shared publishing format hints.
- All runtime phases PASSED through RC8; 322 automated tests across 33 files.
- Retain 2.0.3 listening/recovery/Ear-Bump work. No Core/Hub changes included.

## 2.0.3 — 2026-11-21

- Restore Ear-Bump song/playlist discovery and playback with independent catalog
  pagination, embedded playlist art support and read-only original publications.
- Label recognized publications Published @ Ear-Bump or Published @ Q-Music.
- Recover initial media errors with fresh isolated audio attempts, QDN readiness
  checks and up to two automatic retries; use neutral load-error messages.
- Add accessible song seeking and a compact speaker volume popup with a widening
  level graphic, percentage, mute and restore.
- Remove the in-app change-log system and logo version. The sidebar version and
  document title are generated from package.json at build time.
- Retain all accepted 2.0.2 repairs. Final RC4 runtime PASSED; 250 automated tests.
- No Core/Hub changes. QDN availability, codecs and stream/range support remain
  platform constraints; seeking does not fetch a complete audio blob.

## 2.0.2 — 2026-11-20

Consolidates the user-accepted listening/browsing, publishing (RC3),
Library/accounts (RC4), likes/comments (RC5) and startup/stability (RC6) phases.

- Correct raw catalog pagination, publisher/service/identifier isolation, partial
  results, search selection and playlist load failures.
- Playback session cancellation, media-event state, bounded retry and recovery.
- Simplified song/album/playlist publishing, mobile MP3 selection, bounded covers,
  full DOCUMENT metadata, preserved IDs and durable partial/uncertain jobs.
- Wallet/name-isolated Library, explicit sync and tombstones/removal-aware merge.
- Scoped likes/comments, targeted paging, supported logical removals, persisted
  pending writes, account/page guards and explicit uncertain-send retries.
- Smaller startup assets, on-demand balance reads, account deadlines, stable
  router/page boundaries, trusted Hub messages and blocked-storage recovery.
- Browser/Hub download handoff and bounded/cancellable automatic audio reuse.
- 214 regression tests, lint/build CI, release packaging and checksum automation.

RC2 publishing failed runtime testing and was superseded by accepted RC3. RC6
passed runtime testing, with the user reporting materially improved load speed.
The stable version changes release metadata/docs/packaging after accepted RC6;
no additional feature redesign was introduced during finalization.

Known remaining limits: separate Core request-slot/HTTP Range defects; unavailable
QDN resources; platform codec support; eventual indexing/availability; bounded
counts; logical rather than historical deletion. Automatic existing-audio reuse
while editing is limited to 64 MiB; selected-file publishing and listening are not.
