import {test,expect,vi} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {resolveConfigPath} from '../src/server/config-path.ts';

test('a fixture directory cannot implicitly select the monitored project',()=>{
  vi.stubEnv('FACTORY_DASH_CONFIG','');
  const fixture=path.resolve('.demo','factory-dash.config.json');
  const exists=vi.spyOn(fs,'existsSync').mockImplementation(file=>file===fixture);
  try{
    expect(()=>resolveConfigPath()).toThrow('No factory-dash.config.json');
    expect(resolveConfigPath(fixture)).toBe(fixture);
  }finally{
    exists.mockRestore();
    vi.unstubAllEnvs();
  }
});
