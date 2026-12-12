// Only run during packaging. Keep distribution notices and localize SDK imports.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const assets = process.argv[2];
const base = 'https://www.gstatic.com/firebasejs/11.10.0/';
const files = {
  'firebase-app.js': '4d9abd3498468cf6a2d8d9c88f466da0a70ceec578bd15e9607fa0fb66f5eeef',
  'firebase-auth.js': '5eea4f1cb34b394f5fce7d2f5be6ad35997713456bd283e55c372b5fe889dace',
  'firebase-firestore.js': '7ce152a02ebc911c925ca120cb75482a8f810215e776717fb3b530cdac04a550',
  'firebase-app-check.js': 'd7c91f775a941faee88eb39afef2677a5d7f11e1c8825950823bdc05ad17ccaa',
  'firebase-license.txt': 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
};
for (const [file, digest] of Object.entries(files)) {
  const js = file.endsWith('.js');
  const url = js ? base + file : 'https://www.apache.org/licenses/LICENSE-2.0.txt';
  const bytes = execFileSync('curl',['-fsSL','--retry','3','--max-time','40',url]);
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Unexpected content for ' + file);
  writeFileSync(join(assets,file), js
    ? '// SDK URLs localized by Canopy Relay. See firebase-license.txt\n' + bytes.toString().replaceAll(base,'./')
    : bytes);
}
const modulePath = join(assets,'cloud.js');
writeFileSync(modulePath,readFileSync(modulePath,'utf8').replaceAll(base,'./'));
