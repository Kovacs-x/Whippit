declare module '*.txt' {
  const text: string
  export default text
}

/** The app's own code, some of which the server shares, reads this. The server doesn't. */
interface ImportMeta { env: { BASE_URL: string } }
