"""Build a standalone image encoder and a small fixed bank of text embeddings."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import tempfile

import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer

BASE = ('https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/'
        'resolve/9463a9c508a344c837ffefe9d724f3827bf2dc79/')
WEB = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/'
out = Path(sys.argv[1]) / 'scanner'
out.mkdir(exist_ok=True)
prompts = json.loads(Path(__file__).with_name('prompts.json').read_text())


def download(url, dest, sha):
    if not dest.exists():
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '180',
                        url, '-o', str(dest)], check=True)
    if hashlib.sha256(dest.read_bytes()).hexdigest() != sha:
        raise ValueError(f'Unexpected content for {dest.name}')


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    model = folder / 'model_quantized.onnx'
    vocab = folder / 'tokenizer.json'
    download(BASE+'onnx/model_quantized.onnx', model,
             '10921310ddef06557ec1598d1260470a0a4db53f70ffe0deb60b946dcad6d27a')
    download(BASE+'tokenizer.json', vocab,
             '6d9109cc838977f3ca94a379eec36aecc7c807e1785cd729660ca2fc0171fb35')
    onnx.utils.extract_model(str(model), str(out / 'vision.onnx'), ['pixel_values'], ['image_embeds'])
    tokenizer = Tokenizer.from_file(str(vocab))
    tokenizer.enable_padding(length=77)
    tokens = tokenizer.encode_batch([s for group in prompts.values() for s in group])
    session = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])
    embeddings = session.run(['text_embeds'], {
        'input_ids': np.asarray([t.ids for t in tokens], dtype=np.int64),
        'attention_mask': np.asarray([t.attention_mask for t in tokens], dtype=np.int64),
        'pixel_values': np.zeros((1, 3, 224, 224), dtype=np.float32),
    })[0]
    labels = [k for k, group in prompts.items() for _ in group]
    (out / 'labels.json').write_text(json.dumps(labels))
    embeddings.astype('<f4').tofile(out / 'prompts.bin')

for filename, sha in {
    'ort.wasm.min.mjs': 'f53ed4792e758e7232f779d479eb8931b97ff3ab2e3b9a33ee00d1251ffdaad6',
    'ort-wasm-simd-threaded.mjs': '745eb7c0ce6f18a6aa521971b2877babc7ffb27eecb58ab3bc6e5ef4692672e8',
    'ort-wasm-simd-threaded.wasm': '207d02be4591c156b0a98f024f3d58005b5b04c92274d759fb390338c63559ea',
}.items():
    download(WEB+filename, out / filename, sha)
download('https://raw.githubusercontent.com/microsoft/Cream/main/LICENSE', out / 'TinyCLIP-LICENSE.txt',
         '4ecaa5a5bc48d91c899216ba3ab8d9fccbb543e106b75f5792e455631d599ae5')
download('https://raw.githubusercontent.com/microsoft/onnxruntime/v1.20.1/LICENSE', out / 'ONNX-LICENSE.txt',
         '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c')
