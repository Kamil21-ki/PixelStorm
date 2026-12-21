import { readFileSync, readdirSync } from 'node:fs';
import { DataLoader } from '../core/DataLoader.js';
import { Campaign, newCampaignState } from '../systems/Campaign.js';
import { CityMap } from '../world/CityMap.js';

const root = new URL('../../', import.meta.url);
const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, root), 'utf8'));

// Dane gry z dysku (to samo co w grze: data/*.json, dyżury, mapa miasta). Świeże kopie przy każdym wywołaniu.
export async function loadGameData() {
  const dir = new URL('data/', root);
  const sources = Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => [
        f.replace('.json', ''),
        async () => JSON.parse(readFileSync(new URL(f, dir), 'utf8')),
      ]),
  );
  const data = await new DataLoader(sources).loadAll();
  const shifts = readdirSync(new URL('data/shifts/', root))
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(`data/shifts/${f}`))
    .sort((a, b) => a.order - b.order);
  const map = CityMap.fromTiled(readJson('assets/maps/test-city.tmj'), 'test-city.tmj');
  return { data, shifts, map };
}

// Efekty ulepszeń dla kampanii z kupionymi ulepszeniami (puste = start gry).
export function upgradeEffects(data, upgradeIds = []) {
  const budgetCfg = data.balance.scoring.budget;
  const state = { ...newCampaignState(budgetCfg), upgrades: [...upgradeIds] };
  return new Campaign({ state, catalog: data.upgrades, budgetCfg }).effects();
}
