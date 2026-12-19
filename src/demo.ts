import type { Hunt } from './hunt.ts'
import { type ImportFile, importData } from './import.ts'
import { addDays, localDate, wallToUtc, weekday } from './time.ts'

function dice(seed: number): () => number {
  let s = seed
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const COMPANIES = ['Fernhill Health', 'Parcelwise', 'Northlight Energy', 'Quillby', 'Saltmarsh Bank', 'Tidewater Mutual', 'Copperline', 'Juniper & Vale', 'Brightloom', 'Harborstone', 'Kestrel Maps', 'Oakmere Learning', 'Pinwheel Travel', 'Redfern Foods', 'Sablewood', 'Thistledown', 'Umberfield', 'Windrow Farms', 'Yarrow Clinic', 'Zephyr Cycles',
  'Alderbrook', 'Birchgate', 'Cinderpath', 'Dovetail Homes', 'Emberly', 'Foxglove Insurance', 'Greywater Labs', 'Hollyhock', 'Inkwell Press', 'Jetty Payments', 'Kilnworks', 'Larkspur Legal', 'Millrace', 'Nettleton', 'Orchard Street', 'Plumline', 'Quarryside', 'Rookery', 'Stonefruit', 'Tallgrass', 'Underhill', 'Verdigris', 'Wrenfield', 'Amberjack', 'Bluestem', 'Coldbrook', 'Driftwood Studio', 'Evenfall', 'Fairlead', 'Gatehouse',
  'Hazelmere', 'Ironbark', 'Juniper Post', 'Kingfisher', 'Lanternworks', 'Marlowe', 'Newhaven', 'Oatfield', 'Pebblebrook', 'Quince', 'Ravenscar', 'Seabright', 'Timberline', 'Upland', 'Vellum', 'Westerly', 'Yewtree', 'Ashgrove', 'Bellweather', 'Cedar & Pine', 'Dunmore', 'Eastlake', 'Firth', 'Goldcrest', 'Heron Street', 'Islay', 'Jasper Row', 'Kelpie', 'Linden', 'Moorland', 'Northbank', 'Osprey', 'Partridge', 'Quayside', 'Rosewood', 'Starling', 'Thornbury', 'Union Mill', 'Violet Hour', 'Whitby', 'Arbor', 'Blackthorn', 'Corriedale', 'Dapple', 'Elderflower', 'Finch', 'Grayling', 'Hawthorn', 'Inverness', 'Joinery', 'Knapsack', 'Lodestar', 'Meadowlark', 'Nightjar', 'Overstory', 'Primrose', 'Quickstep', 'Rillwater', 'Sorrel', 'Tamarack', 'Umbra', 'Vireo', 'Willowbrook', 'Yardarm', 'Applegate', 'Barrow', 'Clementine', 'Dogwood', 'Everglade', 'Foxtail', 'Glasshouse', 'Highwater', 'Ivory Coast Tea', 'Juneberry', 'Kettleby', 'Longacre', 'Mistral', 'Nutmeg', 'Oxbow', 'Pemberley', 'Quail Run', 'Riverstone', 'Saltbox', 'Tidepool', 'Undertow', 'Vantage Row', 'Wildrye', 'Zinnia', 'Acorn Street', 'Beacon Hill Books', 'Cobbler', 'Dayspring', 'Elmhurst', 'Farrier', 'Greenhithe', 'Hopscotch']
const ROLES: [string, number, number][] = [['Senior Product Designer', 0.12, 5], ['Product Designer', 0.05, 5], ['Design Lead', 0.12, 2], ['Service Designer', 0.4, 5], ['UX Researcher', 0.03, 2], ['Design Systems Designer', 0.08, 2]]
const SOURCES: [string, number, number][] = [['Company site', 1.1, 6], ['LinkedIn', 0.55, 7], ['Referral', 4.2, 1], ['Design job board', 1.2, 3]]
const PLACES: [string, boolean][] = [['Remote, United States', true], ['Chicago, IL', false], ['Remote, North America', true], ['Chicago, IL (2 days in)', false]]

export function fillDemo(hunt: Hunt): void {
  const roll = dice(41), now = hunt.now(), zone = 'America/Chicago', day = 86_400_000
  hunt.setRules({
    name: 'Maya', time_zone: zone, meet_from: '10:00', meet_until: '16:30', pay_floor: 110_000, titles: ['Senior Product Designer', 'Design Lead', 'Service Designer', 'Product Designer'], skip_words: ['intern', 'contract'], places: ['United States', 'Chicago', 'North America'], remote: 'prefer',
    per_company: 2, agent_applies: 'asks', agent_replies: 'asks', agent_books: 'itself', notes: ['No gambling companies.', 'Keep Wednesdays light if you can, I have my daughter in the afternoon.'],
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
        events.push({ at: heardAt.toISOString(), kind: 'reply', text: 'Asked for 30 minutes to talk about the role.', person: 'Recruiter', who: 'agent' })
        const next = new Date(heardAt.getTime() + 4 * day)
        if (roll() < 0.62 && next < now) {
          stage = 'interviewing'; events.push({ at: next.toISOString(), kind: 'interviewed', text: 'First call. They walked through the team and asked about a shipped project.', who: 'you' })
          const then = new Date(next.getTime() + 5 * day)
          if (roll() < 0.6 && then < now) { stage = 'rejected'; events.push({ at: then.toISOString(), kind: 'rejected', text: 'Went with someone who had worked in their industry.', who: 'agent' }) }
        }
      }
      else if (roll() < 0.34 && open) { stage = 'rejected'; events.push({ at: heardAt.toISOString(), kind: 'rejected', text: '"We have decided to move forward with other candidates."', who: 'agent' }) }
      jobs.push({ company, role, source, place, remote, stage, events, applied_at: sent.toISOString(), added_at: sent.toISOString(), proof: 'The page said "Thank you for applying."', fit: 62 + Math.floor(roll() * 34), ...(roll() < 0.7 ? { pay_min: base * 1000, pay_max: (base + 30) * 1000, pay_currency: 'USD', pay_per: 'year' as const } : {}) })
    }
  }
  importData(hunt, { jobs }, 'agent')

  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  const star = (company: string, role: string, o: Partial<ImportFile['jobs'][number]>) => { importData(hunt, { jobs: [{ company, role, stage: 'applied', source: 'Company site', place: 'Remote, United States', remote: true, pay_min: 140_000, pay_max: 170_000, pay_currency: 'USD', pay_per: 'year', ...o }] }, 'agent'); return hunt.jobs({ text: company }).rows[0]!.id }
  const ferry = star('Ferrywell', 'Design Lead, Patient Apps', { applied_at: ago(24 * 9), proof: 'The page said "Application sent."', stage: 'interviewing', fit: 94, fit_why: 'You led the same kind of booking redesign at your last job. They want someone in Chicago one week a quarter.', events: [{ at: ago(24 * 5), kind: 'reply', text: 'Priya loved the clinic booking project and wants a portfolio review with the team.', person: 'Priya Raman, Head of Design', who: 'agent' }] })
  const lumen = star('Lumenfield', 'Senior Product Designer', { applied_at: ago(24 * 6), proof: 'The page said "Thanks, Maya. We have your application."', stage: 'talking', fit: 88, source: 'Referral', events: [{ at: ago(5), kind: 'reply', text: '"Are you free for a 45 minute video call next week? Afternoons are best for us."', person: 'Tom Okafor, Recruiter', needs_reply: true, who: 'agent' }] })
  const tern = star('Ternwick', 'Service Designer', { applied_at: ago(24 * 12), proof: 'The page said "Submitted."', stage: 'interviewing', fit: 81, events: [{ at: ago(24 * 8), kind: 'reply', text: 'Invited you to a first call.', person: 'Ines Duarte', who: 'agent' }] })
  const save = (company: string, role: string, fit: number, fit_why: string, max: number, place = 'Remote, United States') => hunt.saveJob({ company, role, fit, fit_why, pay_min: max - 30_000, pay_max: max, pay_currency: 'USD', pay_per: 'year', place, remote: place.startsWith('Remote'), source: 'Company site' }, 'agent', ago(3)).job.id
  const moss = save('Mossgate', 'Senior Product Designer, Onboarding', 91, 'Onboarding is what you have done most, and the team is four people. They ask for some motion design, which you have less of.', 165_000)
  save('Halyard', 'Design Lead', 84, 'A first design lead at a 40-person company. Pay is at the top of your range.', 180_000, 'Chicago, IL')
  const two = [save('Cloverleaf', 'Senior Product Designer', 79, 'Good match on the work. The form wants a portfolio link that opens without a password.', 150_000), save('Saddleback', 'Service Designer', 76, 'Public transit. You said you would like something civic.', 138_000)]
  hunt.askApproval(moss)
  hunt.ask({ question: 'Which portfolio link should go on these forms?', why: 'The one you saved, example.com/maya, asks for a password. Both forms want one that opens by itself.', jobs: two })
  hunt.ask({ question: 'Would you travel about one week a quarter?', why: 'Ferrywell asked before the portfolio review.', choices: ['Yes', 'No'], jobs: [ferry] })
  for (const [question, answer, hide] of [['Full name', 'Maya Torres', false], ['Email', 'maya@example.com', false], ['Phone', '555-0142', true], ['Are you authorized to work in the United States?', 'Yes', false], ['Will you need visa sponsorship?', 'No', false], ['What is your notice period?', 'Two weeks', false], ['What salary are you looking for?', 'Within the posted range. Where nothing is posted, $140,000.', false], ['Portfolio link', 'https://example.com/maya', false]] as const) hunt.saveAnswer({ question, answer, private: hide, said_by: 'you' })

  const work: string[] = []
  for (let d = addDays(today, 1); work.length < 5; d = addDays(d, 1)) if (![0, 6].includes(weekday(d))) work.push(d)
  hunt.book({ title: 'Ternwick, first call', starts: `${work[0]}T11:00`, minutes: 30, who: 'agent', job_id: tern, link: 'https://meet.example.com/ternwick', with_whom: 'Ines Duarte, Design Manager', prep: 'Ternwick runs ticketing for 14 city transit systems.\nInes joined in March from a hospital group.\nShe will ask for a project where the service went past the screen: use the clinic check-in desk.\nAsk her: which city is hardest to design for, and why?' })
  hunt.book({ title: 'Ferrywell, portfolio review', starts: `${work[2]}T13:30`, minutes: 60, who: 'agent', job_id: ferry, link: 'https://meet.example.com/ferrywell', with_whom: 'Priya Raman, Head of Design, and two designers', prep: 'Three projects, 12 minutes each. Start with clinic booking: no-shows fell by a fifth.\nPriya gave a talk about designing for tired people. Mention the night-shift nurses.\nAsk: what would you want to be different a year after I start?' })
  hunt.holdTimes({ person: 'Tom Okafor', job_id: lumen, slots: [{ starts: `${work[1]}T14:00`, minutes: 45 }, { starts: `${work[3]}T13:00`, minutes: 45 }] })
  const named = (d: string) => new Date(`${d}T12:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
  hunt.askReply({ job_id: lumen, draft: `Hi Tom,\n\nYes, I'd love to. I could do ${named(work[1]!)} at 2:00 PM or ${named(work[3]!)} at 1:00 PM, Central time. Does either work for you?\n\nMaya` })
  const holiday = work.filter(d => /-(12-25|01-01|07-04)$/.test(d))
  if (holiday.length) hunt.setRules({ days_off: holiday })
  const busy = (d: number, from: string, to: string, title: string) => ({ uid: `${title}-${d}`, title, starts: wallToUtc(work[d]!, from, zone).toISOString(), ends: wallToUtc(work[d]!, to, zone).toISOString(), all_day: 0 })
  hunt.setBusy('demo', [busy(0, '15:00', '16:00', 'Dentist'), busy(1, '10:00', '11:30', 'Freelance check-in'), busy(2, '15:00', '17:00', 'School pickup'), busy(3, '15:30', '16:30', 'Yoga'), busy(4, '12:00', '13:30', 'Lunch with Dana')])
}
