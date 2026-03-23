
import axios from 'axios'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const defaultSubscriptionKey = 'd701a2043aa24d7ebb37e9adf60d043b'
const subscriptionKey =
  process.env.BFF_SUBSCRIPTION_KEY ?? defaultSubscriptionKey

const upstreamUrl =
  'https://sedintegracoes.educacao.sp.gov.br/saladofuturobffapi/credenciais/api/LoginCompletoToken'

const readRequestBody = async (request: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = []

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }

  return Buffer.concat(chunks).toString('utf-8')
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    {
      name: 'login-completo-token-dev-middleware',
      configureServer(server) {
        server.middlewares.use('/api/login', async (req, res, next) => {
          if (req.method !== 'POST') {
            next()
            return
          }

          try {
            const rawBody = await readRequestBody(req)
            const payload = rawBody ? JSON.parse(rawBody) : {}

            const response = await axios.post(upstreamUrl, payload, {
              headers: {
                'Content-Type': 'application/json',
                'Ocp-Apim-Subscription-Key': subscriptionKey,
                Referer: 'https://sedintegracoes.educacao.sp.gov.br',
              },
              validateStatus: () => true,
            })

            const contentType =
              response.headers['content-type'] ?? 'application/json; charset=utf-8'
            const responseBody =
              typeof response.data === 'string'
                ? response.data
                : JSON.stringify(response.data)

            res.statusCode = response.status
            res.setHeader('Content-Type', contentType)
            res.end(responseBody)
          } catch (error) {
            if (axios.isAxiosError(error)) {
              const contentType =
                error.response?.headers['content-type'] ??
                'application/json; charset=utf-8'
              const responseBody =
                typeof error.response?.data === 'string'
                  ? error.response.data
                  : JSON.stringify(
                      error.response?.data ?? {
                        message: error.message,
                      },
                    )

              res.statusCode = error.response?.status ?? 500
              res.setHeader('Content-Type', contentType)
              res.end(responseBody)
              return
            }

            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(
              JSON.stringify({
                message: 'Erro ao encaminhar a requisicao para a API.',
              }),
            )
          }
        })
      },
    },
  ],
})