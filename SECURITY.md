# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 1.5.x | ✅ |
| 1.4.x | ✅ |
| < 1.4 | ❌ (please update) |

## Reporting a vulnerability

Please **do not** open a public issue for security vulnerabilities.

Instead, report them privately:

- GitHub private vulnerability reporting: <https://github.com/Georg-Meinecke/yt-downloader/security/advisories/new>
- or contact the maintainer via the email address shown on
  <https://github.com/Georg-Meinecke>

Include as much detail as you can:

- affected version (see *Settings → About*)
- steps to reproduce
- impact (e.g. arbitrary file write, code execution, privacy)
- any proof-of-concept or suggested fix

You will get an acknowledgement as soon as possible, usually within a few days.

## What is in scope

- the Electron main/renderer code in `src/`
- the update mechanism (`latest.json` verification, silent install)
- the bundled-tool repair/download path (URLs, file handling, extraction)
- cookie handling (cookies must never leave the machine except to YouTube itself)

## What is out of scope

- vulnerabilities in upstream projects (yt-dlp, FFmpeg, Deno, Electron, Chromium) –
  please report those to the respective projects
- social engineering or physical attacks
- issues that require a compromised operating system or administrator access already
