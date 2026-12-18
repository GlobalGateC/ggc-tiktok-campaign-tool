import path from 'node:path'
import { config } from 'dotenv'
import type { NextConfig } from 'next'

// Local development reads the project-root .env. On Vercel the settings come from the dashboard.
config({ path: path.resolve(__dirname, '../.env') })

const nextConfig: NextConfig = {
  serverExternalPackages: ['ffmpeg-static'],
  devIndicators: false,
  // The video step needs the ffmpeg program and the subtitle font; make sure Vercel ships them with the route.
  outputFileTracingIncludes: {
    '/api/endtag': ['./assets/**/*'],
    '/api/cron/advance-jobs': ['./node_modules/ffmpeg-static/**/*', './assets/**/*'],
  },
}

export default nextConfig
