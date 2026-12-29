const { defineConfig } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:4201';
const executablePath = process.env.RAKETA_CHROMIUM_PATH;

module.exports = defineConfig({
  testDir: './tests/browser',
  use: {
    baseURL,
    browserName: 'chromium',
    reducedMotion: 'reduce',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: 'python3 -m http.server --bind 127.0.0.1 --directory src 4201',
    url: baseURL,
    stderr: 'ignore',
  },
});
