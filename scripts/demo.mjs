// One command to a working demo: deploys your own testnet environment if you don't have one yet,
// then starts the app. Usage: npm run demo
import { existsSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';

const run = (cmd) => {
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const has = (bin) => {
  try {
    execSync(`${bin} --version`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

if (!existsSync('.secrets/testnet.json')) {
  console.log('No local environment yet: deploying one to testnet (about 3 minutes)...\n');
  // Rebuild the oracle if the Stellar CLI is installed; otherwise use the committed, deployed wasm.
  if (has('stellar')) run('npm run build:contracts');
  else console.log('Stellar CLI not found: using deployments/nav_oracle.wasm\n');
  run('npm -w deploy run deploy');
}
run('npm run dev');
