// Imported first by every test: a throwaway state file, no PayPal, no AI.
// Set before server/env.ts runs, so a local server/.env cannot change them.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.DATA_FILE = path.join(mkdtempSync(path.join(tmpdir(), "agenttrust-")), "state.json");
process.env.PAYPAL_MODE = "mock";
process.env.GEMINI_API_KEY = "";
