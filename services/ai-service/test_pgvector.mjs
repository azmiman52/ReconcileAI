// Local-only test harness. No existing PostgreSQL server or data directory is used.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(resolve('.local/ai-v2/pglite/package.json'))
const { PGlite } = require('@electric-sql/pglite')
const { vector } = require('@electric-sql/pglite-pgvector')
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket')
const db = new PGlite({ extensions: { vector } })
const port = 19876
const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port })

try {
  await db.exec('CREATE EXTENSION vector')
  await server.start()
  const child = spawn(process.argv[2] || 'python', ['services/ai-service/test_rag.py', '-v'], {
    stdio: 'inherit',
    timeout: 120000,
    env: {
      ...process.env,
      TEST_AI_VECTOR: '1',
      AI_PGVECTOR_DSN: `postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`
    }
  })
  const [code] = await once(child, 'exit')
  process.exitCode = code ?? 1
} finally {
  await server.stop()
  await db.close()
}
