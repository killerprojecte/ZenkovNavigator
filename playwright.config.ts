import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'./e2e', workers:1,
  use:{baseURL:'http://127.0.0.1:4182',launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}},
  webServer:{command:'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort',url:'http://127.0.0.1:4182',reuseExistingServer:!process.env.CI},
})
