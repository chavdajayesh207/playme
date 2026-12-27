#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APPIMAGE_SRC="${PROJECT_DIR}/release/PlayMe-x86_64.AppImage"
INSTALL_DIR="${HOME}/Applications"
APPIMAGE_DST="${INSTALL_DIR}/PlayMe-x86_64.AppImage"
ICON_BASE="${HOME}/.local/share/icons/hicolor"
APPS_DIR="${HOME}/.local/share/applications"
DESKTOP_DIR="${HOME}/Desktop"
CONFIG_DIR="${HOME}/.config/PlayMe"

if [[ ! -f "${APPIMAGE_SRC}" ]]; then
  echo "Error: AppImage not found at ${APPIMAGE_SRC}. Run 'npm run dist:appimage' first." >&2
  exit 1
fi

# 1. Install AppImage to ~/Applications
mkdir -p "${INSTALL_DIR}"
cp -f "${APPIMAGE_SRC}" "${APPIMAGE_DST}"
chmod +x "${APPIMAGE_DST}"

# 2. Install multi-size PNG icons + scalable SVG into hicolor theme
for size in 16 32 48 64 128 256 512; do
  mkdir -p "${ICON_BASE}/${size}x${size}/apps"
  cp -f "${PROJECT_DIR}/build/icons/${size}x${size}.png" "${ICON_BASE}/${size}x${size}/apps/playme.png"
done
mkdir -p "${ICON_BASE}/scalable/apps"
cp -f "${PROJECT_DIR}/build/icon.svg" "${ICON_BASE}/scalable/apps/playme.svg"

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICON_BASE}" >/dev/null 2>&1 || true
fi

# 3. Create .desktop entry in application menu and on Desktop
mkdir -p "${APPS_DIR}"
DESKTOP_CONTENT="[Desktop Entry]
Type=Application
Name=PlayMe
GenericName=Music Player
Comment=Immersive music streaming, podcasts, and real-time visualizers
Exec=${APPIMAGE_DST} %U
Icon=playme
Terminal=false
Categories=AudioVideo;Audio;Music;Player;
StartupNotify=true
StartupWMClass=PlayMe
Keywords=music;audio;player;streaming;playme;
"

printf "%s" "${DESKTOP_CONTENT}" > "${APPS_DIR}/playme.desktop"
chmod +x "${APPS_DIR}/playme.desktop"

if [[ -d "${DESKTOP_DIR}" ]]; then
  printf "%s" "${DESKTOP_CONTENT}" > "${DESKTOP_DIR}/PlayMe.desktop"
  chmod +x "${DESKTOP_DIR}/PlayMe.desktop"
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APPS_DIR}" >/dev/null 2>&1 || true
fi

if command -v desktop-file-validate >/dev/null 2>&1; then
  desktop-file-validate "${APPS_DIR}/playme.desktop" || true
fi

# 4. Seed user config dir with .env and existing local data (never overwrite existing)
mkdir -p "${CONFIG_DIR}/server_data"
if [[ -f "${PROJECT_DIR}/.env" && ! -f "${CONFIG_DIR}/.env" ]]; then
  cp "${PROJECT_DIR}/.env" "${CONFIG_DIR}/.env"
  chmod 600 "${CONFIG_DIR}/.env"
fi

if [[ -d "${PROJECT_DIR}/server_data" ]]; then
  for f in home_cache.json api_cache.json lyrics_flags.json search_limits.json tracks.json users.json; do
    if [[ -f "${PROJECT_DIR}/server_data/${f}" && ! -f "${CONFIG_DIR}/server_data/${f}" ]]; then
      cp "${PROJECT_DIR}/server_data/${f}" "${CONFIG_DIR}/server_data/${f}"
    fi
  done
fi

echo "Installed PlayMe AppImage: ${APPIMAGE_DST}"
echo "Installed launcher entry:  ${APPS_DIR}/playme.desktop"
echo "Installed desktop icon:    ${DESKTOP_DIR}/PlayMe.desktop"
echo "User data directory:       ${CONFIG_DIR}"
