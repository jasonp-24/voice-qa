import fs from "node:fs/promises";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const distDir = path.join(projectRoot, "dist");

async function copyDirectory(sourceDir, targetDir) {
  await fs.mkdir(targetDir, { recursive: true });
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      await copyDirectory(sourcePath, targetPath);
      continue;
    }

    await fs.copyFile(sourcePath, targetPath);
  }
}

async function main() {
  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  await copyDirectory(path.join(projectRoot, "app"), path.join(distDir, "app"));
  await copyDirectory(path.join(projectRoot, "audio"), path.join(distDir, "audio"));

  await fs.mkdir(path.join(distDir, "data"), { recursive: true });
  await fs.copyFile(
    path.join(projectRoot, "data", "manifest.json"),
    path.join(distDir, "data", "manifest.json")
  );

  await fs.writeFile(
    path.join(distDir, "index.html"),
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="refresh" content="0; url=/app/">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Fish Audio Phrase QA</title>
</head>
<body>
  <p>Redirecting to <a href="/app/">/app/</a>…</p>
</body>
</html>
`
  );

  console.log(`Built public site at ${distDir}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
