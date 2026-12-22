/*
 * folder-discovery.js
 * One job: decide which top-level folders are whiteboard folders, and what to call them.
 * Used by live-server.js (reads the laptop disk) and by the app's cloud mode (reads GitHub).
 * It never reads files itself. The caller passes names and JSON in, and gets decisions back.
 *
 * Rule: a folder appears in the Folder menu when it holds at least one board page (*.json)
 * directly inside it. Sub-folders, such as udemy-react/transcripts, are never looked at.
 */
(function () {
  "use strict";

  // Always listed, in this order, even when empty. Folders found later are added after these.
  const BUILT_IN_FOLDERS = [
    { folder: "Daily Planning", dir: "daily-planning" },
    { folder: "GenAI", dir: "genai" },
    { folder: "System Design", dir: "system-design" },
    { folder: "Design Patterns", dir: "design-patterns" },
    { folder: "Cloud AWS", dir: "cloud-aws" },
    { folder: "Cloud Azure", dir: "cloud-azure" },
    { folder: "Cloud Solution Architect", dir: "cloud-solution-architect" },
    { folder: "Udemy React", dir: "udemy-react" }
  ];

  // Folders that may hold board files but must never appear in the menu.
  const NEVER_LISTED = ["pages", "backups", "snapshots", "certs", "icons", "js", "server", "node_modules", "deploy-github-pages"];

  const NOT_A_BOARD_FILE = /^(package|package-lock|index|tsconfig.*)\.json$/i;
  const SAFE_DIR_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/; // so names starting with "." or "_" stay hidden

  function slug(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function isBuiltIn(dir) {
    return BUILT_IN_FOLDERS.some(f => f.dir === String(dir).toLowerCase());
  }

  // Should we look inside this top-level folder for board pages?
  function isCandidateDir(dir) {
    return SAFE_DIR_NAME.test(dir) && !isBuiltIn(dir) && !NEVER_LISTED.includes(dir.toLowerCase());
  }

  function isBoardFileName(name) {
    return /\.json$/i.test(name) && !NOT_A_BOARD_FILE.test(name);
  }

  // Same test that the page list uses, so a folder is listed only if one of its pages will be too.
  function isBoard(json) {
    return !!json && typeof json === "object" && (Array.isArray(json.items) || typeof json.pageId === "string");
  }

  // "react-native" becomes "React Native". A board can give exact capitals with "folder": "AI Agents" in ai-agents.
  function folderLabel(dir, board) {
    const given = board && typeof board.folder === "string" ? board.folder.trim() : "";
    if (given && slug(given) === slug(dir)) return given;
    return dir.replace(/[-_]+/g, " ").trim().replace(/\b\w/g, c => c.toUpperCase());
  }

  // found: [{ dir, board }], one valid board for each folder. Returns the full menu, built-in folders first.
  function mergeFolders(found) {
    const menu = BUILT_IN_FOLDERS.map(f => ({ folder: f.folder, dir: f.dir }));
    const usedLabels = new Set(menu.map(f => f.folder.toLowerCase()).concat("general"));
    const sorted = found.slice().sort((a, b) => a.dir.localeCompare(b.dir));
    for (const { dir, board } of sorted) {
      let label = folderLabel(dir, board);
      if (usedLabels.has(label.toLowerCase())) label = dir + " (folder)"; // two folders must not share one name
      usedLabels.add(label.toLowerCase());
      menu.push({ folder: label, dir, discovered: true });
    }
    return menu;
  }

  const FolderDiscovery = { BUILT_IN_FOLDERS, isCandidateDir, isBoardFileName, isBoard, folderLabel, mergeFolders };
  if (typeof module !== "undefined") module.exports = FolderDiscovery;
  else window.FolderDiscovery = FolderDiscovery;
})();
