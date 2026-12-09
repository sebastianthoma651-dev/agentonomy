import path from "node:path";
import fs from "node:fs";
import { DATA_DIR } from "./config.js";
import { readJson, writeJson } from "./store.js";

const REVIEWS_FILE = path.join(DATA_DIR, "showroom.json");

export function loadReviews() {
  return readJson(REVIEWS_FILE, {});
}

export function saveReview(slug, review) {
  const all = loadReviews();
  all[slug] = { ...review, at: new Date().toISOString() };
  writeJson(REVIEWS_FILE, all);
  return all[slug];
}

function countFiles(dir, depth = 0) {
  if (depth > 2) return 0;
  let total = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    total += entry.isDirectory() ? countFiles(path.join(dir, entry.name), depth + 1) : 1;
  }
  return total;
}

export function listProjects(vaultDir) {
  const reviews = loadReviews();
  let entries = [];
  try {
    entries = fs
      .readdirSync(vaultDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."));
  } catch {
    return [];
  }
  const projects = entries.map((entry) => {
    const dir = path.join(vaultDir, entry.name);
    let readme = "";
    try {
      readme = fs.readFileSync(path.join(dir, "README.md"), "utf8").slice(0, 1500);
    } catch {
      /* no readme */
    }
    let updatedAt = new Date().toISOString();
    try {
      updatedAt = fs.statSync(dir).mtime.toISOString();
    } catch {
      /* keep now */
    }
    const review = reviews[entry.name] || {};
    return {
      slug: entry.name,
      name: entry.name,
      path: dir,
      readme,
      files: countFiles(dir),
      updatedAt,
      rating: Number.isFinite(Number(review.rating)) ? Number(review.rating) : null,
      note: review.note || "",
      status: review.status || "unrated",
      ratedAt: review.at || null,
    };
  });
  return projects.sort((a, b) => String(b.ratedAt || b.updatedAt).localeCompare(String(a.ratedAt || a.updatedAt)));
}
