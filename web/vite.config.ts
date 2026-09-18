import { generateThemingScript } from '@seed-design/css/theming'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Seed Design theming: <html data-seed data-seed-color-mode="light-only"> 를 첫 페인트 전에 설정한다.
// 다크 모드는 지원하지 않는다. 시스템 설정과 무관하게 항상 라이트로 그린다.
// CSP에서 인라인 스크립트를 금지할 수 있도록 외부 파일(/seed-theme.js)로 제공한다(QA L4).
const THEME_FILE = 'seed-theme.js'

function seedTheming(): Plugin {
  const source = generateThemingScript({ mode: 'light-only' })
  return {
    name: 'seed-design-theming',
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: `/${THEME_FILE}` }, injectTo: 'head-prepend' }]
    },
    configureServer(server) {
      server.middlewares.use(`/${THEME_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.end(source)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: THEME_FILE, source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [seedTheming(), react()],
})
