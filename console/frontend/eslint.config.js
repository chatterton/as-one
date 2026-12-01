import neostandard, { resolveIgnoresFromGitignore } from 'neostandard'

export default neostandard({
  // standard used to skip .gitignore'd paths (e.g. /build) automatically; neostandard doesn't
  ignores: resolveIgnoresFromGitignore(),
  // vitest runs with `globals: true`, so `it`/`describe`/etc. are injected
  env: ['vitest']
})
