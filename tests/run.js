// 评测入口：运行全部黑盒用例，聚合结果并写入 reward（1=全部通过，0=有失败）。
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const testDir = __dirname;
let workspace = process.env.WORKSPACE;
if (!workspace) {
  const local = path.resolve(testDir, '..', 'environment', 'workspace');
  workspace = fs.existsSync(local) ? local : '/workspace';
}
if (fs.existsSync(path.join(workspace, 'app.json')) === false) {
  console.error('[env] workspace 不是小程序工程目录: ' + workspace);
}
const rewardFile = process.env.REWARD_FILE || '/logs/verifier/reward.txt';
const env = Object.assign({}, process.env, { WORKSPACE: workspace });

const casesDir = path.join(testDir, 'cases');
const caseFiles = fs.readdirSync(casesDir).filter((f) => f.endsWith('.test.js')).sort()
  .map((f) => path.join(casesDir, f));

const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec'].concat(caseFiles), {
  cwd: testDir,
  env,
  stdio: 'inherit'
});

const reward = r.status === 0 ? 1 : 0;
try {
  fs.mkdirSync(path.dirname(rewardFile), { recursive: true });
  fs.writeFileSync(rewardFile, String(reward));
  console.log('\n[reward] written to ' + rewardFile + ' = ' + reward);
} catch (e) {
  console.error('[reward] cannot write ' + rewardFile + ': ' + e.message);
}
process.exit(reward === 1 ? 0 : 1);
