const none = () => { throw new Error('This made-up hunt runs in your browser, so there are no files to keep.') }
const nothing = () => {}
export const existsSync = () => false
export const readdirSync = () => []
export { none as readFileSync, none as statSync, none as mkdtempSync, none as renameSync, nothing as writeFileSync, nothing as rmSync, nothing as mkdirSync, nothing as chmodSync }
