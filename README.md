# WisprVibe for Windows

Separate codebase from the macOS app at `../Voice`. Same product, Windows-native paths only (no `process.platform` branches mixed with Mac).

## Prerequisites (on Windows)

- Node.js 22+
- CMake + Visual Studio Build Tools (for whisper.cpp)
- Git

## Bundle whisper.cpp

```powershell
git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git _whisper
cmake -S _whisper -B _whisper/build -DWHISPER_BUILD_SERVER=ON -DBUILD_SHARED_LIBS=ON
cmake --build _whisper/build --config Release --parallel
node scripts/bundle-whisper-win.mjs --prefix _whisper/build/bin/Release
```

## Development

```powershell
npm install
npm run dev
```

## Release build

```powershell
npm run build:win
```

Output: `release/WisprVibe-<version>-setup.exe`

## Upload to site

After building, upload to Cloudflare R2 (same bucket as Mac):

```powershell
npx wrangler r2 object put wisprvibe/WisprVibe-0.3.0-x64-setup.exe `
  --file release/WisprVibe-0.3.0-x64-setup.exe `
  --content-type application/octet-stream --remote
```

Site endpoint: `/download/win` (configured in the main `Voice/site` repo).

## Default hotkey

**Right Alt** (change in Settings → Shortcuts).

## Notes

- Paste uses PowerShell `SendKeys` + clipboard.
- Persistent `whisper-server` is used when **Keep model loaded** is on (Settings).
- Windows inference is CPU-based unless you bundle CUDA/Vulkan GGML backends.
