const path = require("path");
const { spawnSync } = require("child_process");
const { setTimeout: delay } = require("timers/promises");

const root = path.resolve(__dirname, "..");
const composeFiles = ["docker-compose.yml", "docker-compose.test.yml"];

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: true });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed with exit code ${result.status}`);
  }
}

function compose(args) {
  const fileArgs = composeFiles.flatMap((f) => ["-f", f]);
  run("docker", ["compose", ...fileArgs, ...args], root);
}

async function waitForHealth(timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch("http://localhost:8080/healthz");
      if (res.ok) return;
    } catch (_) {}
    await delay(1500);
  }
  throw new Error("API health check timed out");
}

async function postCrawl(url) {
  const res = await fetch("http://localhost:8080/crawl", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`POST /crawl failed: ${res.status} ${JSON.stringify(data)}`);
  }
  if (!data.uid) {
    throw new Error("POST /crawl did not return uid");
  }
  return data.uid;
}

async function poll(uid) {
  let delayMs = 2000;
  const start = Date.now();
  while (Date.now() - start < 30000) {
    const res = await fetch(`http://localhost:8080/crawl/${uid}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`GET /crawl/${uid} failed: ${res.status} ${JSON.stringify(data)}`);
    }
    if (data.status && data.status !== "pending") {
      return data;
    }
    await delay(delayMs);
    delayMs = Math.min(Math.floor(delayMs * 1.5), 8000);
  }
  throw new Error(`Polling timed out for ${uid}`);
}

(async () => {
  try {
    console.log("Building frontend...");
    run("node", ["scripts/build-frontend.js"], root);

    console.log("Starting docker compose...");
    compose(["up", "--build", "-d"]);

    console.log("Waiting for API health...");
    await waitForHealth();

    const urlOk = "http://fixtures-ok/";
    const urlOk2 = "http://fixtures-ok/page2.html";
    const urlBlocked = "http://fixtures-blocked/";

    console.log("Testing idempotency...");
    const uid1 = await postCrawl(urlOk);
    const uid2 = await postCrawl(urlOk);
    const uid3 = await postCrawl(urlOk);
    if (!(uid1 === uid2 && uid2 === uid3)) {
      throw new Error("Idempotency failed: UIDs are not equal");
    }

    console.log("Submitting other URLs...");
    const uidOk2 = await postCrawl(urlOk2);
    const uidBlocked = await postCrawl(urlBlocked);

    console.log("Polling results...");
    const res1 = await poll(uid1);
    const res2 = await poll(uidOk2);
    const res3 = await poll(uidBlocked);

    for (const [label, res] of [["ok", res1], ["ok2", res2]]) {
      if (res.status !== "done") {
        throw new Error(`${label} expected done, got ${res.status}`);
      }
      if (!res.result || !res.result.image || !res.result.description) {
        throw new Error(`${label} missing result fields`);
      }
      if (!res.result.image.startsWith("data:image/jpeg;base64,")) {
        throw new Error(`${label} image not base64 data url`);
      }
    }

    if (res3.status !== "error") {
      throw new Error(`blocked expected error, got ${res3.status}`);
    }
    if (!res3.errorMessage || !/robots/i.test(res3.errorMessage)) {
      throw new Error("blocked expected robots error message");
    }

    console.log("E2E test passed");
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    try {
      compose(["down", "-v"]);
    } catch (_) {}
  }
})();
