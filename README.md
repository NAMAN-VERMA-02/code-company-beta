# Code Company (beta)

A small TV beside Claude Code. While your Claude works, watch what is worth a look, and meet someone who is building something too.

![Channel 2: Claude's steps on the left, a chat with somebody who also builds in React on the right](docs/meet.png)

**Beta.** Meeting others works with an invite code, for a small group of friends. Without a code the second person is you, in a second window. The people and files in the pictures are made up.

## Try it

Needs Node 22 or newer, Chrome, and Claude Code 2.1.275 or newer. Made and tried on Windows 11 only.

Once, in Claude Code (then start a new session):

```
/plugin install code-company --marketplace NAMAN-VERMA-02/code-company-beta
```

Whenever you want the TV:

```
/code-company:tv
```

It opens in Chrome. The command stops on your computer, so Claude never gets it. Give Claude a job and turn the knob to channel 1. For channel 2, type the invite code a friend gave you. No code? Click "Open a second TV" and tick "I am free now" there. Ten minutes after you close the last TV it switches itself off. `/plugin uninstall code-company` takes the hooks out. Only a small key file in `~/.code-company` stays, you can delete it.

The plugin shows every project you use Claude Code in, and all of that stays on your computer. Only want one project? Run this in its folder instead (Claude Code 2.1.292 or newer):

```
claude plugin install code-company --marketplace NAMAN-VERMA-02/code-company-beta --scope local
```

To work on the code: clone it, start Claude Code with `claude --plugin-dir path/to/code-company-beta`, and `node tv.mjs` switches the TV on in a terminal, where you can read its errors.

## What it does

| | |
|---|---|
| **1. Watch** | Every read, edit and command as it happens. Money, login, deletes, failed commands and a test changed without its code are marked, with the reason. These are word lists, not AI, and they can be wrong. |
| **Claude needs you** | When Claude waits for your OK or asks you something, the TV says so after about seven seconds, on every channel and in the title of the tab. |
| **Correct** | "Copy: not this" puts a correction on your clipboard. Paste it in Claude Code, also while it works. |
| **2. Meet** | One line about what you build, then Next, Stop, Rate, Report. People whose lines share words meet first. When a Claude is done, the room closes in ten seconds. |
| **Languages** | Chrome translates what the other person writes, on your computer. The first time per language it needs a click and a download by Chrome, which can get stuck. Hindi in English letters is not translated. |
| **Keep on top** | The TV moves into a small window above your other windows. |

<img src="docs/popup.png" width="330" alt="The small window: an edit about money is marked in red, and a correction for it was just copied">

## Your Claude limit

The TV never calls a model and its hooks print nothing, so it adds nothing to what Claude reads. Opening it with `/code-company:tv` takes 0 tokens. Claude does not wait for it between steps, only at the start and the end of a job: about 0.2 seconds each time on an 8 GB laptop.

## Two walls

- The other person sees the line you typed, your language, your messages, and when your Claude is working. Never code, file names, folders or prompts.
- What they write never reaches your Claude. Nothing on the TV does, unless you paste it yourself.

`test/walls.test.mjs` checks both. The TV's own server listens on 127.0.0.1 only and refuses every call without its random key, or from another website.

## The online room

With an invite code, your line, your language, your messages and whether your Claude works go through our room, a small server at Render. It passes them on, writes nothing down and forgets everything when it restarts. Like every website, the host can see your internet address. The room gets a made-up number for your TV, so that a report still counts when you come back; the other person never sees it. Without a code, nothing goes there.

Your own room: `ROOM_CODE=<at least 12 letters> node room.mjs` on any server, and `CODE_COMPANY_ROOM=<its address>` for the TV. `node tools/bots.mjs <address> <code>` sends thirty made-up visitors to it.

## Not ready for strangers

The room is for friends with a code. Before strangers may come in it needs: a login (GitHub), 18 and over, somebody who reads reports, blocks that survive a restart, limits against spam, terms and a privacy page, legal advice, paid hosting, and enough people at the same hour that the room is not empty.

## Tests

`npm test` runs everything that needs no account, also the real page in a hidden Chrome. `node tools/steer.mjs` is the test with real Claude: three short Haiku jobs, pass mark 3 of 3. **Result on 2026-12-25: 3 of 3.** A correction sent in Claude Code itself, in the middle of a job, was followed every time. Before that the TV handed the same words over through a hook: 0 of 3. Claude ignored them, because they did not look like they came from the user, and it is right to be careful. That is why the TV only copies. Only Haiku was tried, and the test sends the message through Claude Code's `-p` mode, not by pasting with a hand.

## Thanks

No code was copied, but these taught us a lot: [waiting-room](https://github.com/Dav1dyang/waiting-room) (rooms that live as long as the wait, an honest count) and [Cowait](https://github.com/JaspinXu/Cowait) (that failed commands are a separate event).

## License

MIT
