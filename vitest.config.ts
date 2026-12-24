import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // tsc -b also writes compiled copies of the tests to dist/.
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts']
  }
})
