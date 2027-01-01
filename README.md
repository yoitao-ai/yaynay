# YayNay

**For people who run several agents and bots in [Orca](https://github.com/stablyai/orca).**
Their questions end up scattered across tabs and chats. YayNay puts them on one page: your agents are asking. Yay or nay?

[中文说明](README.zh-CN.md)

![Answering a bot's question, then opening it in Orca when the bot hasn't accepted the reply, and moving a to-do on the board](assets/demo.gif)

### [Install from the Orca plugin directory →](https://orca.dev/plugins/yoitao-ai/yaynay)

Click **Open in Orca** there, then approve its permissions. Open it from the status bar item or the command **YayNay: Open**.

Already added the community catalog? Search for **YayNay** in **Settings → Plugins**, or run:

```sh
orca plugin install yoitao-ai.yaynay
```

Nothing to show yet? Press **See a sample** on the first screen. It is made-up data, and nothing you click there is sent anywhere.

*A community plugin. Not made or endorsed by the Orca team.*

## What it does

- **Your turn**: every question your bots are waiting on, one card each, with the answers they suggested. Click one, or type your own, and it goes to the chat that asked as a message. It is sent after 4 seconds, and you can undo until then. Orca tells the bot it can't verify who sent that message, so the bot may ask you again, especially before a deploy, a payment or a delete. For those, press **Answer in Orca**: it opens that item, and the answer you give there is official. If the bot hasn't accepted your reply, the question comes back to your list.
- **Checked before sending**: if the chat is closed or the question has changed, nothing is sent. In the instant after that check Orca may still deliver to the bot's home chat, or the question may be updated; the message quotes the question where it can, so the bot can tell which one you answered.
- **Sessions waiting on you**: agents that stopped to ask. YayNay takes you there; it does not answer for them.
- **To-dos and a board**: To do, In progress, Waiting on others, Done. Hand a to-do to a bot or an agent after you confirm. Dragging a bot's card to In progress also asks before telling it anything.
- **Work log**: the last 7 days of sessions, with an optional AI summary.
- English and Chinese, light and dark.

## What it does not do

- It never answers, approves or hands off anything on its own.
- It does not replace Orca's chats or terminals.
- It does not sync between computers. To-dos stay on this one.

## Permissions, honestly

YayNay runs code on your computer (a `trusted-worker` plugin, with your user account's access) and calls the `orca` command line tool. It asks for five permissions:

| Permission | Used for |
| --- | --- |
| `workspace:read` | List your projects and workspaces |
| `workspace:write` | Jump to a workspace or tab, open its own page, keep its data folder as a hidden project |
| `history:read` | Session titles and times for the work log |
| `agent:launch` | Start an agent when you hand it a to-do |
| `workspace:create` | Make a new workspace for that agent in a Git project. It never changes or deletes existing ones |

Orca's approval screen describes everything each permission *could* allow, which is more than YayNay uses. When YayNay creates a workspace, that project's setup script runs as your Orca settings say.

**Network and privacy.** No telemetry, and the plugin makes no network requests of its own.

**Paired computers, in the background.** If your Orca is paired with other computers and they have bots, YayNay reads them **through Orca** without you clicking anything: the bot list, and each remote bot's items. Normally that is about once a minute while the plugin is running (for the status bar) and about every 15 seconds while its page is visible, and more often after you do something and during countdowns. It reads finished items when the board shows Done. What it reads is cached in `~/.yaynay/`: `remote.json` keeps the **complete item records** as Orca returns them, `snapshot.json` what the page showed. There is no switch to turn this off.

What leaves your computer or acts for you:

- **Answers**, **Hand to…** and **Tell it to start** send messages to your own bots, or start your own agents, only when you click.
- **AI summary** runs only when you click it. It passes times, bot or project names, session titles and last lines to your own `claude` command (no tools, no MCP, no saved session), which sends them to your own Claude account. It sends up to 300 entries of the chosen range and bot or project, **including scheduled runs and sessions folded on the page; the search box does not narrow it**. **See what will be sent** shows the exact text first; if it has changed by the time you press the button, nothing is sent and you get the new text to check. Obvious keys and passwords are masked, but masking is best effort.
- **Copy** buttons write to your clipboard.

## Requirements

- Orca 1.4.328 or newer, with the `orca` command available
- For the AI summary only: [Claude Code](https://claude.com/claude-code), installed and signed in
- **Only tested on macOS.** Linux and Windows paths are handled and unit tested, but have never been run on a real machine.

## Your data, and removing it

The plugin's own files are in `~/.yaynay/`: to-dos, what was already sent, board and display choices, cached snapshots, the work log and summaries. On macOS and Linux the files it writes are readable only by your account, and the folder is closed to other accounts. If you turned `~/.yaynay` into a link to somewhere else, YayNay does not change that folder's permissions. The log view shows 7 days, but **the daily log files are not deleted automatically** and pile up in `~/.yaynay/log/`. YayNay also adds the folder to Orca as a hidden project so it can open its page.

To remove the plugin and its own data:

1. Before uninstalling, clear anything you left half typed (answers, hand-off text, search) and close the YayNay tab. Orca, not the plugin, keeps that tab state.
2. Uninstall in **Settings → Plugins** (or find its key with `orca plugin list`, then `orca plugin uninstall <key>`).
3. Remove the hidden `.yaynay` project from Orca.
4. Delete `~/.yaynay/`.

This does **not** undo what you did with it. These belong to Orca or your project, and you remove them there if you want to:

- messages already sent to bots, and the chats and items they created
- workspaces made by **Hand to…**, including their Git worktrees and branches, and the agent sessions in them
- tab drafts Orca saved, if any remain after closing the tab

## Development

`orca plugin test .`, `orca plugin check .`, `orca plugin validate .`. No build step and no dependencies.

## Credits and license

MIT, see [LICENSE](LICENSE). Finding the Orca CLI and sending answers were modeled on [orca-bot-inbox](https://github.com/ablause/orca-bot-inbox) (MIT), see [NOTICE.md](NOTICE.md).
