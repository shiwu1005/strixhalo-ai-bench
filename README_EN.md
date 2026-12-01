# Strix Halo Local AI Benchmarks — Ryzen AI Max+ 395 / Radeon 8060S / 96 GB UMA

Measured on: **Windows 11 · ROCm torch 2.12.0+rocm7.14.0 · ComfyUI 0.44.0 · qwenox 0.1.5**

Everything here was measured on the machine described below. Scripts live in `scripts/`,
raw numbers in `data/`. Anything not measured is marked as such — nothing is copied from
other people's posts.

> 中文版见 [README.md](README.md)。

---

## Hardware / OS

| Item | Value |
|---|---|
| SoC | Ryzen AI Max+ 395 (16C/32T) with Radeon 8060S (40 CU, gfx1151) |
| Memory | 128 GB LPDDR5X-8000 (8×16 GB), ~256 GB/s class |
| VRAM split | BIOS UMA = **96 GiB** → Windows sees only **31.6 GB** RAM |
| Pagefile | **131072 MB fixed** (commit limit 159.6 GB; without this, LLM + image gen OOMs) |
| GPU stack | torch 2.12.0+rocm7.14.0 (ComfyUI venv, Python 3.13) |
| Image gen | ComfyUI 0.44.0 |
| LLM engine | qwenox 0.1.5 (hgn v2 weights, Halogen family) |

---

## 1. LLM: qwen3.8-flash-next @ 262k context (qwenox)

Weights: hgn v2 (62.1 GiB resident + 47.7 GiB PLE n-gram streamed from disk), CVEC refusal
control vector enabled. Engine allocates `device 78.83 GiB`, HIP free 27.96 GiB.

### Decode speed is dominated by MTP speculative-acceptance rate

| Task type | accept rate | decode |
|---|---|---|
| Counting 1→300 | 99.7% | **78.4 tok/s** |
| Repeat a sentence 40× | 98.3% | **78.6 tok/s** |
| Python code (100 lines) | 94.6% | **68.0 tok/s** |
| Chinese creative prose | 55.2% | **35.1 tok/s** |

> The vendor figure (58.5 tok/s) matches "predictable output" workloads. Creative writing
> lands at 35 tok/s — a 2.2× spread explained entirely by accept rate.

### Prefill

| Prompt size | prefill |
|---|---|
| ~4k tokens | 1322 tok/s |
| ~24k tokens | 1368 tok/s |
| ~14k tokens (64k ctx) | 1413 tok/s |

### Context size: 64k vs 262k

| | 64k | 262k |
|---|---|---|
| arena VRAM | 69.45 GiB | 78.83 GiB |
| decode (same task) | 35.8 tok/s | 35.1 tok/s |
| prefill 4k / 24k | 1413 / 1413 tok/s | 1322 / 1368 tok/s |
| HIP free | 37.69 GiB | 27.96 GiB |

### Optimizations that did **not** help

- **Windows power plan** (Balanced vs Ultimate Performance): 6.0 vs 6.2 s per 1024² SDXL run,
  i.e. noise. The APU hits a 58–75 W power wall; the Windows plan does not move it.
- **MTP gamma** 2 / 8 / adaptive: 38.7 / 40.5 / 37.5 tok/s — within ±8% noise.

Cold start: 25–35 s to load 62 GiB of weights (warm page cache).

---

## 2. Image generation (ComfyUI 0.44, ROCm)

Conditions: LLM engine running (coexistence), 1024×1024 baseline.

| Model | steps | 1024² | 1536² | 2048² |
|---|---|---|---|---|
| **SDXL-Lightning** (DreamShaperXL) | 4–6 | **12.2–19.2 s** | 43.6–60.8 s | 70.5–75.2 s (subject duplication) |
| **krea2** (int8-convrot turbo) | 8 | 49.6–55.8 s | 113.0 s | 333 s (LLM engine must stop) |
| **Qwen-Image-2.1** (Omni-UC fp8) | 8 | 55.7 s | n/a | n/a |
| Qwen-Image-2.1 | 20 | 141.2 s | n/a | n/a |

Practical findings:

- **Native SDXL at 2048² extrapolates**: prompt asked for one fox, got three. 2048×1152 is fine (24.8 s).
- krea2 coexists with the 262k LLM engine at 1024²; at 2048² it fails (VRAM) — stop the engine first.
- Small + upscale beats native high-res by an order of magnitude:
  SDXL 512 → UltraSharp 4× → 2048² in **16–19 s**.

### Upscaler comparison (same 512 base → 2048)

| Model | time | sharpness (Laplacian var) | HF energy | verdict |
|---|---|---|---|---|
| **4x-UltraSharp** | **12.4 s** | **185.3** | 2.794 | sharpest, closest to native |
| RealESRGAN_x4 | 14.6 s | 155.8 | 2.580 | slightly softer |
| 4x_foolhardy_Remacri | 11.7 s | 25.7 | 1.358 | over-smoothed, fur detail gone |

Composition correlation to the 512 base: all three ≈ 0.998–1.000 (same composition).
A direct 2048² generation correlates only 0.427 — it is a *different image* (same seed,
different resolution changes the whole sampling trajectory).

---

## 3. Speech

| Item | Time |
|---|---|
| Breeze TTS (breeze-tts-2 q4_k, Vulkan) | **1.2–3.9 s** for ~5 s of speech (115–368 KB wav) |
| faster-whisper ASR | not measured |

---

## 4. Digital human (MuseTalk v1.5)

Same photoreal portrait, same 2 s audio, 512×512 input.

| Backend | run 1 | run 2 (warm) |
|---|---|---|
| CPU (torch 2.0.1+cpu, py3.10) | 116.4 s | **111.2 s** |
| **DirectML (torch 2.4.1 + torch-directml 0.2.5)** | 92.3 s | **76.7 s** (≈1.45×) |

Full 7.84 s audio:

| Backend | Time |
|---|---|
| CPU | **366.5 s** (≈47× realtime) |
| DirectML | ❌ crashes on a 768 image: `RuntimeError` in `torch._C._nn.silu` (unsupported op) |

Conclusions:

- MuseTalk works on 256×256 mouth patches with batch 8 — the GPU is starved, so DirectML
  buys only ~1.45×. This matches the official RTX 3050 Ti laptop number (~5 min for 8 s),
  which is basically our CPU number.
- DirectML op coverage is incomplete (`silu` missing) → **not recommended** as a MuseTalk backend.
- Anime characters: face detection works (S3FD bbox 186×206) but MuseTalk is trained on real
  faces (HDTF), so lip motion follows human logic — not usable for anime. Use Live2D/VRM.

### Why the mouth looked blurry (measured)

MuseTalk generates a 256×256 mouth patch and pastes it back at the original resolution:

| Input | face bbox | 256/bbox | Result |
|---|---|---|---|
| 768×768 close-up | 469×550 | 0.47 (2.1× upscale) | blurry mouth |
| 512×512 half-body | 186×206 | 1.24 (downscale) | sharp |

→ Keep the face **200–260 px** wide in frame. Do not use head shots.

---

## 5. Gotchas (Windows + ROCm + legacy deps)

1. **Pagefile must be fixed and large** (131072 MB). The qwenox engine commits ~77 GB and
   ComfyUI another ~20 GB; a lazily growing pagefile leads to OOM kills.
2. On APUs the 96 GB device arena counts as **process commit**, not as "VRAM" — Task Manager
   shows commit.
3. **hf-mirror drops large files** (code 000) → use huggingface.co with a proxy; the `hf` CLI
   deadlocks on the mirror.
4. **aria2 `-x16` errors out immediately**; `-x8` is stable at 20–23 MiB/s.
5. **mmcv is ABI-locked to the torch version**: torch 2.0.1 wheels fail with `DLL load failed`
   on torch 2.4.1; the OpenMMLab wheel index was unreachable from here, so MuseTalk's mmpose
   dependency was replaced with face_alignment 68-point landmarks, removing mmcv entirely.
6. **`torch.load(map_location=<device>)` crashes on DirectML**
   (`'>=' not supported between torch.device and int`) → use `map_location="cpu"` and `.to(device)`.
7. **`torch.compile` fails on Windows** with path-escaping errors → set `TORCHDYNAMO_DISABLE=1`.
8. **ComfyUI results are cached** (0.5 s re-run) and **qwenox caches prefixes** (0.17 s) —
   when benchmarking you must vary the seed, or put the random part at the *front* of the prompt.

---

## Reproduce

```powershell
# BIOS: UMA 96 GB. Pagefile: 131072-131072 (fixed)
# ComfyUI (bundled ROCm torch)
python main.py --listen 127.0.0.1 --port 8188
# qwenox
F:\AI-Tools\qwenox-0.1.5-win64\build\qwenox-win.exe
# then start the engine
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8731/admin/engine/start

node scripts/bench-llm-decode.js     # decode / accept rate
node scripts/bench-llm-prefill.js    # prefill
node scripts/bench-llm-by-task.js    # decode by task type
node scripts/bench-image-models.js   # SDXL / krea2 / Qwen-Image sweep
node scripts/bench-upscalers.js      # upscaler timing
powershell -File scripts/bench-musetalk.ps1
```

Scripts read authoritative numbers from the engine/ComfyUI logs
(`decode eval`, `prompt eval`, `Prompt executed`) instead of guessing from wall clock.

---

## License

MIT for the data and scripts. Model weights keep their own licenses
(FLUX family = FLUX Kommunity License, etc.).