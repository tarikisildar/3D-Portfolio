/** Small choices that last for the visit: a reload keeps them, a new tab forgets. */
export const visit = {
  get(key: string) {
    try {
      return window.sessionStorage.getItem(`flat-${key}`)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      window.sessionStorage.setItem(`flat-${key}`, value)
    } catch {
      // Private browsing may refuse; the choice then lasts for the page.
    }
  },
}
