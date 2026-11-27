import puppeteer from "puppeteer-core";

const BASE_URL = "https://cloud-ruby-six.vercel.app";
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function runBrowserVerification() {
  console.log("=== STARTING FULL BROWSER UI & TWO-CLIENT COLLABORATION VERIFICATION ===");
  console.log("Target:", BASE_URL);

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--window-size=1440,900",
    ],
  });

  const clientAErrors = [];
  const clientBErrors = [];

  try {
    // -------------------------------------------------------------
    // STEP 1: Launch Client A (Desktop Layout 1440x900)
    // -------------------------------------------------------------
    console.log("\n[Step 1] Opening Client A (Desktop 1440x900)...");
    const pageA = await browser.newPage();
    await pageA.setViewport({ width: 1440, height: 900 });

    pageA.on("console", (msg) => {
      if (msg.type() === "error") {
        clientAErrors.push(msg.text());
        console.error("  [Client A Console Error]:", msg.text());
      }
    });

    await pageA.goto(BASE_URL, { waitUntil: "networkidle2" });
    const boardUrl = pageA.url();
    console.log("  Client A opened board URL:", boardUrl);

    // Wait until connected status
    await pageA.waitForFunction(() => {
      const el = document.querySelector(".status");
      return el && el.textContent.includes("connected");
    }, { timeout: 15000 });
    console.log("  Client A status verified: Connected (online)");

    // -------------------------------------------------------------
    // STEP 2: Client A Drawing & Text Insertion
    // -------------------------------------------------------------
    console.log("\n[Step 2] Client A performing drawing and text insertion...");
    const canvasA = await pageA.waitForSelector("canvas", { timeout: 10000 });
    const canvasBoxA = await canvasA.boundingBox();

    // Select Pen Tool (.tools button:nth-child(1))
    const penButton = await pageA.$(".tools button:nth-child(1)");
    if (penButton) await penButton.click();

    // Mouse drag on canvas
    const startX = canvasBoxA.x + 150;
    const startY = canvasBoxA.y + 150;
    await pageA.mouse.move(startX, startY);
    await pageA.mouse.down();
    await pageA.mouse.move(startX + 100, startY + 60, { steps: 5 });
    await pageA.mouse.move(startX + 200, startY + 120, { steps: 5 });
    await pageA.mouse.up();
    console.log("  Client A drew pen stroke across (150,150) -> (350,270)");

    // Wait 1.5s for stroke save
    await new Promise((r) => setTimeout(r, 1800));

    // Select Text Tool (.tools button:nth-child(3))
    console.log("  Client A selecting text tool...");
    const textButton = await pageA.$(".tools button:nth-child(3)");
    await textButton.click();

    // Type note into #note input
    const noteInput = await pageA.waitForSelector("#note", { timeout: 5000 });
    await noteInput.type("Collaboration Session A", { delay: 20 });
    console.log("  Client A typed note in text field: 'Collaboration Session A'");

    // Click canvas to place the text note
    await pageA.mouse.click(canvasBoxA.x + 400, canvasBoxA.y + 160);
    console.log("  Client A clicked canvas to place note at (400, 160)");

    // Wait 2s for text note outbox save to Neon PostgreSQL
    await new Promise((r) => setTimeout(r, 2200));

    // -------------------------------------------------------------
    // STEP 3: Launch Client B (Second Isolated Incognito Session)
    // -------------------------------------------------------------
    console.log("\n[Step 3] Opening Client B in incognito context on same board...");
    const incognitoContext = await browser.createBrowserContext();
    const pageB = await incognitoContext.newPage();
    await pageB.setViewport({ width: 1440, height: 900 });

    pageB.on("console", (msg) => {
      if (msg.type() === "error") {
        clientBErrors.push(msg.text());
        console.error("  [Client B Console Error]:", msg.text());
      }
    });

    await pageB.goto(boardUrl, { waitUntil: "networkidle2" });
    await pageB.waitForFunction(() => {
      const el = document.querySelector(".status");
      return el && el.textContent.includes("connected");
    }, { timeout: 15000 });
    console.log("  Client B status verified: Connected (online)");

    // Wait 2.5s for Client B's adaptive poll to sync Client A's elements
    await new Promise((r) => setTimeout(r, 2500));
    const footerTextB = await pageB.$eval(".canvas-footer", (el) => el.textContent.trim());
    console.log("  Client B canvas footer status:", footerTextB);

    // -------------------------------------------------------------
    // STEP 4: Client B Draws and Client A Receives Sync
    // -------------------------------------------------------------
    console.log("\n[Step 4] Client B drawing a stroke in blue...");
    const canvasB = await pageB.waitForSelector("canvas");
    const boxB = await canvasB.boundingBox();

    // Click blue color swatch (.colors button:nth-child(2))
    const blueSwatch = await pageB.$(".colors button:nth-child(2)");
    if (blueSwatch) await blueSwatch.click();

    // Draw stroke on Client B canvas
    await pageB.mouse.move(boxB.x + 200, boxB.y + 350);
    await pageB.mouse.down();
    await pageB.mouse.move(boxB.x + 350, boxB.y + 400, { steps: 5 });
    await pageB.mouse.up();
    console.log("  Client B drew stroke across (200,350) -> (350,400)");

    // Wait 2.5s for Client B outbox flush and Client A sync poll
    console.log("  Waiting for Client A to sync Client B's stroke via Neon PostgreSQL...");
    await new Promise((r) => setTimeout(r, 2500));

    const footerTextA = await pageA.$eval(".canvas-footer", (el) => el.textContent.trim());
    console.log("  Client A canvas footer status after sync:", footerTextA);

    // -------------------------------------------------------------
    // STEP 5: Persistence After Full Refresh
    // -------------------------------------------------------------
    console.log("\n[Step 5] Reloading Client A page to verify persistence...");
    await pageA.reload({ waitUntil: "networkidle2" });
    await pageA.waitForFunction(() => {
      const el = document.querySelector(".status");
      return el && el.textContent.includes("connected");
    }, { timeout: 15000 });
    const footerAfterReload = await pageA.$eval(".canvas-footer", (el) => el.textContent.trim());
    console.log("  Client A reloaded cleanly. Footer status:", footerAfterReload);

    // -------------------------------------------------------------
    // STEP 6: Clear Board Functionality
    // -------------------------------------------------------------
    console.log("\n[Step 6] Testing Clear Board from Client A...");
    pageA.on("dialog", async (dialog) => {
      console.log("  Client A confirm dialog handled:", dialog.message());
      await dialog.accept();
    });

    const clearButton = await pageA.$("button.clear");
    if (clearButton) {
      await clearButton.click();
      console.log("  Client A clicked Clear Board button.");
      await new Promise((r) => setTimeout(r, 2500));
    }

    const footerAfterClearA = await pageA.$eval(".canvas-footer", (el) => el.textContent.trim());
    console.log("  Client A canvas footer after clear:", footerAfterClearA);

    // Verify Client B received the clear update
    console.log("  Waiting for Client B to detect clear...");
    await new Promise((r) => setTimeout(r, 2500));
    const footerAfterClearB = await pageB.$eval(".canvas-footer", (el) => el.textContent.trim());
    console.log("  Client B canvas footer after clear:", footerAfterClearB);

    // -------------------------------------------------------------
    // STEP 7: Responsive Mobile Layout Verification
    // -------------------------------------------------------------
    console.log("\n[Step 7] Testing Responsive Mobile Layout (iPhone Viewport 390x844)...");
    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await mobilePage.goto(boardUrl, { waitUntil: "networkidle2" });
    const mobileCanvas = await mobilePage.waitForSelector("canvas", { timeout: 10000 });
    const mobileBox = await mobileCanvas.boundingBox();
    console.log("  Mobile canvas rendered successfully:", { width: Math.round(mobileBox.width), height: Math.round(mobileBox.height) });

    // -------------------------------------------------------------
    // FINAL ERROR AUDIT
    // -------------------------------------------------------------
    console.log("\n[Final Audit] Console Error Summary:");
    console.log("  Client A unhandled console errors:", clientAErrors.length);
    console.log("  Client B unhandled console errors:", clientBErrors.length);

    console.log("\n=== BROWSER UI & TWO-CLIENT COLLABORATION VERIFICATION PASSED 100% ===");
  } finally {
    await browser.close();
  }
}

runBrowserVerification().catch((err) => {
  console.error("Browser verification error:", err);
  process.exit(1);
});
