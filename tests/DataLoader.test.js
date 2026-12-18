import { describe, expect, it } from 'vitest';
import { DataLoader } from '../src/core/DataLoader.js';
import balance from '../data/balance.json';

const schemas = { balance: ['greenWaveTimeReduction', 'minigameDurationSec.min'] };

describe('DataLoader', () => {
  it('wczytuje poprawny plik', async () => {
    const loader = new DataLoader({ balance: async () => balance }, schemas);
    expect((await loader.load('balance')).greenWaveTimeReduction).toBe(0.4);
  });

  it('podaje nazwę pliku i pola przy braku wymaganego pola', async () => {
    const loader = new DataLoader(
      { balance: async () => ({ greenWaveTimeReduction: 0.4 }) },
      schemas,
    );
    await expect(loader.load('balance')).rejects.toThrow(
      /data\/balance\.json.*minigameDurationSec\.min/,
    );
  });

  it('zgłasza nieznany plik', async () => {
    await expect(new DataLoader({}, schemas).load('nope')).rejects.toThrow(/data\/nope\.json/);
  });
});
