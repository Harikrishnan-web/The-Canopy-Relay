import test from 'node:test';
import assert from 'node:assert/strict';
import {setupCamera} from '../assets/camera.js';

function frame() {
  const data = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const noise=(x*7+y*3)%15-7;
      let color = y < 75 ? [42, 157, 51] : [90+noise, 62+noise, 43+noise];
      if ((x - 50) ** 2 + (y - 38) ** 2 < 100) color = [218, 48, 28];
      data.set([...color, 255], (y * 100 + x) * 4);
    }
  }
  return {width: 100, height: 100, data};
}

function camera(t, acquire) {
  const fields = Array.from({length: 6}, () => ({}));
  const video = {readyState: 2, videoWidth: 100, videoHeight: 100, async play() {}};
  const controls = {video, '.viewfinder': {querySelectorAll: () => fields}};
  const find = selector => controls[selector] ??= {};
  const track = {stop: t.mock.fn()};
  const stream = {getTracks: () => [track], getVideoTracks: () => [track]};
  const context = {drawImage() {}, getImageData: frame};
  const globals = {
    Worker: class {
      postMessage(){
        this.onmessage({data:{scores:{sapling:.31,growing:.34,fruiting:.46,keyboard:.25,other:.33}}});
      }
      terminate(){}
    },
    window: Object.assign(new EventTarget(), {isSecureContext: true}),
    document: Object.assign(new EventTarget(), {createElement: () => ({getContext: () => context})}),
    navigator: {mediaDevices: {getUserMedia: acquire ?? (async () => stream)}}
  };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  const review = t.mock.fn();
  const {stop} = setupCamera({querySelector: find}, review);
  t.after(stop);
  return {find, fields, video, track, stream, review, stop};
}

test('live readings wait for review and release the camera when accepted', async t => {
  const {find, fields, video, track, review} = camera(t);
  await find('[data-open]').onclick();
  assert.equal(review.mock.callCount(), 0);
  assert.equal(find('[data-accept]').disabled, false);
  const preview = fields.map(field => field.textContent);
  await find('[data-accept]').onclick();
  const [reading] = review.mock.calls[0].arguments;
  assert.equal(reading.stage, 'fruiting');
  assert.equal(reading.count, 1);
  assert.ok(Number.isInteger(reading.health) && Number.isInteger(reading.moisture));
  assert.ok(reading.disease.length);
  assert.deepEqual(preview, [reading.stage, reading.health + '%', reading.moisture + '%', '1', '—', reading.disease]);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(find('[data-accept]').disabled, true);
});

test('cancelling a pending camera request closes a late stream without reviewing it', async t => {
  let grant;
  const pending = new Promise(resolve => { grant = resolve; });
  const {find, stop, stream, video, track, review} = camera(t, () => pending);
  const opening = find('[data-open]').onclick();
  stop();
  grant(stream);
  await opening;
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(review.mock.callCount(), 0);
});

test('denying permission offers native capture and file selection', async t => {
  const {find} = camera(t, async () => { throw new DOMException('Denied', 'NotAllowedError'); });
  await find('[data-open]').onclick();
  assert.equal(find('[data-take]').hidden, false);
  assert.match(find('.scan-feedback').textContent, /permission/i);
  for (const [button, picker] of [['take','native'], ['upload','file']]) {
    const input = find('[data-' + picker + ']');
    input.click = t.mock.fn();
    find('[data-' + button + ']').onclick();
    assert.equal(input.click.mock.callCount(), 1);
  }
});
test('wide live mode captures on demand and stops video after row analysis',async t=>{
  const {find,review,track}=camera(t);
  find('[data-mode]').value='row';
  find('[data-mode]').onchange();
  await find('[data-open]').onclick();
  assert.equal(find('[data-accept]').textContent,'Scan this row');
  await find('[data-accept]').onclick();
  assert.equal(review.mock.calls[0].arguments[1].length,1);
  assert.equal(track.stop.mock.callCount(),1);
});
