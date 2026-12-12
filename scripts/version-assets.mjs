// Give every release a distinct URL for each application module, including
// dynamic imports. The Firebase SDK imports share a separate pinned version.
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [site,release] = process.argv.slice(2);
if (!/^[a-f0-9]{40}$/.test(release)) throw Error('Missing commit SHA');
function versionFile(path) {
  const source = readFileSync(path,'utf8');
  const updated = source.replace(/(['"])(\.\/(?:assets\/)?[a-z0-9-]+\.(?:js|css))\1/g,
    (_, quote, url) => quote + url + '?v=' + (url.startsWith('./firebase-') ? '11.10.0' : release) + quote);
  writeFileSync(path,updated);
}
for(const name of ['index.html','admin.html','scan.html']) versionFile(join(site,name));
for(const name of readdirSync(join(site,'assets'))) {
  if(name.endsWith('.js')) versionFile(join(site,'assets',name));
}
