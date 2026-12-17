import fs from 'node:fs';
import path from 'node:path';

/** --config, then FACTORY_DASH_CONFIG, then ./factory-dash.config.json. */
export function resolveConfigPath(explicit?: string): string {
  const candidates = [explicit, process.env.FACTORY_DASH_CONFIG, 'factory-dash.config.json'].filter(Boolean) as string[];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return path.resolve(candidate);
    if (candidate === explicit || candidate === process.env.FACTORY_DASH_CONFIG) throw new Error(`Config not found: ${candidate}`);
  }
  throw new Error('No factory-dash.config.json found. Supply --config or copy factory-dash.config.example.json and configure your sources.');
}
