export type Offer = { pay: string | null, starts: string | null, answer_by: string | null, rest: string | null }
export const offerOf = (j: { offer: string | null }): Offer => ({ pay: null, starts: null, answer_by: null, rest: null, ...(j.offer ? JSON.parse(j.offer) as Partial<Offer> : {}) })
