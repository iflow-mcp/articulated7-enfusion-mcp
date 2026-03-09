import { describe, it, expect, afterAll } from "vitest";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { checkConfigs } from "../../src/tools/mod-validate.js";
import type { SearchEngine } from "../../src/index/search-engine.js";

const TEST_DIR = resolve(import.meta.dirname, "../../tmp-test-config-validate");

function setup(files: Record<string, string>) {
  rmSync(TEST_DIR, { recursive: true, force: true });
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(TEST_DIR, path);
    mkdirSync(resolve(fullPath, ".."), { recursive: true });
    writeFileSync(fullPath, content, "utf-8");
  }
}

function cleanup() {
  rmSync(TEST_DIR, { recursive: true, force: true });
}

const KNOWN_CLASSES = new Set([
  "scr_faction",
  "scr_missionheader",
  "scr_entitycatalog",
  "scr_placeableentitiesregistry",
  "scr_entitycatalogentry",
  "scr_placeableentity",
]);

const mockSearchEngine = {
  hasClass: (name: string) => KNOWN_CLASSES.has(name.toLowerCase()),
} as unknown as SearchEngine;

afterAll(cleanup);

describe("config semantic validation", () => {
  it("valid config with known root type produces no warnings", () => {
    setup({
      "Configs/Factions/TestFaction.conf": `SCR_Faction {
 m_sKey "test_faction"
 m_sName "Test Faction"
 m_Color "0,100,200,255"
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues).toEqual([]);
  });

  it("warns when root type is not in API index", () => {
    setup({
      "Configs/Bad.conf": `SCR_NonExistentClass {
 m_sKey "test"
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe("warning");
    expect(issues[0].message).toContain("SCR_NonExistentClass");
    expect(issues[0].message).toContain("not in the API index");
  });

  it("warns on missing required fields for known config types", () => {
    setup({
      "Configs/Factions/Empty.conf": `SCR_Faction {
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    // SCR_Faction requires m_sKey and m_sName
    expect(issues.length).toBe(2);
    expect(issues.some((i) => i.message.includes('"m_sKey"'))).toBe(true);
    expect(issues.some((i) => i.message.includes('"m_sName"'))).toBe(true);
    expect(issues.every((i) => i.level === "warning")).toBe(true);
  });

  it("warns when child node references unknown class", () => {
    setup({
      "Configs/EntityCatalogs/Test.conf": `SCR_EntityCatalog {
 m_sCategoryName "Custom"
 m_aEntries {
  SCR_UnknownEntry {
   m_sPrefab "test"
  }
 }
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues.some((i) => i.message.includes("SCR_UnknownEntry"))).toBe(true);
  });

  it("does not warn on m_-prefixed container nodes", () => {
    setup({
      "Configs/EntityCatalogs/Test.conf": `SCR_EntityCatalog {
 m_sCategoryName "Custom"
 m_aEntries {
  SCR_EntityCatalogEntry {
   m_sPrefab "test"
  }
 }
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    // m_aEntries should not trigger a warning, and SCR_EntityCatalogEntry is known
    expect(issues).toEqual([]);
  });

  it("reports parse errors as errors (existing behavior)", () => {
    setup({
      "Configs/Bad.conf": "",
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues.length).toBe(1);
    expect(issues[0].level).toBe("error");
    expect(issues[0].message).toContain("Invalid config format");
  });

  it("valid mission header with all required fields produces no warnings", () => {
    setup({
      "Missions/MissionHeader.conf": `SCR_MissionHeader {
 m_sName "Test Scenario"
 m_sWorldFile "worlds/test.ent"
 m_bIsModded 1
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues).toEqual([]);
  });

  it("warns on missing required fields for mission header", () => {
    setup({
      "Missions/MissionHeader.conf": `SCR_MissionHeader {
 m_sName "Test"
}`,
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues.some((i) => i.message.includes('"m_sWorldFile"'))).toBe(true);
    expect(issues.some((i) => i.message.includes('"m_bIsModded"'))).toBe(true);
  });

  it("handles missing Configs directory gracefully", () => {
    setup({
      "Scripts/Game/Test.c": "class Test {}",
    });

    const issues = checkConfigs(TEST_DIR, mockSearchEngine);
    expect(issues).toEqual([]);
  });
});
