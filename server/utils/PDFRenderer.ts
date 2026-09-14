import type { Browser } from "puppeteer-core";
import env from "@server/env";
import Logger from "@server/logging/Logger";

/** How long a single page may take to render before it is abandoned. */
const RENDER_TIMEOUT_MS = 30 * 1000;

/**
 * The browser is expensive to start, so one is kept for the process and
 * shared. A crashed or disconnected browser is replaced on next use.
 */
let browserPromise: Promise<Browser> | undefined;

/**
 * Loads puppeteer lazily. It pulls in a large dependency tree that a server
 * with PDF export disabled should never pay for at startup.
 *
 * @returns the puppeteer module.
 */
async function puppeteer() {
  return import("puppeteer-core");
}

/**
 * Returns the shared browser, starting or reconnecting to one if needed.
 *
 * @returns a connected browser.
 */
async function getBrowser(): Promise<Browser> {
  const existing = await browserPromise?.catch(() => undefined);
  if (existing?.connected) {
    return existing;
  }

  const { default: puppeteerCore } = await puppeteer();

  browserPromise = env.PDF_BROWSER_WS_ENDPOINT
    ? puppeteerCore.connect({
        browserWSEndpoint: env.PDF_BROWSER_WS_ENDPOINT,
      })
    : puppeteerCore.launch({
        executablePath: env.PDF_CHROMIUM_PATH,
        // Chromium's sandbox needs privileges a container does not normally
        // have. The pages rendered here are built by this server from a
        // document the user may already read, never arbitrary third-party web
        // content, so the sandbox is not the boundary being relied on.
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
      });

  try {
    return await browserPromise;
  } catch (err) {
    browserPromise = undefined;
    throw err;
  }
}

/**
 * Renders a self-contained HTML document to a PDF.
 *
 * @param html the document to render.
 * @param options.title the title to record in the PDF's metadata.
 * @returns the rendered PDF.
 */
export async function renderHTMLToPDF(html: string): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    page.setDefaultTimeout(RENDER_TIMEOUT_MS);
    await page.setContent(html, {
      waitUntil: "load",
      timeout: RENDER_TIMEOUT_MS,
    });
    // Diagrams and remote images are fetched by the page itself, and load
    // fires before those settle, so wait for the network to go quiet too. A
    // page that never settles should still be rendered rather than lost.
    await page
      .waitForNetworkIdle({ timeout: RENDER_TIMEOUT_MS })
      .catch(() => undefined);
    // The document's own print stylesheet is what makes an exported page look
    // like a printed one, so render as if printing rather than on screen.
    await page.emulateMediaType("print");

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: {
        top: "20mm",
        bottom: "20mm",
        left: "16mm",
        right: "16mm",
      },
      timeout: RENDER_TIMEOUT_MS,
    });

    return Buffer.from(pdf);
  } finally {
    await page.close().catch((err) => {
      Logger.warn("Failed to close PDF render page", { error: String(err) });
    });
  }
}

/**
 * Closes the shared browser, if one is running. Used when shutting down.
 */
export async function shutdownPDFRenderer(): Promise<void> {
  const browser = await browserPromise?.catch(() => undefined);
  browserPromise = undefined;
  await browser?.close().catch(() => undefined);
}
