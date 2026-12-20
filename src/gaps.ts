import type { Need } from './hunt.ts'

const NAME = /[A-Z][A-Za-z\d]*(?:[.+#][A-Za-z\d+#]+)*[+#]*(?! Native)/g
/** Words an ask and a resume share without it meaning anything. */
const DULL = new Set(['AI', 'API', 'APIs', 'LLM', 'UI', 'UX', 'CEO', 'CV', 'Microsoft', 'Google', 'Amazon', 'Apple', 'Software', 'Senior', 'Lead', 'Manager', 'Engineer', 'Director', 'Assistant', 'Company', 'English', 'Present', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'])

/** What an ask marked as a gap names that the resume names too. Only names: a capital in the middle of a line, as in "Docker" or "OSHA". */
export function sayOnResume(found: { ask: string, names: string[] }[]): string {
  return `THEIR RESUME NAMES ${found.map(f => `${f.names.join(' and ')}, and "${f.ask}" is marked as something they don't have`).join('. IT NAMES ')}. Read where their resume says it. If it shows they have that part, save the whole needs list again: that part on its own line, with have in the resume's own words, and the rest on its own line, still a gap. Never mark the whole line as had, and never write more than the resume says. If the resume uses the word for something else, like "Python scripts" for "Python on the backend", it is still a gap, so leave it. The person reads this list, and interview notes are written from it.`
}
export function saidOnResume(needs: Need[], resume: string): { ask: string, names: string[] }[] {
  const known = new Set([...resume.matchAll(/(?<=[\p{L}\d,;:&/(] ?\(?)(?<![.!?] )\b[A-Z][A-Za-z\d]*(?:[.+#][A-Za-z\d+#]+)*[+#]*(?![\w-])/gu)].map(m => m[0]))
  return needs.filter(n => !n.have).map(n => ({ ask: n.ask, names: [...new Set([...n.ask.matchAll(NAME)].map(m => m[0]))].filter(w => w.length > 1 && known.has(w) && !DULL.has(w)) })).filter(n => n.names.length > 0)
}
