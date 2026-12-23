/* eslint-env browser, node */
const {defineConfig, devices} = require('@playwright/test');

const portrait = {viewport: {width: 390, height: 844}};

// WebKit cannot play media on GitHub's Windows machines, and there is no Safari
// for Windows that this would leave untested.
const canRun = ({use}) => process.platform !== 'win32' || use.defaultBrowserType !== 'webkit';

module.exports = defineConfig({
  testDir: 'test',
  testIgnore: 'desktop.test.js',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {baseURL: 'http://localhost'},
  projects: [
    {name: 'android-chrome', use: {...devices['Pixel 7'], ...portrait}},
    {
      name: 'android-firefox',
      use: {
        ...devices['Desktop Firefox'],
        ...portrait,
        userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0'
      }
    },
    // As a desktop browser, because Playwright turns the fullscreen API off in
    // its mobile WebKit. Safari on iPad has it, and calls itself a Mac as well.
    {name: 'ipad', use: {...devices['Desktop Safari'], viewport: {width: 834, height: 1194}}},
    {name: 'iphone', use: {...devices['iPhone 15'], ...portrait}},
    ...['Chrome', 'Firefox', 'Safari'].map((browser) => ({
      name: `desktop-${browser.toLowerCase()}`,
      testMatch: 'desktop.test.js',
      testIgnore: [],
      use: {...devices[`Desktop ${browser}`]}
    }))
  ].filter(canRun)
});
