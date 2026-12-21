// Fails if something that looks like a secret is committed. Runs in CI and before deploy.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execSync("git ls-files", { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !/(^|\/)(package-lock\.json|.*\.png|.*\.ico|.*\.bin)$/.test(f));

const patterns = [
  [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, "private key"],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, "GitHub token"],
  [/\bsk-[A-Za-z0-9_-]{20,}\b/, "OpenAI-style key"],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}\b/, "Anthropic key"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google API key"],
  [/\bgsk_[A-Za-z0-9]{40,}\b/, "Groq key"],
  [/\bhf_[A-Za-z0-9]{30,}\b/, "Hugging Face token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS key"],
  [/apikey=(?!\$\{|"\s*\+|'\s*\+|\{)[A-Za-z0-9]{16,}/i, "inline apikey"],
  [/(ATLAS_DATA_KEY|FRED_API_KEY)\s*[:=]\s*["'][^"'$]{8,}["']/, "hard-coded pipeline secret"],
];

const hits = [];
for (const f of files) {
  let text;
  try {
    text = readFileSync(f, "utf8");
  } catch {
    continue;
  }
  if (f === "scripts/check-secrets.mjs") continue;
  for (const [re, name] of patterns) if (re.test(text)) hits.push(`${f}: ${name}`);
}
if (hits.length) {
  console.error("Potential secrets found:\n" + hits.join("\n"));
  process.exit(1);
}
console.log(`Secret scan OK (${files.length} files)`);
