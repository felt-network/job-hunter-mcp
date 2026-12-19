import { talks } from './insights.ts'
import type { Fit, Hunt } from './hunt.ts'
import { type ImportFile, importData } from './import.ts'
import { sameHours } from './rules.ts'
import { addDays, daysBetween, localDate, localTime, wallToUtc, weekday } from './time.ts'

function dice(seed: number): () => number {
  let s = seed
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const COMPANIES = ['Fernhill Health', 'Parcelwise', 'Northlight Energy', 'Quillby', 'Saltmarsh Bank', 'Tidewater Mutual', 'Copperline', 'Juniper & Vale', 'Brightloom', 'Harborstone', 'Kestrel Maps', 'Oakmere Learning', 'Pinwheel Travel', 'Redfern Foods', 'Sablewood', 'Thistledown', 'Umberfield', 'Windrow Farms', 'Yarrow Clinic', 'Zephyr Cycles',
  'Alderbrook', 'Birchgate', 'Cinderpath', 'Dovetail Homes', 'Emberly', 'Foxglove Insurance', 'Greywater Labs', 'Hollyhock', 'Inkwell Press', 'Jetty Payments', 'Kilnworks', 'Larkspur Legal', 'Millrace', 'Nettleton', 'Orchard Street', 'Plumline', 'Quarryside', 'Rookery', 'Stonefruit', 'Tallgrass', 'Underhill', 'Verdigris', 'Wrenfield', 'Amberjack', 'Bluestem', 'Coldbrook', 'Driftwood Studio', 'Evenfall', 'Fairlead', 'Gatehouse',
  'Hazelmere', 'Ironbark', 'Juniper Post', 'Kingfisher', 'Lanternworks', 'Marlowe', 'Newhaven', 'Oatfield', 'Pebblebrook', 'Quince', 'Ravenscar', 'Seabright', 'Timberline', 'Upland', 'Vellum', 'Westerly', 'Yewtree', 'Ashgrove', 'Bellweather', 'Cedar & Pine', 'Dunmore', 'Eastlake', 'Firth', 'Goldcrest', 'Heron Street', 'Islay', 'Jasper Row', 'Kelpie', 'Linden', 'Moorland', 'Northbank', 'Osprey', 'Partridge', 'Quayside', 'Rosewood', 'Starling', 'Thornbury', 'Union Mill', 'Violet Hour', 'Whitby', 'Arbor', 'Blackthorn', 'Corriedale', 'Dapple', 'Elderflower', 'Finch', 'Grayling', 'Hawthorn', 'Inverness', 'Joinery', 'Knapsack', 'Lodestar', 'Meadowlark', 'Nightjar', 'Overstory', 'Primrose', 'Quickstep', 'Rillwater', 'Sorrel', 'Tamarack', 'Umbra', 'Vireo', 'Willowbrook', 'Yardarm', 'Applegate', 'Barrow', 'Clementine', 'Dogwood', 'Everglade', 'Foxtail', 'Glasshouse', 'Highwater', 'Ivory Coast Tea', 'Juneberry', 'Kettleby', 'Longacre', 'Mistral', 'Nutmeg', 'Otterburn', 'Pemberley', 'Quail Run', 'Riverstone', 'Saltbox', 'Tidepool', 'Undertow', 'Vantage Row', 'Wildrye', 'Zinnia', 'Acorn Street', 'Beacon Hill Books', 'Cobbler', 'Dayspring', 'Elmhurst', 'Farrier', 'Greenhithe', 'Hopscotch']
const ROLES: [string, number, number][] = [['Senior Product Designer', 0.12, 5], ['Product Designer', 0.05, 5], ['Design Lead', 0.12, 2], ['Service Designer', 0.4, 5], ['UX Researcher', 0.03, 2], ['Design Systems Designer', 0.08, 2]]
const SOURCES: [string, number, number][] = [['Company site', 1.1, 6], ['LinkedIn', 0.55, 7], ['Referral', 4.2, 1], ['Design job board', 1.2, 3]]
const PLACES: [string, boolean][] = [['Remote, United States', true], ['Chicago, IL', false], ['Remote, North America', true], ['Chicago, IL (2 days in)', false]]

const TURNED_DOWN = ['Went with someone who had worked in their industry.', '"We loved the case study. We need someone who has led a team."', 'They paused the role until spring.', '"It was very close." No reason beyond that.', 'They wanted more motion design than I have shown.']
export function fillDemo(hunt: Hunt): void {
  const roll = dice(41), now = hunt.now(), zone = 'America/Chicago', day = 86_400_000
  let turned = 0
  hunt.setRules({
    name: 'Maya', time_zone: zone, hours: { ...sameHours([1, 2, 3, 4, 5], '10:00', '16:30'), wed: { from: '10:00', until: '12:30' } }, pay_floor: 110_000, titles: ['Senior Product Designer', 'Design Lead', 'Service Designer', 'Product Designer'], skip_words: ['intern', 'contract'], places: ['United States', 'Chicago', 'North America'], remote: 'prefer',
    per_company: 2, agent_applies: 'asks', agent_replies: 'asks', agent_books: 'itself', notes: ['No gambling companies.', 'I\'d rather not be the only designer.'],
  })
  const pick = <T>(list: [T, ...unknown[]][], w: number) => { const total = list.reduce((a, x) => a + (x[w] as number), 0); let r = roll() * total; for (const x of list) { r -= x[w] as number; if (r <= 0) return x } return list[0]! }
  const today = localDate(now, zone), jobs: ImportFile['jobs'] = []
  let n = 0
  for (let back = 82; back >= 1; back--) {
    const date = addDays(today, -back)
    if ([0, 6].includes(weekday(date))) continue
    const count = Math.floor(roll() * 4) + (back < 50 ? 1 : 0)
    for (let i = 0; i < count; i++, n++) {
      const company = COMPANIES[n % COMPANIES.length]!, [role, chance] = pick(ROLES, 2) as [string, number], [source, lift] = pick(SOURCES, 2) as [string, number], [place, remote] = PLACES[Math.floor(roll() * PLACES.length)]!
      const sent = wallToUtc(date, `${String(9 + Math.floor(roll() * 8)).padStart(2, '0')}:${String(Math.floor(roll() * 60)).padStart(2, '0')}`, zone), base = 100 + Math.floor(roll() * 9) * 10
      const events: NonNullable<ImportFile['jobs'][number]['events']> = [{ at: sent.toISOString(), kind: 'applied', text: 'The page said "Thank you for applying."', who: 'agent' }]
      if (roll() < 0.8) events.push({ at: new Date(sent.getTime() + 4 * 60_000).toISOString(), kind: 'receipt', text: `"We received your application to ${company}"`, who: 'agent' })
      const wait = (1 + -Math.log(1 - roll()) * 6.5) * day, heardAt = new Date(sent.getTime() + wait), open = heardAt.getTime() < now.getTime() - 2 * day
      let stage: ImportFile['jobs'][number]['stage'] = 'applied'
      if (roll() < Math.min(0.75, chance * lift) && open) {
        stage = 'talking'
        events.push({ at: heardAt.toISOString(), kind: 'reply', text: 'Asked for 30 minutes to talk about the role.', person: 'Recruiter', who: 'agent' }, { at: new Date(heardAt.getTime() + 3 * 3_600_000).toISOString(), kind: 'answered', text: 'Sent three times that work.', who: 'agent' })
        const next = new Date(heardAt.getTime() + 4 * day)
        if (roll() < 0.62 && next < now) {
          stage = 'interviewing'; events.push({ at: next.toISOString(), kind: 'interviewed', text: 'First call. They walked through the team and asked about a shipped project.', who: 'you' })
          const then = new Date(next.getTime() + [5, 2, 9, 1, 13][turned % 5]! * day)
          if (roll() < 0.6 && then < now) { stage = 'rejected'; events.push({ at: then.toISOString(), kind: 'rejected', text: TURNED_DOWN[turned++ % TURNED_DOWN.length]!, who: 'agent' }) }
        }
      }
      else if (roll() < 0.34 && open) { stage = 'rejected'; events.push({ at: heardAt.toISOString(), kind: 'rejected', text: '"We have decided to move forward with other candidates."', who: 'agent' }) }
      jobs.push({ company, role, source, place, remote, stage, events, posted: new Date(sent.getTime() - [2, 12, 5, 34, 19, 3, 88][n % 7]! * day).toISOString(), applied_at: sent.toISOString(), added_at: sent.toISOString(), proof: 'The page said "Thank you for applying."', fit: 62 + Math.floor(roll() * 34), ...(roll() < 0.7 ? { pay_min: base * 1000, pay_max: (base + 30) * 1000, pay_currency: 'USD', pay_per: 'year' as const } : {}) })
    }
  }
  importData(hunt, { jobs }, 'agent')

  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  const star = (company: string, role: string, o: Partial<ImportFile['jobs'][number]>) => { importData(hunt, { jobs: [{ company, role, stage: 'applied', source: 'Company site', place: 'Remote, United States', remote: true, pay_min: 140_000, pay_max: 170_000, pay_currency: 'USD', pay_per: 'year', ...o }] }, 'agent'); return hunt.jobs({ text: company }).rows[0]!.id }
  const ferry = star('Ferrywell', 'Design Lead, Patient Apps', { applied_at: ago(24 * 9), proof: 'The page said "Application sent."', stage: 'interviewing', fit: 94, fit_why: 'You led the same kind of booking redesign at your last job. They want someone in Chicago one week a quarter.', events: [{ at: ago(24 * 5), kind: 'reply', text: 'Priya loved the clinic booking project and wants a portfolio review with the team.', person: 'Priya Raman, Head of Design', who: 'agent' }] })
  const lumen = star('Lumenfield', 'Senior Product Designer', { applied_at: ago(24 * 6), proof: 'The page said "Thanks, Maya. We have your application."', stage: 'talking', fit: 88, source: 'Referral', events: [{ at: ago(5), kind: 'reply', text: '"Are you free for a 45 minute video call next week? Afternoons are best for us."', person: 'Tom Okafor, Recruiter', needs_reply: true, who: 'agent' }] })
  const tern = star('Ternwick', 'Service Designer', { applied_at: ago(24 * 12), proof: 'The page said "Submitted."', stage: 'interviewing', fit: 81, events: [{ at: ago(24 * 8), kind: 'reply', text: 'Invited you to a first call.', person: 'Ines Duarte', who: 'agent' }] })
  const oxbow = star('Oxbow Books', 'Product Designer', { applied_at: ago(24 * 11), proof: 'The page said "Thanks for applying."', stage: 'interviewing', fit: 84, events: [{ at: ago(24 * 3), kind: 'reply', text: 'Liked the portfolio. Sent a short design exercise before the next call.', person: 'Hana Beck, Design Manager', who: 'agent' }] })
  hunt.noteTask(hunt.addTask({ job_id: oxbow, what: 'Design exercise: make returning a book easier', due: `${addDays(today, 4)}T17:00`, minutes: 120, link: 'https://example.com/oxbow-exercise' }).id, 'What they want:\n- One flow, start to finish, for returning a book bought online. Not a whole redesign.\n- They said rough is fine. They read how you decided, not how it shines.\nYour stories for it:\n- The clinic sign-up: 4 steps where there were 11, and how you chose which to cut.\nBefore you start:\n- Return something to a shop online and write down where you got annoyed.\nMore:\nWho they are: 30 shops and a website. About one online order in nine comes back.', 'agent')
  const save = (company: string, role: string, fit: Fit, fit_why: string, max: number, up: number, needs: [string, string | null, boolean?][], place = 'Remote, United States') => hunt.saveJob({ company, role, fit, fit_why, needs: needs.map(([ask, have, must = true]) => ({ ask, have, must })), pay_min: max - 30_000, pay_max: max, pay_currency: 'USD', pay_per: 'year', place, remote: place.startsWith('Remote'), source: 'Company site', posted: ago(24 * up) }, 'agent', ago(3)).job.id
  const moss = save('Mossgate', 'Senior Product Designer, Onboarding', 'strong', 'Onboarding is what you have done most, and the team is four people.', 165_000, 4, [['5+ years of product design', '8 years, at two companies'], ['Designed onboarding for a paid product', 'The clinic booking sign-up: 4 steps where there were 11'], ['Runs own user research', 'Twelve interviews with front desk staff'], ['Motion design', null, false]])
  save('Halyard', 'Design Lead', 'stretch', 'They want a first design lead, and you would be the only designer, which you said you would rather not.', 180_000, 214, [['Has hired and led designers', null], ['8+ years of design', '8 years, at two companies'], ['Has set up a design system', 'Built the one at your last job with two engineers']], 'Chicago, IL')
  const two = [save('Cloverleaf', 'Senior Product Designer', 'good', 'Good match on the work, but nothing you\'ve said shows accessibility testing.', 150_000, 9, [['Accessibility testing (WCAG)', null], ['5+ years of product design', '8 years, at two companies'], ['Figma', 'Daily since 2019'], ['Experience with subscription billing', null, false]]), save('Saddleback', 'Service Designer', 'good', 'Public transit, and you said you would like something civic. They test for accessibility.', 138_000, 23, [['Accessibility testing, WCAG 2.2 AA', null], ['Service blueprints', 'Three, for the clinic check-in'], ['Work with front line staff', 'A month at the front desk before the redesign']])]
  const page = hunt.db.prepare('insert into pages (company, url, added_at, looked_at) values (?,?,?,?)')
  for (const [company, url] of [['Lakeshore University Hospital', 'https://example.com/lakeshore/careers'], ['City of Chicago', 'https://example.com/city/jobs']] as const) page.run(company, url, ago(24 * 9), ago(24 * 4))
  hunt.askApproval(moss)
  hunt.ask({ question: 'Which portfolio link should go on these forms?', why: 'The one you saved, example.com/maya, asks for a password. Both forms want one that opens by itself.', jobs: two })
  hunt.ask({ question: 'Would you travel about one week a quarter?', why: 'Ferrywell asked before the portfolio review.', choices: ['Yes', 'No'], jobs: [ferry] })
  for (const [question, answer, hide] of [['Full name', 'Maya Torres', false], ['Email', 'maya@example.com', false], ['Phone', '555-0142', true], ['Are you authorized to work in the United States?', 'Yes', false], ['Will you need visa sponsorship?', 'No', false], ['What is your notice period?', 'Two weeks', false], ['What salary are you looking for?', 'Within the posted range. Where nothing is posted, $140,000.', false], ['Portfolio link', 'https://example.com/maya', false], ['LinkedIn profile', 'https://linkedin.com/in/example-maya', false], ['City and state', 'Chicago, IL', false], ['Street address', '18 Example Street', true], ['Zip code', '60614', false], ['Country', 'United States', false]] as const) hunt.saveAnswer({ question, answer, private: hide, said_by: 'you' })
  hunt.saveResume('Maya Torres, product designer\nChicago, IL\n\nCloverdale Clinics, Senior Product Designer, 2022 to now\nRedesigned clinic booking across web, phone and the front desk: no-shows fell by a fifth.\nCut sign-up from 11 steps to 4. Built the design system with two engineers.\n\nWestlake, Product Designer, 2018 to 2022\nOnboarding for a paid scheduling product. Ran research with twelve front desk staff.\n\nFigma, prototyping, service blueprints, user research', 'agent')
  hunt.readMail()
  hunt.saveAnswer({ question: 'Tell me about a time research changed your mind', answer: 'I had drawn a booking app for patients. Then I sat with two night-shift nurses, and every change they made went through a paper list at the desk. I threw out the app and started with that list. No-shows fell by a fifth.', said_by: 'you' })
  hunt.saveAnswer({ question: 'How many years of product design experience do you have?', answer: '8', said_by: 'your resume' })
  hunt.db.prepare('update answers set said_at = ?').run(ago(24 * 20))

  const ahead = Array.from({ length: 16 }, (_, i) => addDays(today, i + 1)), off = ahead.filter(d => /-(12-24|12-25|12-31|01-01|07-04)$/.test(d)), work = ahead.filter(d => ![0, 6].includes(weekday(d)) && !off.includes(d))
  hunt.setRules({ days_off: off })
  const busy = (date: string, from: string, to: string, title: string) => ({ uid: `${title}-${date}`, title, starts: wallToUtc(date, from, zone).toISOString(), ends: wallToUtc(date, to, zone).toISOString(), all_day: 0 })
  hunt.setBusy('demo', [busy(work[0]!, '15:00', '16:00', 'Dentist'), busy(work[1]!, '10:00', '11:30', 'Freelance check-in'), busy(work[3]!, '17:00', '18:00', 'Yoga'), busy(work[4]!, '12:00', '13:30', 'Lunch with Dana'), ...ahead.filter(d => weekday(d) === 3).map(d => busy(d, '13:30', '16:30', 'Afternoon with Noa'))])
  const free = (from: string, minutes: number, earliest: string, latest: string) => hunt.freeTimes({ minutes, from, to: ahead.at(-1)!, limit: 400 }).find((f) => { const t = localTime(new Date(f.starts), zone); return t >= earliest && t <= latest })!.starts
  hunt.book({ title: 'Ternwick, first call', starts: free(work[0]!, 30, '11:00', '12:00'), minutes: 30, who: 'agent', job_id: tern, link: 'https://meet.example.com/ternwick', with_whom: 'Ines Duarte, Design Manager', prep: 'Who they are:\nTernwick runs ticketing for 14 city transit systems. Ines joined in March from a hospital group.\nThey will likely ask:\n- Why transit, and why now?\n- A project where the service went past the screen\nYour stories:\n- The clinic check-in desk: no-shows fell by a fifth once the desk and the app said the same thing.\nAsk them:\n- Which city is hardest to design for, and why?' })
  const spoke = wallToUtc(localDate(new Date(now.getTime() - 4 * day), zone), '11:00', zone), over = new Date(spoke.getTime() + 30 * 60_000)
  hunt.log({ job_id: ferry, kind: 'interviewed', at: over.toISOString(), text: 'Went well. She laughed at the fax machine story.', person: 'Priya Raman, Head of Design', who: 'agent', asked: 'How did you know the booking redesign worked?\nTell me about a time research changed your mind. (Hard)\nWhy are you leaving?' })
  for (const [nth, asked] of [[0, 'Walk us through one project from brief to launch.\nWhat did you get wrong on it? (Hard)'], [2, 'How do you work with engineers who disagree?\nWhy are you leaving?']] as const) { const t = talks(hunt, '')[nth + 1]; if (t) hunt.theyAsked(t.job_id, asked) }
  hunt.book({ title: 'Ferrywell, portfolio review', starts: free(work[2]!, 60, '10:00', '13:30'), minutes: 60, who: 'agent', job_id: ferry, link: 'https://meet.example.com/ferrywell', with_whom: 'Priya Raman, Head of Design, and two designers', prep: 'Who they are:\nPriya, and two designers you haven\'t met. She gave a talk about designing for tired people.\nThey will likely ask:\n- How you knew the redesign worked. Priya asked on the first call, so bring the number.\n- A time research changed your mind. You found this hard last time.\nYour stories:\n- Three projects, 12 minutes each. Start with clinic booking: no-shows fell by a fifth.\n- The night-shift nurses, for the change of mind.\nAsk them:\n- What would you want to be different a year after I start?\nMore:\nWho pays: hospitals, by the bed. 40 of them so far, most in the Midwest.\nLately: they bought a small scheduling company in the autumn, so two apps are becoming one.\nThe team: 11 designers. Two joined from the company they bought.' })
  const first = free(work[1]!, 45, '13:30', '16:00'), second = free(addDays(localDate(new Date(first), zone), 1), 45, '13:00', '16:00')
  hunt.holdTimes({ person: 'Tom Okafor', job_id: lumen, slots: [first, second].map(starts => ({ starts, minutes: 45 })) })
  const named = (iso: string) => `${new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: zone })} at ${new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).replace(/\u202f/g, ' ')}`
  hunt.askReply({ job_id: lumen, draft: `Hi Tom,\n\nYes, I'd love to. I could do ${named(first)} or ${named(second)}, Central time.${daysBetween(first, new Date(second)) > 2 ? ' The second is later because of the holidays.' : ''} Does either work for you?\n\nMaya` })
}
