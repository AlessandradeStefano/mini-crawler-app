const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const webDir = path.join(root, "web");
const distDir = path.join(webDir, "dist");
const apiPublicDir = path.join(root, "api", "public");

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: true });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run("yarn", [], webDir);
run("yarn", ["build"], webDir);

if (!fs.existsSync(distDir)) {
  console.error("Build output not found at", distDir);
  process.exit(1);
}

fs.rmSync(apiPublicDir, { recursive: true, force: true });
fs.mkdirSync(apiPublicDir, { recursive: true });
fs.cpSync(distDir, apiPublicDir, { recursive: true });

console.log("Frontend built and copied to api/public");
