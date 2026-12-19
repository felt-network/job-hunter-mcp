# How to run a job hunt with an agent

This is the routine job-hunter-mcp was built around. Your agent gets the short version when it connects. This is the long one, for you, or to paste into your agent's own instructions.

## The first hour

1. Connect your agent, then say "set up my job hunt".
2. Give it your resume, which it saves so every later chat has it, and the link to your portfolio or LinkedIn.
3. Answer what every form asks once: phone, city, work authorization, notice period, pay. It saves your words and uses them from then on.
4. Name the titles you want, best first, and the companies you'd never work for.
5. Decide what it may do without asking. Start with "ask me each time" for everything, and loosen it when you trust it.
6. Connect your calendar.

## Every day

Have your agent do this each weekday morning. If it can run on a schedule, use that.

1. **Read `today`.** It puts people first. Anyone waiting for an answer gets one before any new application goes out.
2. **Read the inbox.** Log each reply, rejection and receipt against its job. Don't worry about a missing receipt when the page said it got your application: plenty of employers never send one.
3. **Scan for new postings.** Apply the day they go up where you can.
4. **Check, then apply.** `check_before_applying` every time. Read the form's small print too.
5. **Put questions on the dashboard, not in the way.** One missing answer should hold up one job, never the day.

## When someone wants to talk

1. Find free times, hold two or three, then send them. Held times can't be given to anyone else. If you approve replies, the draft is on your dashboard first, and what you leave in the box is what goes out.
2. When they pick, book it. Put their link first, then notes you could read in two minutes: who they are, what they'll ask, your stories, what to ask them. Start from what earlier interviewers asked you.
3. Afterwards, write down what they asked while you remember it, above all the ones you found hard, and send the thank-you note the same day.

## Every week

1. Open "What's working". If one title or source clearly does better, look for more of those first.
2. Let go of the ones that have gone quiet. The page tells you how long your own replies take.
3. Reread the questions you haven't answered. Each one may be holding up several jobs.

## Things worth being strict about

- **Never let an agent invent a fact about you.** Not a year, not a tool, not a number. It's your name on the form.
- **If a form says no AI, write it yourself.** The check flags those lines.
- **Tests and take-homes are yours.** Have your agent put them on the calendar and stay out of them.
- **Nothing is "sent" without proof.** Pages fail quietly. Keep the words it showed you.

## On your phone

Your page only opens on the computer it runs on. To reach it from your phone:

1. Set `JOB_HUNTER_TOKEN` to a long random string.
2. Run the same `npx` line from the README with `serve --host 0.0.0.0` on the end, and leave it running.
3. On your phone, on a network you trust, open `http://YOUR-COMPUTER:4747/?token=YOUR-STRING`, with your computer's address and your string in place of the capitals.

That link isn't encrypted. [Tailscale](https://tailscale.com) gives you one that is.
