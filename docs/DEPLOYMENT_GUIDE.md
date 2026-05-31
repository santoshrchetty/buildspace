# Buildspace - Deployment Guide

## Platform Support Matrix

| Platform | Technology | Distribution | Offline | File System | Cloud Sync |
|----------|-----------|--------------|---------|-------------|------------|
| Web      | React + Vite | CDN/Hosting | ❌ | ❌ | ✅ |
| PWA      | React + Vite + SW | Browser Install | ✅ | ❌ | ✅ |
| Desktop  | React + Tauri | Installers | ✅ | ✅ | ✅ |

## 1. Web Deployment

### Build Configuration

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
  ],
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'three': ['three'],
          'react-vendor': ['react', 'react-dom'],
          'r3f': ['@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['three', '@react-three/fiber', '@react-three/drei'],
  },
});
```

### Build Script

```bash
#!/bin/bash
# scripts/build-web.sh

echo "Building Buildspace for Web..."

# Clean previous build
rm -rf dist

# Build
npm run build

# Optimize assets
npx vite-imagetools optimize dist/assets/**/*.{jpg,png}

# Generate sitemap
node scripts/generate-sitemap.js

echo "Web build complete! Output: dist/"
```

### Deployment (Vercel)

```json
// vercel.json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "framework": "vite",
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ],
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

### Deploy Command

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

## 2. PWA Deployment

### PWA Configuration

```typescript
// vite.config.ts (PWA additions)
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt', 'icons/*.png'],
      manifest: {
        name: 'Buildspace',
        short_name: 'Buildspace',
        description: '3D Design Tool for Students',
        theme_color: '#2196F3',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'landscape',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-72x72.png',
            sizes: '72x72',
            type: 'image/png',
          },
          {
            src: '/icons/icon-96x96.png',
            sizes: '96x96',
            type: 'image/png',
          },
          {
            src: '/icons/icon-128x128.png',
            sizes: '128x128',
            type: 'image/png',
          },
          {
            src: '/icons/icon-144x144.png',
            sizes: '144x144',
            type: 'image/png',
          },
          {
            src: '/icons/icon-152x152.png',
            sizes: '152x152',
            type: 'image/png',
          },
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-384x384.png',
            sizes: '384x384',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
        categories: ['education', 'productivity', 'graphics'],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
```

### Service Worker

```typescript
// src/sw.ts (custom service worker logic)
import { precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

// Precache all assets
precacheAndRoute(self.__WB_MANIFEST);

// Cache 3D models
registerRoute(
  ({ url }) => url.pathname.endsWith('.gltf') || url.pathname.endsWith('.glb'),
  new CacheFirst({
    cacheName: 'models-cache',
  })
);

// Cache textures
registerRoute(
  ({ url }) => url.pathname.match(/\.(jpg|jpeg|png|webp)$/),
  new CacheFirst({
    cacheName: 'textures-cache',
  })
);

// Network first for API calls
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'api-cache',
  })
);
```

### Build Script

```bash
#!/bin/bash
# scripts/build-pwa.sh

echo "Building Buildspace PWA..."

# Build with PWA plugin
npm run build

# Generate icons
npx pwa-asset-generator public/logo.svg public/icons \
  --background "#ffffff" \
  --padding "10%" \
  --type png

echo "PWA build complete! Output: dist/"
```

## 3. Desktop Deployment (Tauri)

### Tauri Configuration

```json
// src-tauri/tauri.conf.json
{
  "build": {
    "beforeDevCommand": "npm run dev",
    "beforeBuildCommand": "npm run build",
    "devPath": "http://localhost:5173",
    "distDir": "../dist",
    "withGlobalTauri": false
  },
  "package": {
    "productName": "Buildspace",
    "version": "1.0.0"
  },
  "tauri": {
    "allowlist": {
      "all": false,
      "fs": {
        "all": true,
        "scope": ["$APPDATA/omega-design-studio/*"]
      },
      "dialog": {
        "all": true
      },
      "window": {
        "all": true
      },
      "shell": {
        "open": true
      }
    },
    "bundle": {
      "active": true,
      "category": "Education",
      "copyright": "© 2024 Buildspace",
      "deb": {
        "depends": []
      },
      "externalBin": [],
      "icon": [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.icns",
        "icons/icon.ico"
      ],
      "identifier": "com.buildspace.app",
      "longDescription": "3D Design Tool for Students - Create, Learn, Design",
      "macOS": {
        "entitlements": null,
        "exceptionDomain": "",
        "frameworks": [],
        "providerShortName": null,
        "signingIdentity": null
      },
      "resources": [],
      "shortDescription": "3D Design Tool for Students",
      "targets": "all",
      "windows": {
        "certificateThumbprint": null,
        "digestAlgorithm": "sha256",
        "timestampUrl": ""
      }
    },
    "security": {
      "csp": null
    },
    "updater": {
      "active": true,
      "endpoints": [
        "https://releases.omega-design.studio/{{target}}/{{current_version}}"
      ],
      "dialog": true,
      "pubkey": "YOUR_PUBLIC_KEY_HERE"
    },
    "windows": [
      {
        "fullscreen": false,
        "height": 800,
        "resizable": true,
        "title": "Buildspace",
        "width": 1400,
        "minWidth": 1024,
        "minHeight": 768
      }
    ]
  }
}
```

### Rust Backend Commands

```rust
// src-tauri/src/commands/file.rs
use tauri::command;
use std::fs;
use std::path::PathBuf;

#[command]
pub fn save_project(id: String, content: String) -> Result<(), String> {
    let app_dir = get_app_data_dir()?;
    let projects_dir = app_dir.join("projects");
    fs::create_dir_all(&projects_dir).map_err(|e| e.to_string())?;
    
    let file_path = projects_dir.join(format!("{}.omega", id));
    fs::write(file_path, content).map_err(|e| e.to_string())?;
    
    Ok(())
}

#[command]
pub fn load_project(id: String) -> Result<String, String> {
    let app_dir = get_app_data_dir()?;
    let file_path = app_dir.join("projects").join(format!("{}.omega", id));
    
    fs::read_to_string(file_path).map_err(|e| e.to_string())
}

#[command]
pub fn list_projects() -> Result<Vec<ProjectMetadata>, String> {
    let app_dir = get_app_data_dir()?;
    let projects_dir = app_dir.join("projects");
    
    if !projects_dir.exists() {
        return Ok(vec![]);
    }
    
    let mut projects = vec![];
    
    for entry in fs::read_dir(projects_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        
        if path.extension().and_then(|s| s.to_str()) == Some("omega") {
            let metadata = fs::metadata(&path).map_err(|e| e.to_string())?;
            let name = path.file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Untitled")
                .to_string();
            
            projects.push(ProjectMetadata {
                id: name.clone(),
                name,
                size: metadata.len(),
                created_at: metadata.created()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0),
                updated_at: metadata.modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0),
            });
        }
    }
    
    Ok(projects)
}

#[derive(serde::Serialize)]
pub struct ProjectMetadata {
    id: String,
    name: String,
    size: u64,
    created_at: u64,
    updated_at: u64,
}

fn get_app_data_dir() -> Result<PathBuf, String> {
    tauri::api::path::app_data_dir(&tauri::Config::default())
        .ok_or_else(|| "Failed to get app data directory".to_string())
}
```

```rust
// src-tauri/src/main.rs
#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod commands;

use commands::file::{save_project, load_project, list_projects, delete_project};
use commands::system::{get_storage_info};

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            save_project,
            load_project,
            list_projects,
            delete_project,
            get_storage_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

### Build Scripts

```bash
#!/bin/bash
# scripts/build-desktop.sh

echo "Building Buildspace Desktop..."

# Install Tauri CLI if not present
if ! command -v cargo-tauri &> /dev/null; then
    cargo install tauri-cli
fi

# Build for current platform
cargo tauri build

echo "Desktop build complete!"
echo "Windows: src-tauri/target/release/bundle/msi/"
echo "macOS: src-tauri/target/release/bundle/dmg/"
echo "Linux: src-tauri/target/release/bundle/deb/"
```

### Platform-Specific Builds

```bash
# Windows
cargo tauri build --target x86_64-pc-windows-msvc

# macOS (Intel)
cargo tauri build --target x86_64-apple-darwin

# macOS (Apple Silicon)
cargo tauri build --target aarch64-apple-darwin

# Linux
cargo tauri build --target x86_64-unknown-linux-gnu
```

## 4. CI/CD Pipeline (GitHub Actions)

```yaml
# .github/workflows/deploy.yml
name: Deploy Buildspace

on:
  push:
    branches: [main]
    tags: ['v*']
  pull_request:
    branches: [main]

jobs:
  # Web & PWA Build
  web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build Web
        run: npm run build
      
      - name: Deploy to Vercel
        if: github.ref == 'refs/heads/main'
        uses: amondnet/vercel-action@v20
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          vercel-args: '--prod'

  # Desktop Build (Windows)
  desktop-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '20'
      
      - name: Setup Rust
        uses: actions-rs/toolchain@v1
        with:
          toolchain: stable
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build Desktop
        run: npm run tauri build
      
      - name: Upload Installer
        uses: actions/upload-artifact@v3
        with:
          name: buildspace-windows
          path: src-tauri/target/release/bundle/msi/*.msi

  # Desktop Build (macOS)
  desktop-macos:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '20'
      
      - name: Setup Rust
        uses: actions-rs/toolchain@v1
        with:
          toolchain: stable
      
      - name: Install dependencies
        run: npm ci
      
      - name: Build Desktop
        run: npm run tauri build
      
      - name: Upload Installer
        uses: actions/upload-artifact@v3
        with:
          name: buildspace-macos
          path: src-tauri/target/release/bundle/dmg/*.dmg

  # Desktop Build (Linux)
  desktop-linux:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '20'
      
      - name: Setup Rust
        uses: actions-rs/toolchain@v1
        with:
          toolchain: stable
      
      - name: Install dependencies
        run: |
          sudo apt-get update
          sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.0-dev libappindicator3-dev librsvg2-dev patchelf
          npm ci
      
      - name: Build Desktop
        run: npm run tauri build
      
      - name: Upload Installer
        uses: actions/upload-artifact@v3
        with:
          name: buildspace-linux
          path: |
            src-tauri/target/release/bundle/deb/*.deb
            src-tauri/target/release/bundle/appimage/*.AppImage
```

## 5. Distribution Channels

### Web
- **Primary**: https://buildspace.app
- **CDN**: Cloudflare/Vercel Edge Network
- **Analytics**: Google Analytics / Plausible

### PWA
- **Installation**: Direct from website
- **Updates**: Automatic via service worker
- **Offline**: Full offline support

### Desktop

#### Windows
- **Microsoft Store**: Submit via Partner Center
- **Direct Download**: GitHub Releases
- **Auto-updates**: Tauri updater

#### macOS
- **App Store**: Submit via App Store Connect
- **Direct Download**: GitHub Releases
- **Notarization**: Required for macOS 10.15+

#### Linux
- **Snap Store**: `snap install buildspace`
- **Flathub**: `flatpak install buildspace`
- **AppImage**: Direct download
- **Debian/Ubuntu**: `.deb` package

## 6. Release Process

### Version Numbering
- **Format**: MAJOR.MINOR.PATCH (e.g., 1.2.3)
- **Major**: Breaking changes, new modes
- **Minor**: New features, tools
- **Patch**: Bug fixes, performance

### Release Checklist

```bash
# 1. Update version
npm version minor  # or major/patch

# 2. Update changelog
echo "## v1.2.0 - 2024-01-15" >> CHANGELOG.md
echo "### Added" >> CHANGELOG.md
echo "- New fillet tool" >> CHANGELOG.md

# 3. Commit and tag
git add .
git commit -m "Release v1.2.0"
git tag v1.2.0

# 4. Push
git push origin main --tags

# 5. CI/CD will automatically build and deploy
```

## 7. Monitoring & Analytics

### Performance Monitoring
```typescript
// src/services/analytics/PerformanceMonitor.ts
export class PerformanceMonitor {
  trackPageLoad() {
    if (window.performance) {
      const perfData = window.performance.timing;
      const pageLoadTime = perfData.loadEventEnd - perfData.navigationStart;
      
      // Send to analytics
      this.track('page_load', { duration: pageLoadTime });
    }
  }

  trackToolUsage(toolId: string, duration: number) {
    this.track('tool_usage', { tool: toolId, duration });
  }

  trackError(error: Error) {
    this.track('error', {
      message: error.message,
      stack: error.stack,
    });
  }

  private track(event: string, data: any) {
    // Send to your analytics service
    console.log('Analytics:', event, data);
  }
}
```

## 8. Success Metrics

### Technical Metrics
- **Load Time**: < 3s on 4G
- **FPS**: 30+ on target hardware
- **Bundle Size**: < 5MB initial load
- **Lighthouse Score**: 90+ on all metrics

### User Metrics
- **DAU/MAU**: Daily/Monthly Active Users
- **Session Duration**: Average time in app
- **Tool Usage**: Most/least used tools
- **Error Rate**: < 1% of sessions

### Business Metrics
- **Installations**: Total installs (PWA + Desktop)
- **Retention**: 7-day, 30-day retention
- **Conversion**: Free to paid (future)
- **NPS**: Net Promoter Score

## 9. Support & Documentation

### User Documentation
- **Getting Started**: https://docs.omega-design.studio/getting-started
- **Tutorials**: Video tutorials per mode
- **FAQ**: Common questions
- **Keyboard Shortcuts**: Printable reference

### Developer Documentation
- **API Reference**: https://docs.omega-design.studio/api
- **Architecture**: System design docs
- **Contributing**: Contribution guidelines
- **Changelog**: Version history

## 10. Next Steps

1. ✅ Set up CI/CD pipeline
2. ✅ Configure deployment targets
3. ⏳ Beta testing with schools
4. ⏳ Performance optimization
5. ⏳ Documentation completion
6. ⏳ Public launch

---

**Questions or issues?** Contact: dev@buildspace.app
