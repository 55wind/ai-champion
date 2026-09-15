import { generateThemingScript } from '@seed-design/css/theming'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Seed Design theming: <html data-seed data-seed-color-mode="system"
// data-seed-user-color-scheme="light|dark"> 를 첫 페인트 전에 설정한다.
// prefers-color-scheme 변경도 이 스크립트가 구독한다.
function seedTheming(): Plugin {
  return {
    name: 'seed-design-theming',
    transformIndexHtml() {
      return [
        {
          tag: 'script',
          children: generateThemingScript({ mode: 'system' }),
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [seedTheming(), react()],
})
