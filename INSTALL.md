# Set up Palate

Palate is a plugin for Claude. You add it once, sign in once, and then ask for a website in plain words. No terminal and no token.

## In the Claude desktop app

You need the [Claude desktop app](https://claude.com/download) and a paid Claude plan, because Palate builds in the app's **Code** tab. You don't need a Palate account first: signing in at step 3 makes one.

1. **Add Palate's marketplace.** In the sidebar, click **Plugins**. (If yours says **Customize**, click that, then **Plugins**.) Click **Add**, then **Add marketplace**, and enter `jake-jiffi/palate-marketplace`.
2. **Add the plugin.** Choose **palate-website-builder** and click **Add**.
3. **Connect it.** On the plugin's page, under **Connectors**, click **Connect** beside **palate**. Sign in to Palate in the browser and click **Allow**.
4. **Open a folder.** Click **Code**. Under the message box, choose **Local**, then the folder control, then **Open folder…**, and pick a new, empty folder. (If the box is in the middle of the window, the menus are **Open a folder** and **Runs on**.) Then look at the mode beside it and choose **Auto**.
5. **Ask.** Type what you want, for example: *Use Palate to build a website for my bakery, Crumb Lane, in Thirroul.*

Your first page takes a few minutes. Claude may ask a question first, such as whether you have photos.

**What you'll be asked to allow depends on the mode.** On **Auto**, Claude checks its own steps and rarely stops, so you can leave it working. On **Manual**, it stops each time it wants to read its instructions, look something up in Palate's library, run a command or write a file, and waits until you click **Allow**. Building a page takes many of those, so stay nearby. In either mode, Palate asks before spending credits.

**If Claude says Node is missing**, download the LTS installer from [nodejs.org](https://nodejs.org), run it, and quit and reopen Claude. Node is the free program Palate's tools run on. The Claude app doesn't include it.

**On a Team or Enterprise plan**, an Owner may have to add the plugin and the connection before you can use them.

**On Windows**, some of Palate's checks need Git Bash, which comes with [Git for Windows](https://git-scm.com/downloads/win). Without it Palate still builds, and says which checks it could not run. Plugins don't load in the app's WSL sessions.

## In a terminal

```bash
claude plugin install palate-website-builder --marketplace jake-jiffi/palate-marketplace
```

Start `claude`, type `/mcp`, choose **palate**, then **Authenticate**, and click **Allow** in the browser.

The one-line install needs Claude Code 2.1.292 or later. On an older version, run `claude plugin marketplace add jake-jiffi/palate-marketplace`, then `claude plugin install palate-website-builder@palate`.

A plugin you add in the terminal is also there in the desktop app's Code tab on the same computer, and in VS Code. One you add in the app follows your Claude account to your other computers.

## Already connected?

Nothing to do. If you added Palate before with a token, or signed in from `/mcp`, that connection stays and Claude uses it instead of the plugin's own. You won't be asked to sign in again.

To switch to the plugin's connection, run `claude mcp remove palate --scope user`, then connect as above.

## If it isn't working

| What you see | What to do |
|---|---|
| Claude says Palate isn't connected, or needs signing in | In the app: **Plugins**, open Palate, **Connectors**, **Connect**. In a terminal: `/mcp`, **palate**, **Authenticate** |
| The browser says the request expired | Click **Connect** again. You're signed in now, so it only asks you to **Allow** |
| "Failed to connect", and you added a token yourself | The token was mistyped or switched off. Run `claude mcp remove palate --scope user`, then sign in instead |
| Nothing has happened for a while | Look for a question waiting for you in the session. On **Manual**, every step waits for **Allow** |
| VS Code or a script says Palate isn't connected, but the app says it is | A Palate connector on your Claude account was added and never signed in. Under **Connectors** in the app, sign in to it or remove it |
| Palate isn't in the list of plugins in the Code tab | Start a new session. Plugins load when a session starts |
| You've used this month's free reads | Palate shows you a link to continue. Searching stays free |

In a session, `/palate-website-builder:setup` checks the computer and says what's missing in one line each.

## Updating and removing

The app keeps plugins you add there up to date. To check now, open the plugin's marketplace under **Plugins** and choose **Check for updates**. In a terminal:

```bash
claude plugin marketplace update palate
claude plugin update palate-website-builder@palate
```

Start a new session after either. To remove Palate, open it under **Plugins** and choose **Remove**, or run `claude plugin uninstall palate-website-builder@palate`.

Use one Palate plugin at a time. `palate-beta` and `palate-classic` do the same job, and two together count each library read twice. To go back to the 1.16 builder, remove this one and add `palate-classic` from the same marketplace.

## Other tools

These connect to the same library. They don't run the plugin's automatic checks, so use the project commands instead. Each tool's steps, with your own token filled in where one is needed, are on your [Palate dashboard](https://app.palatemcp.com/dashboard).

**Codex and the ChatGPT desktop app.** They share one setup, and connect with a token. Signing in doesn't work there yet. Create a token on your dashboard and add this to `~/.codex/config.toml`, then restart:

```toml
[mcp_servers.palate]
url = "https://mcp.palatemcp.com/api/mcp"
http_headers = { Authorization = "Bearer YOUR_PALATE_API_TOKEN" }
```

If you'd rather keep the token out of that file and only use Codex in a terminal, replace the last line with `bearer_token_env_var = "PALATE_MCP_TOKEN"` and set that variable in your shell profile.

**Cursor, Windsurf and others that read an `mcpServers` file.** Create a token on your dashboard and add:

```json
{
  "mcpServers": {
    "palate": {
      "url": "https://mcp.palatemcp.com/api/mcp",
      "headers": { "Authorization": "Bearer YOUR_PALATE_API_TOKEN" }
    }
  }
}
```

**Claude chat, without the plugin.** You get the library but not the builder. Under **Connectors**, click **Add**, then **Add custom connector**, and enter `https://mcp.palatemcp.com/api/mcp`. A free Claude plan allows one custom connector. Don't edit `claude_desktop_config.json`: that file is for programs on your own computer.

The rules those tools should follow are in [`skill-lite/`](skill-lite).

## For agencies and developers

**What the plugin adds.** The builder skill, three agents, its commands, the connection to `https://mcp.palatemcp.com/api/mcp` (an address, no token), and hooks. The hooks record which references a build really read, show the upgrade link when the free reads run out, keep Higgsfield spending inside the budget you agreed, and, when nobody is there to answer, stop a build ending while its reviewer is still working, or handing over a site that hasn't passed its last check without saying so. In sites made by the older 1.x builder they also hold back page writes until the research is done. `PALATE_GATE_OFF=1` turns those older checks off.

**What a build needs.** Node 22.23.4 or later and git. Nothing else, and no other accounts. Going live needs a host, normally `gh` and `vercel`, both signed in. `jq` is used by the older 1.x checks.

**Tool names.** The same tool has a different name depending on how it was connected: `mcp__plugin_palate-website-builder_palate__*` from the plugin, `mcp__palate__*` when added by hand, `mcp__claude_ai_<Name>__*` or `mcp__<id>__*` from a claude.ai connector. Permission rules need the name you actually have. The plugin recognises all of them.

**Tokens** are for CI and for tools that can't sign in. Create one at [app.palatemcp.com](https://app.palatemcp.com/dashboard/tokens). For Claude Code without a browser:

```bash
claude mcp add --scope user --transport http palate https://mcp.palatemcp.com/api/mcp --header "Authorization: Bearer YOUR_PALATE_API_TOKEN"
```

**The depth gate in CI** (1.x sites). `scripts/gate-mcp-depth.sh` exits 0 for passed, 2 for too thin and 3 for "no library reads recorded", which is a label and not a failure:

```bash
bash scripts/gate-mcp-depth.sh build-manifest.json; ec=$?
[ "$ec" -eq 2 ] && exit 1 || exit 0
```

**Private brand packages** (1.x sites and BUILD BRAND only). Reading one needs a GitHub token with `read:packages` in `~/.npmrc`, or pass `--vendor-brand` and skip it. Publishing one needs `write:packages`. `scripts/preflight.sh` and `scripts/brand-preflight.sh` check what a job needs.

**The old installer** (`scripts/install.sh`) still works but isn't needed. Don't run it beside the plugin. `./scripts/install.sh --uninstall` removes it.
