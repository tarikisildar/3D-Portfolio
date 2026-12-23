#!/usr/bin/env node
/**
 * Prints the CV page to public/tarik-isildar-cv.pdf, using its print layout
 * (the "Printed CV" part of src/app/globals.css).
 *
 * Run it after changing src/data/cv.ts, with the site running:
 *
 *   npm run dev
 *   npm run cv-pdf                                  # reads http://localhost:3000
 *   npm run cv-pdf -- --url=http://localhost:3100
 *
 * Next to the file it stores a fingerprint of the CV in src/data/cv-pdf.json.
 * If the CV changes and this is forgotten, the site hides "Download PDF"
 * instead of handing out an old one (see src/app/cvPdf.ts). Changes to the
 * layout alone are not noticed: run it again for those.
 */

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'

const RECORD = 'src/data/cv-pdf.json'
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const site = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000'

if (!existsSync(CHROME)) {
  console.error('Google Chrome not found. Set CHROME_PATH to where it is installed.')
  process.exit(1)
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
try {
  const page = await browser.newPage()
  const response = await page.goto(`${site}/cv`, { waitUntil: 'load' }).catch(() => null)
  if (!response?.ok()) throw new Error(`${site}/cv does not answer. Start the site first, or pass --url=`)
  const hash = await page.$eval('[data-cv-hash]', (el) => el.dataset.cvHash)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  const record = JSON.parse(readFileSync(RECORD, 'utf8'))
  const out = `public${record.file}`
  await page.pdf({ path: out, preferCSSPageSize: true, tagged: true })
  writeFileSync(RECORD, `${JSON.stringify({ ...record, hash, made: new Date().toISOString().slice(0, 10) }, null, 2)}\n`)
  console.log(`${out}, ${Math.round(statSync(out).size / 1024)} KB`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await browser.close()
}
