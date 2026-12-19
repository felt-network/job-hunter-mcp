# job-hunter-mcp

**Your AI agent runs your job hunt. You watch, decide, and show up to the interviews.**

It's an MCP server, so it works with the agent you already have: Claude Code, Codex, Cursor, Claude Desktop, or your own. Your agent brings the brain. This brings the memory, the rules it can't skip, your calendar, and a dashboard for you.

![The Today page: a reply to a recruiter ready to send, questions waiting for an answer, and the next interview with a join button](docs/today.png)

Look around in a made-up hunt first. Nothing to set up, nothing kept:

```bash
npx -y https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz demo
```

That needs [Node](https://nodejs.org) 22.13 or newer. A recent [Bun](https://bun.sh) works too (tried on 1.4; 1.3 is too old).

## Set it up

**Claude, the app on your computer.** [Download job-hunter.mcpb](https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter.mcpb), open it, and press Install. Nothing else to install: Claude brings its own Node.

**Claude Code**

```bash
claude mcp add --scope user job-hunter -- npx -y https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz
```

**Codex**

```bash
codex mcp add job-hunter -- npx -y https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz
```

**Cursor and most others**

```json
{
  "mcpServers": {
    "job-hunter": {
      "command": "npx",
      "args": ["-y", "https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz"]
    }
  }
}
```

Then say **"set up my job hunt"**. Your agent asks what you want, when you can talk, and what it may do without asking you. The dashboard is at http://127.0.0.1:4747 while your agent is running. To keep it up all the time, run the same `npx` line with `serve` on the end.

Already tracking your hunt? Bring in a spreadsheet, or `applications.md` from [career-ops](https://github.com/career-ops-hq/career-ops), from the Setup page.

## What it's for

Plenty of tools help you write an application. The hard part of a hunt is everything after that, and it's where agents go wrong when they work from memory.

| What goes wrong | What happens here |
|---|---|
| It applies to the same job twice, through two different links | Every posting has one identity. The second try is stopped, and so is going over your limit per company |
| It says "sent", and the form never went | An application only counts with the words the page showed. If no receipt is logged after a day, it's flagged |
| You're asked the same hard question twice | After each interview it asks what they asked you. The notes for your next one open with those, beside your own stories, and leave a gap where it has none |
| A recruiter's email sits for three days | People waiting for an answer come first, every session. The reply is drafted on your dashboard: change it if you like, and press Send |
| Two people are offered the same Tuesday at 2 | Offered times are held until someone picks. Nothing else can land on them |
| You're booked at 8 AM, on top of the dentist, or during the school run | Each day has its own interview hours. They're checked on every booking, and so is your calendar |
| You're asked for your notice period nine times | You answer once. It's saved in your words and used from then on |
| It makes something up about you | Answers carry where they came from. A missing one becomes a question for you, with the jobs it's holding up |
| It does something you didn't agree to | Applying, replying and booking each start as "ask me". Every job it finds shows what they ask for beside what you have, gaps first, with Apply and Skip under it. Only your words let it act alone |

The duplicate check, the limits, the hours and the holds are code. Your agent can't talk its way past them. What it does in your browser and inbox is between you and your agent, so start with "ask me" and see how it does.

## What's working

After a few weeks it can tell you which titles, sources and pay bands get a person to write back, and puts the best title first if you say so. It only compares applications old enough to have had an answer, it shows the range the true number probably sits in, and when there isn't enough to judge, it says so.

It also works out when to stop waiting: the day by which nine in ten of *your* replies have come.

![What's working: where every application went, and how long replies take](docs/working.png)

## Your calendar

| | How |
|---|---|
| **Apple** | Your Apple account email and an app-specific password |
| **Google** | Sign in with Google. For now you register your own free Google client first, which takes a few minutes. Setup walks you through it |
| **Fastmail, Nextcloud and other CalDAV** | Server address, user name, password |
| **Any calendar, to read** | Paste its private `.ics` link |
| **Through your agent** | If your agent already has a calendar tool, it can keep the two in step |

Interviews go on with the link, your notes and a pop-up. Move or delete one on your phone and the hunt follows within five minutes. It never changes anything on your calendar that it didn't put there.

![The calendar: interviews, held times and your own events in one week](docs/calendar.png)

## Finding jobs

`scan_boards` reads companies' own job pages on Ashby, Greenhouse, Lever and Workable, keeps what fits your rules, and shows each posting once. Name the companies you care about, or start with the list of tech companies that comes with it.

Hospitals, insurers, schools, governments and most big employers use job sites that only open for people. Add their careers pages too. They come up every three days for your agent to open in its own browser, or for you to look at yourself.

For LinkedIn, Indeed and the rest, your agent uses its own browser or search, and saves what it finds here.

For Ashby and Greenhouse postings it also reads the application form before your agent opens it: which questions you've already answered, which ones need you, and any line that says not to use AI.

## The fourteen tools

| Tool | |
|---|---|
| `today` | What to do next, most urgent first |
| `scan_boards` | New postings that fit |
| `check_before_applying` | Go, ask or stop |
| `find_jobs` `save_jobs` `log_event` `take_back` | The history of every job |
| `ask_person` `answers` | Questions for you, and what you've said |
| `times` `book` `calendar` | Arranging to talk |
| `insights` | What's working |
| `rules` | What you want, and what it may do |

There are two ready-made prompts too, `set_up` and `daily`. [PLAYBOOK.md](PLAYBOOK.md) has the whole routine.

## Your data

It's one folder on your computer, `~/.job-hunter`. There's no account and no tracking, and nothing is sent to us.

- It talks to the job boards you follow and the calendar you connect. Your agent sees what it reads through the tools, and so does whoever runs your agent's model.
- Calendar passwords are in `~/.job-hunter/credentials.json`, readable only by you (on Windows, that depends on your user folder being private, which is the default). They aren't encrypted. They're never shown to your agent or put in an export.
- The dashboard only answers on your own computer. To open it from your phone, set `JOB_HUNTER_TOKEN` to a long random string and run `serve --host 0.0.0.0` on a network you trust. That link isn't encrypted, so something like Tailscale is better.
- `job-hunter-mcp export` gives you all of it, as JSON or a spreadsheet.

## How new this is

This came out in December 2026. The calendar sync has been run against a real CalDAV server and Google's side against a stand-in, but nobody has yet connected a live iCloud or Google account. If yours doesn't work, [open an issue](https://github.com/felt-network/job-hunter-mcp/issues) with what Setup said.

## What it doesn't do

- **Fill in forms or send email.** Your agent does that with its own browser and mail tools. If it has neither, choose "I send them myself" in Setup: it finds, checks and drafts, and each job waits on Today with its form and an "I sent it" button.
- **Scrape LinkedIn.**
- **Write your resume.** [career-ops](https://github.com/career-ops-hq/career-ops) is good at that, and the two work side by side.

## Working on it

```bash
git clone https://github.com/felt-network/job-hunter-mcp && cd job-hunter-mcp
npm install
npm run check                  # types, build, tests
node dist/cli.js demo
```

## License

**Free for people, and free for open source.** Run your own job hunt with it, from any agent you like, open or closed. Change it and share it.

**If you build software on it, publish that software's source too.** That's the [Parity Public License 7.0.0](LICENSE.md). It covers software you develop or run with this, hosted services included, not only copies of our code.

**For closed software, buy a license.** Write to crane@felt.network with what you're building.

Sending a change? Read [CONTRIBUTING.md](CONTRIBUTING.md) first; it's short.
