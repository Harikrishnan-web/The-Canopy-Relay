const url = new URL('./runtime-config.json', import.meta.url);
const response = await fetch(url, {cache: 'no-store', credentials: 'same-origin'});
if (!response.ok) {
  throw new Error('Firebase runtime configuration is missing. See the setup steps in README.md.');
}
const runtime = await response.json();
if (typeof runtime.apiKey !== 'string' || !/^AIza[\w-]{35}$/.test(runtime.apiKey)) {
  throw new Error('Firebase runtime configuration contains an invalid web API key.');
}

export const firebaseConfig = {
  apiKey: runtime.apiKey,
  authDomain: 'the-leaf-doctor.firebaseapp.com',
  projectId: 'the-leaf-doctor',
  appId: '1:851192928038:web:46d3ff03502e4b628d53e7'
};
export const appCheckSiteKey = runtime.appCheckSiteKey || '';
