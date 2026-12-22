# job-hunter-mcp

**Your AI agent looks for the jobs, keeps the records and gets you ready to talk. You decide what goes out.**

**[Try it now, on your phone or computer](https://felt-network.github.io/job-hunter-mcp/try/).** It opens a pretend job search for someone called Maya. There's nothing to install, and nothing you press is sent or kept.

It works with the agent you already have: Claude, Claude Code, Codex, Cursor or your own. It gives your agent a memory of the whole hunt, checks it can't argue with and your calendar, and gives you one page that says what needs you today. It runs on your own computer, so set it up there, not on a phone. Free for your own job hunt.

<p align="center"><img src="docs/together.gif" width="480" alt="Maya asks her agent whether a job is worth applying to. It finds one thing missing and saves the job as a stretch. She fills the gap in on her page. In a new chat the agent has noticed, and calls it a strong fit. She presses Apply."><br><sub>A real run in a made-up hunt. The agent's own words, shortened.</sub></p>

## Does it send applications for me?

- **With the Claude app on its own, no.** It finds jobs, checks each one against your resume and gets your answers ready. You open the form and press Submit.
- **If your agent can use a web browser, yes.** For the Claude app that means adding [Claude in Chrome](https://claude.com/chrome), which needs a paid Claude plan. Claude Code, Codex and Cursor need a browser tool too. Then it fills in the form, and sends it when you say so.

Either way, your agent is told to ask you before every application, reply and booking, until you change that.

## Set it up

**Would you rather not install anything?** We're getting ready to run it for people, so you'd sign in on your phone and find your own hunt there. It isn't open yet. Write to crane@felt.network, say what work you're looking for, and we'll tell you when it is and what it costs.

**The Claude app on your computer.** [Download job-hunter.mcpb](https://github.com/felt-network/job-hunter-mcp/releases/latest/download/job-hunter.mcpb), open it, and press Install. There's nothing else to install. We've tested the file, but not inside the Claude app itself yet. If it won't install, write to crane@felt.network.

<details>
<summary><b>Claude Code, Codex, Cursor and others</b></summary>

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

These need [Node](https://nodejs.org) 22.13 or newer, or a recent [Bun](https://bun.sh) (1.4 works, 1.3 is too old).

</details>

Then say **"set up my job hunt"**, with what work you do, where you live and the least you'd take. Your agent comes back with jobs, and asks for the rest as it comes up: your resume before the first application, when you can talk before anyone is offered a time, and what it may do without asking. Your page is at `http://127.0.0.1:4747`, on that computer, while your agent is running.

Already keeping a spreadsheet? Paste it into the chat, or drop it on the Setup page. It shows you what it read before it saves anything.

![Today: an exercise due, a reply to a recruiter ready to send, questions waiting for an answer, and the next interview](docs/today.png)

## See where you match before you spend an evening on it

Your agent reads the posting and puts what they ask for beside what you have, gaps first. Whatever it says in the chat, it can't record a job as a strong fit while something they require has nothing next to it. That's what happens in the recording at the top. If you do have the thing, say so once, and it counts for every job after.

<img src="docs/match.png" width="520" alt="A job called a stretch. Nothing covers: has hired and led designers. You have: 8 years of design, and a design system you built. Apply and Skip underneath.">

## Walk in ready

Your notes for a call come from the posting, your resume, your own stories and what earlier interviewers asked you. Where there's no story of yours, they say so instead of making one up. Say **"practice my interview with me"** and your agent plays the interviewer, one question at a time.

<img src="docs/notes.png" width="520" alt="Notes for a portfolio review: who they are, what they will likely ask, your stories, what to ask them, and what you have been asked before">

## Decide on an offer

An offer goes to the top of the page with the pay, the first day, when they need your answer and who you still talk to before then. Say yes, and your agent stops applying and helps you tell everyone who is still expecting you.

## Find out what's working

Which jobs get a person to write back, whether the noes come after the first talk or later on, and the day by which nine in ten of *your* replies have come. When a difference could be luck, it says so.

![Results: the title that gets replies, how each interview ended, and when to stop waiting](docs/working.png)

## What keeps your agent in line

Agents forget, repeat themselves and sound sure. These checks are the program's own, so your agent can't talk its way past them:

- **The same job twice, or one more than your limit for a company:** it answers "stop".
- **One more than the company itself takes:** some employers take two applications in 60 days, or two open at a time, and often say so only when the form refuses. Your agent logs the refusal, and the next one waits until it can go.
- **A job that won't sponsor a visa, if you need one:** it's left out before you see it. The ones that say they do come first, and where the posting doesn't say, it tells you to ask.
- **A meeting outside your hours or on top of something else:** it isn't booked unless you've said yes. A time you've offered one person is held until they pick.
- **Moving an interview you didn't ask to move:** your agent is refused unless it brings your own words asking for it. A missed call is never rescheduled on its own.
- **An application with no sign it arrived:** it's marked as doubtful, for you to look at.
- **A pay answer that gives away the least you'd take:** it isn't saved.

The rest your agent is asked to do, and you can check it. Every answer it gave in your name is on the job's page, and each saved fact says whether it came from you. What it types in your browser and inbox is out of this program's hands, so leave it on "ask me" at first.

## Finding jobs

It searches every employer on Workable for your titles and towns from the start, with nothing to set up. Then it reads the job pages of the employers you follow, and shows each posting that fits once. That covers companies on Ashby, Greenhouse, Lever and Workable, and many big hotel, restaurant, shop and pharmacy chains. Name the employers you care about, or start with a list that comes with it. If one isn't found, add its website: the app follows its careers link to the job list, the way you would.

Some jobs are only posted on small sites for one skill or one kind of work: the Rails Job Board, A11yJobs for accessibility, SchoolSpring for teachers, Poached for kitchens. Job Hunter picks the ones that match your resume and titles, and shows first the ones you have never opened. Your agent opens them for you once a week, at the pace you would, and leaves any human check to you. Some of these sites' terms don't allow automated tools, so open those yourself if that matters to you.

Don't know who's hiring near you? Your page has a Companies search for each job title, in your town. Add one job you like, and it follows everything that employer posts.

Plenty of sites can't be read, big ones on Workday among them. Those come up every three days for you to look at yourself, and LinkedIn and Indeed open with your search filled in. It never scrapes LinkedIn, and it obeys each employer's rules for programs.

## Your calendar

| | What you give it |
|---|---|
| **Apple** | Your Apple account email and an app-specific password |
| **Google** | Your calendar's secret address, so it knows when you're busy. Each interview has a button that adds it to Google Calendar. To have them added for you, Setup walks you through about ten minutes of Google's developer pages |
| **Fastmail, Nextcloud and other CalDAV** | Server address, user name, password |
| **Any other** | Its private `.ics` link, to read only |

Interviews go on with the link, your notes and a pop-up. If you have to go there, say how long the trip is: it tells you when to leave, reminds you by then and keeps the trip free. Move one on your phone and the hunt follows within five minutes. It never changes anything on your calendar that it didn't put there.

Missed a call, or need to move one? Press **Reschedule** on it. It finds three open times on three different days inside your hours, never the day of the call itself, holds them for that person, and writes the message: a short apology and the times for a missed call, or a polite ask to move one that's still coming. You see the words and who they go to before your agent sends them, and **Don't send it yet** turns them back into a draft you can change. Set when you can interview under **Your hours** on the calendar page: each weekday on or off, from and until, the minutes kept free around a call, and whether calls start on the hour or the half hour. Your agent reads the same hours, so you never set them twice.

![The calendar: interviews, held times and your own events in one week](docs/calendar.png)

## Your data

Everything is in one folder on your computer, `~/.job-hunter`. There's no account and no tracking, and nothing is sent to us.

- The company behind your agent sees what your agent reads, your resume included, the same as anything you paste into a chat.
- Calendar passwords are in a file only your user account can read. The file isn't encrypted. Nothing here shows them to your agent, but an agent that can open files on your computer, like Claude Code, could read it. The secret address and the `.ics` link need no password.
- Your page only opens on your own computer until you press **Show me the code** on the Setup page. Then a phone that has scanned the code can open it on the same wifi. Turning it off signs every phone out.
- **A copy is made every day and before every update.** The last week is kept, and Setup takes you back to any of them. If the file your hunt is in is ever damaged, the newest copy takes its place and the page tells you. The copies are on the same computer, so keep one somewhere else too: **Save a backup** gives you one file with everything in it except calendar passwords. Bring it in on another computer and you carry on there. Your jobs come as a spreadsheet too.

## This is new

It first came out on December 18, 2026, and it changes often. Reading jobs has been tried on thousands of real postings. These haven't been tried for real yet, so you may be the first:

- Installing it inside the Claude app.
- The Claude app together with Claude in Chrome.
- A live iCloud or Google account. The calendar sync has been tested against a CalDAV server of our own and a fake Google.

If something doesn't work, write to crane@felt.network or [open an issue](https://github.com/felt-network/job-hunter-mcp/issues), and say what you saw.

Is your GitHub on your resume? Your agent reads it once and finds work you can point to with a link. It asks before it says you wrote something, and it never claims a pull request that didn't go in.

No resume? Say **"write my resume with me"**, and your agent asks about your work and writes a first one. It downloads as a Word file, ready to attach. It doesn't write a new one for every job. If it improves the one you have, you see each line that changed beside the old one, and yours stays until you say yes. [career-ops](https://github.com/career-ops-hq/career-ops) does, the two work side by side, and its `applications.md` can be brought in here.

<details>
<summary><b>The fourteen tools your agent gets</b></summary>

| Tool | |
|---|---|
| `today` | What to do next, most urgent first |
| `scan_boards` | New postings that fit, by title or by what the posting says, at every employer or only new ones |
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

**For closed software, buy a license.** Write to crane@felt.network with what you're building. Want it for clients, students or staff? Write too, and say how many people and which agent they use.

Sending a change? Read [CONTRIBUTING.md](CONTRIBUTING.md) first; it's short.
