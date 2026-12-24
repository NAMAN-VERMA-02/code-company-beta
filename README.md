# Code Company (beta)

A small TV beside Claude Code. While your Claude works, watch what is worth a look, and meet someone who is building something too.

![Channel 2: Claude's steps on the left, a chat with somebody who writes Portuguese on the right](docs/meet.png)

**Beta.** It runs on one computer only: the second person is you, in a second window. There is no online lobby yet. The people and files in the pictures are made up.

## Try it

Needs Node 22 or newer, Chrome and Claude Code. Made and tried on Windows 11 only.

```
git clone https://github.com/NAMAN-VERMA-02/code-company-beta
node code-company-beta/tv.mjs path/to/your-project
```

This adds hooks to that one project (`.claude/settings.local.json`), switches the TV on and opens it. Start a Claude Code job in the project and turn the knob to channel 1. For channel 2, click "Open a second TV" and tick "I am free now" there.

Take the hooks out again: `node code-company-beta/tv.mjs off path/to/your-project`. Do this before you move or delete the `code-company-beta` folder, or Claude Code will look for a hook that is gone.

## What it does

| | |
|---|---|
| **1. Watch** | Every read, edit and command as it happens. Money, login, deletes, failed commands and a test changed without its code are marked, with the reason. These are word lists, not AI, and they can be wrong. |
| **Correct** | **Does not work yet.** You can type a note or press "Not this", and it reaches Claude after the step it is on, but Claude does not follow it (see Tests). For now, type corrections in Claude Code itself. |
| **2. Meet** | One line about what you build, then Next, Stop, Rate, Report. People whose lines share words meet first. When a Claude is done, the room closes in ten seconds. |
| **Languages** | Chrome translates what the other person writes, on your computer. The first time per language it needs a click. Hindi in English letters is not translated. |
| **Keep on top** | The TV moves into a small window above your other windows. |

<img src="docs/popup.png" width="330" alt="The small window: an edit about money is marked in red">

## Your Claude limit

The TV never calls a model. The hook prints nothing unless you sent a note, so only the words of your own notes reach Claude. What it does cost is time: about 0.2 seconds per tool call on an 8 GB laptop, nearly all of it Node starting up.

## Two walls

- The other person sees the line you typed, your language and your messages. Never code, file names, folders or prompts.
- What they write never reaches your Claude.

`test/walls.test.mjs` checks both. The server listens on 127.0.0.1 only and refuses every call without its random key, or from another website.

## Not ready for strangers

Before this may go online it needs: a login (GitHub), 18 and over, somebody who reads reports, blocks that survive a restart, limits against spam, terms and a privacy page, legal advice, paid hosting, and enough people at the same hour that the room is not empty.

## Tests

`npm test` runs everything that needs no account. `node tools/steer.mjs` is the test with real Claude: three short Haiku jobs, pass mark 3 of 3. **Result on 2026-12-25: 0 of 3, not passed.** Every note arrived within two seconds, while Claude was still working. Claude then ignored it, because a note that comes through a hook does not look like it comes from you, and Claude is right to be careful with such text. Only Haiku was tried.

## Thanks

No code was copied, but these taught us a lot: [waiting-room](https://github.com/Dav1dyang/waiting-room) (rooms that live as long as the wait, an honest count) and [Cowait](https://github.com/JaspinXu/Cowait) (notes through hooks, and that failed commands are a separate event).

## License

MIT
