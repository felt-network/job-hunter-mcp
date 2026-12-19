# job-hunter-mcp

**Your AI agent runs your job hunt. You decide, and you show up to the interviews.**

It works with the agent you already have: Claude, Claude Code, Codex, Cursor or your own. Your agent does the reading and the writing. This gives it a memory, rules it can't skip and your calendar, and gives you one page that says what needs you today. It's all kept in one folder on your computer.

<p align="center"><img src="docs/together.gif" width="480" alt="Maya asks her agent whether a job is worth applying to. It finds one thing missing and saves the job as a stretch. She fills the gap in on her page. In a new chat the agent has noticed, and calls it a strong fit. She presses Apply."><br><sub>A real run in a made-up hunt. The agent's own words, shortened.</sub></p>

Look around in a made-up hunt first. Nothing to set up, nothing kept:

```bash
npx -y https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter-mcp.tgz demo
```

That needs [Node](https://nodejs.org) 22.13 or newer. A recent [Bun](https://bun.sh) works too (tried on 1.4; 1.3 is too old). You land on this page:

![Today: an exercise due, a reply to a recruiter ready to send, questions waiting for an answer, and the next interview](docs/today.png)

## See where you match before you spend an evening on it

Your agent reads the posting and puts what they ask for beside what you have, gaps first. It can't call a job a strong fit while something they require has nothing next to it. If you do have it and nobody asked, say so once, and it's there for every form after. If it says you have something you don't, strike it out, and your agent is stopped if it makes the same claim on another job.

<img src="docs/match.png" width="520" alt="A job called a stretch. Nothing covers: has hired and led designers. You have: 8 years of design, and a design system you built. Apply and Skip underneath.">

## Walk in ready

After each interview it asks whether it happened and what they asked you. The notes for your next one start from that, along with the earlier rounds, the posting and your own stories. Where it has no story of yours, it says so instead of making one up. Say **"practice my interview with me"** and it plays the interviewer, one question at a time.

<img src="docs/notes.png" width="520" alt="Notes for a portfolio review: who they are, what they will likely ask, your stories, what to ask them, and what you have been asked before">

## Find out what's working

Which titles, sources and pay bands get a person to write back, whether the noes come after the first talk or later on, and the day by which nine in ten of *your* replies have come, so you know when to let one go. When it could be luck, it says so.

![Results: the title that gets replies, how each interview ended, and when to stop waiting](docs/working.png)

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

Then say **"set up my job hunt"** and give it your resume. It's kept, so every later chat has it too. Your agent asks what you want, when you can talk, and what it may do without asking you. The dashboard is at http://127.0.0.1:4747 while your agent is running. To keep it up all the time, run the same `npx` line with `serve` on the end.

Already tracking your hunt? Paste your spreadsheet into the chat, or drop it on the Setup page. It shows you what it read before it saves anything. `applications.md` from [career-ops](https://github.com/career-ops-hq/career-ops) works too.

## Where agents go wrong

They forget, repeat themselves and sound sure. So:

- **Nothing goes out twice.** The same job through two links is one job. You set a limit per company, and if an employer has its own, like two in 60 days, that counts too.
- **You can see what was said for you.** When a recruiter phones, the job's page has the pay, the start date and every answer your agent put on the form. Your interview notes are made from it too.
- **"Sent" needs proof.** An application only counts with the words the page showed. If those don't say it arrived, and no email does either, it's flagged.
- **People come first.** Anyone waiting for an answer is at the top, every session, with a reply drafted for you to change and send.
- **One time, one person.** A time you've offered is held until they pick. Nothing lands outside your hours or on top of the dentist.
- **Your answers are yours.** Each one is kept with where it came from. A missing one becomes a question for you, not a guess. If a form wants you to swear the words are your own, or to agree to be recorded, you're asked.
- **You decide.** Applying, replying and booking each start as "ask me". Only your words change that.

The duplicate check, the limits, your hours and the held times are code, so your agent can't talk its way past them. The rest it's told to do and shown when it slips. What it does in your browser and inbox is between the two of you, so start with "ask me" and see how it goes.

## Your calendar

| | How |
|---|---|
| **Apple** | Your Apple account email and an app-specific password |
| **Google** | Paste your calendar's secret address, and it knows when you're busy. Each interview has a button that opens Google Calendar with it filled in. For that to happen by itself, you register your own free Google client first, about ten minutes of Google's developer pages |
| **Fastmail, Nextcloud and other CalDAV** | Server address, user name, password |
| **Any calendar, to read** | Paste its private `.ics` link |
| **Through your agent** | If your agent already has a calendar tool, it can keep the two in step |

Once it's connected, interviews go on with the link, your notes and a pop-up. Move or delete one on your phone and the hunt follows within five minutes. It never changes anything on your calendar that it didn't put there.

![The calendar: interviews, held times and your own events in one week](docs/calendar.png)

## Finding jobs

It reads employers' own job pages, keeps what fits your rules, and shows each posting once. That covers companies on Ashby, Greenhouse, Lever and Workable, and any employer whose site lists its jobs for search engines, which many big hotel, restaurant, shop and pharmacy chains do. Name the employers you care about, or start with a list that comes with it: tech companies, or clinics, shops, schools, hotels and more. For Ashby and Greenhouse it reads the application form too, before your agent opens it.

Don't know who's hiring near you? The dashboard has a Companies search for each job title you want, in your town. Add one job you like, and it follows everything that employer posts. We tried it for an electrician, an HVAC tech, a forklift driver and a nurse, in one city each. It found local employers for all four, but no big hospitals.

For an employer's own site, it says who it is, obeys the site's robots.txt, and opens only the postings that could fit, a few at a time. Plenty of sites still can't be read, big ones on Workday among them. Add their careers pages, and they come up every three days for you or your agent's own browser. LinkedIn and Indeed open with your search filled in, for you to look through.

## Your data

It's one folder on your computer, `~/.job-hunter`, your resume and answers included. There's no account and no tracking, and nothing is sent to us.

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

<details>
<summary><b>The fourteen tools your agent gets</b></summary>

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

There are three ready-made prompts too: `set_up`, `daily` and `practice`. [PLAYBOOK.md](PLAYBOOK.md) has the whole routine.

</details>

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
