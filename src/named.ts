import { asksFor } from './text.ts'

const THINGS: [string, RegExp, RegExp?][] = [
  ['C#', /C#|\bCSharp\b/], ['.NET', /\.NET\b|\bASP\.NET\b/, /\.NET\b|C#/], ['MAUI', /\bMAUI\b/], ['Xamarin', /\bXamarin\b/], ['Java', /\bJava\b(?!Script)/], ['Kotlin', /\bKotlin\b/], ['Swift', /\bSwift(UI)?\b/], ['Objective-C', /\bObjective-C\b/],
  ['Go', /\bGolang\b|(?<=[,(/] ?|\bor |\band |\bin |\bof |\bwith )Go\b(?![- ](to|live|getter))/], ['Rust', /\bRust\b/], ['C++', /\bC\+\+/], ['Scala', /\bScala\b/], ['PHP', /\bPHP\b/], ['Python', /\bPython\b/], ['Django', /\bDjango\b/], ['FastAPI', /\bFastAPI\b/],
  ['Ruby', /\bRuby\b/], ['Rails', /\bRails\b/], ['Elixir', /\bElixir\b/], ['Clojure', /\bClojure\b/], ['TypeScript', /\bTypeScript\b/i], ['JavaScript', /\bJavaScript\b/i], ['Node', /\bNode(\.js)?\b/], ['React Native', /\bReact Native\b/], ['React', /\bReact\b(?! Native)/], ['Angular', /\bAngular\b/], ['Vue', /\bVue(\.js)?\b/], ['Svelte', /\bSvelte\b/], ['Flutter', /\bFlutter\b/],
  ['iOS', /\biOS\b/], ['Android', /\bAndroid\b/], ['Electron', /\bElectron\b/], ['Kubernetes', /\bKubernetes\b|\bK8s\b|\bEKS\b/], ['Helm', /\bHelm\b/], ['Docker', /\bDocker\b/], ['Terraform', /\bTerraform\b/], ['Pulumi', /\bPulumi\b/], ['AWS', /\bAWS\b/], ['GCP', /\bGCP\b|\bGoogle Cloud\b/], ['Azure', /\bAzure\b(?! DevOps)/, /\bAzure\b/],
  ['Spark', /\bSpark\b/], ['Flink', /\bFlink\b/], ['Kafka', /\bKafka\b/], ['Airflow', /\bAirflow\b/], ['dbt', /\bdbt\b/], ['Snowflake', /\bSnowflake\b/], ['Databricks', /\bDatabricks\b/], ['Postgres', /\bPostgres(QL)?\b/], ['MySQL', /\bMySQL\b/], ['MongoDB', /\bMongo(DB)?\b/], ['Redis', /\bRedis\b/], ['Elasticsearch', /\bElasticsearch\b/], ['GraphQL', /\bGraphQL\b/], ['PyTorch', /\bPyTorch\b/], ['TensorFlow', /\bTensorFlow\b/],
  ['SAP', /\bSAP\b/], ['Salesforce', /\bSalesforce\b/], ['ServiceNow', /\bServiceNow\b/], ['NetSuite', /\bNetSuite\b/], ['QuickBooks', /\bQuickBooks\b/i], ['Excel', /(?<=\S )Excel\b/], ['Tableau', /\bTableau\b/], ['Power BI', /\bPower ?BI\b/i], ['Figma', /\bFigma\b/], ['Photoshop', /\bPhotoshop\b/], ['Illustrator', /\bIllustrator\b/], ['InDesign', /\bInDesign\b/], ['AutoCAD', /\bAutoCAD\b/i], ['SolidWorks', /\bSolidWorks\b/i], ['Revit', /\bRevit\b/], ['Epic', /(?<=\S )Epic\b(?! (Games|journey))/], ['Cerner', /\bCerner\b/], ['Yardi', /\bYardi\b/],
  ['a security clearance', /\b(security|secret|TS(\/SCI)?|polygraph) clearance\b|\bTS\/SCI\b/i, /\bclearance\b|\bTS\/SCI\b/i], ['a CDL', /\bCDL\b|\bcommercial driver'?s licen[cs]e\b/i], ['an RN license', /\bRN\b|\bregistered nurse\b/i], ['an LPN license', /\bLPN\b|\blicensed practical nurse\b/i], ['CNA', /\bCNA\b|\bcertified nursing assistant\b/i], ['BLS', /\bBLS\b/], ['ACLS', /\bACLS\b/], ['a CPA', /\bCPA\b/], ['a PMP', /\bPMP\b/], ['a forklift license', /\bforklift (licen[cs]e|certif\w+)\b/i, /\bforklift\b/i], ['EPA 608', /\bEPA\b.{0,12}\b608\b|\b608 certif\w+\b/i], ['a journeyman license', /\bjourneyman\b/i], ['OSHA 30', /\bOSHA[- ]?30\b/i], ['ServSafe', /\bServSafe\b/i], ['a teaching license', /\bteach(ing|er'?s?) (licen[cs]e|certif\w+|credential)\b/i, /\b(teach(ing|er'?s?) (licen[cs]e|certif\w+|credential)|certified teacher)\b/i], ['a real estate license', /\breal estate licen[cs]e\b/i],
]
const EXTRA = /\b(nice to have|bonus|a plus|is a plus|plus points|preferred|preferably|ideally|not required|optional|desired|desirable)\b/i
const ANY_OF = /\b(or|such as|like|similar|equivalent|e\.g\.?|any|one of|including|etc)\b/i

export function rarestOnResume(resume: string, texts: string[], most = 6): string[] {
  return THINGS.filter(([, at, mine]) => (mine ?? at).test(resume))
    .map(([name, at]) => ({ name, n: texts.filter(t => at.test(t)).length }))
    .filter(x => x.n > 0).sort((a, b) => a.n - b.n || a.name.localeCompare(b.name)).slice(0, most).map(x => x.name)
}

export const namedNotHeld = (resume: string, line: string): string[] =>
  THINGS.filter(([, at, mine]) => at.test(line) && !(mine ?? at).test(resume)).map(([name]) => name)

export function notOnResume(resume: string, posting: string): string[] {
  const out = new Set<string>()
  for (const line of asksFor(posting)) {
    if (EXTRA.test(line)) continue
    const named = THINGS.filter(([, at]) => at.test(line)), has = named.filter(([, at, mine]) => (mine ?? at).test(resume))
    if (has.length && ANY_OF.test(line)) continue
    const lack = named.filter(n => !has.includes(n)).map(n => n[0])
    if (lack.length > 1 && has.length === 0 && ANY_OF.test(line)) out.add(`one of ${lack.join(', ')}`)
    else for (const n of lack) out.add(n)
  }
  return [...out].filter(x => !x.startsWith('one of ') || !x.slice(7).split(', ').some(y => out.has(y)))
}
