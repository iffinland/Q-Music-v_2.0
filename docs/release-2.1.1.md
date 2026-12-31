# Q-Music 2.1.1

Find every song. This release also includes everything from 2.1.0, which was
published on QDN only. The owner tested both versions in Qortal Hub.

## What's new

- **Search finds all music.** Search covers every song and playlist known to
  your node; it used to check only the newest ones. Capital letters, accents and
  punctuation do not matter, and part of a name is enough: `beyonce` finds
  Beyoncé and `acdc` finds AC/DC. Cyrillic names are also found by their Latin
  spelling. The best title and artist matches come first.
- **Real titles and artists.** Nodes list about 1300 songs and playlists without
  their title and artist, so they appeared under the publisher's name. Q-Music
  now shows the real ones for almost all of them.
- **Better Browse.** Letter buttons work by artist or by song title, with 0–9 and
  Other for names in other alphabets. The page shows how many songs match.
- **NodeFM songs.** Songs published through NodeFM appear with their title,
  artist, cover and a Published @ NodeFM label. Search for `nodefm` to see them.
- **Choose your name.** Accounts with several Qortal names can choose the active
  one from the account button.
- **New look by default.** Modern layout and light theme for new users, and a
  default cover for music published without one. Appearance still offers Classic,
  and dark mode is one click away.
- **Faster.** All pages share one song list instead of loading their own.
- **Safer waiting.** Q-Music waits as long as the Hub approval window. A payment
  without an answer is reported as unknown, not as failed.

See the [changelog](https://github.com/iffinland/Q-Music-v_2.0/blob/v2.1.1/CHANGELOG.md)
for the full list and the
[user guide](https://github.com/iffinland/Q-Music-v_2.0/blob/v2.1.1/docs/user-guide.md).

## Good to know

- Search and artist pages depend on what your node knows. Artist names come from
  the publications; they are not verified accounts.
- About 50 songs and playlists still have no title, because the node could not
  return it. Q-Music tries again later.
- Ear-Bump and NodeFM originals stay read-only in Q-Music. NodeFM playlists are
  not listed.
- A light or dark choice made before 2.1.0 is not kept; choose it once more.
- The limits of [2.0.4](https://github.com/iffinland/Q-Music-v_2.0/blob/v2.1.1/docs/release-2.0.4.md)
  on mirroring, file sizes and audio formats still apply.

## Downloads

- `Q-Music_2.1.1.zip` — the Q-App, ready to publish or load, with `index.html` at
  the root.
- `Q-Music_2.1.1_source.zip` — source of the exact tagged commit.
- `BUILD-INFO.json` — version, source commit and packaging information.
- `SHA256SUMS.txt` — checksums.

After loading the app, check for **v2.1.1** at the bottom of the sidebar.
