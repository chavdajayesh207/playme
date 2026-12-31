#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SDK_DIR="${ANDROID_HOME:-$HOME/Android/Sdk}"
BUILD_TOOLS="$SDK_DIR/build-tools/36.1.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-36.1/android.jar"
NATIVE_DIR="$ROOT_DIR/mobile-apk/native"
WORK_DIR="$ROOT_DIR/mobile-apk/.build-apk"
OUT_DIR="$ROOT_DIR/mobile/builds"
OUT_APK="$OUT_DIR/PlayMe.apk"
KEYSTORE="$ROOT_DIR/mobile-apk/playme-release.keystore"

mkdir -p "$OUT_DIR" "$NATIVE_DIR/res/mipmap-mdpi" "$NATIVE_DIR/res/mipmap-hdpi" "$NATIVE_DIR/res/mipmap-xhdpi" "$NATIVE_DIR/res/mipmap-xxhdpi" "$NATIVE_DIR/res/mipmap-xxxhdpi"
rm -rf "$WORK_DIR"
mkdir -p "$WORK_DIR/compiled" "$WORK_DIR/gen" "$WORK_DIR/classes" "$WORK_DIR/dex"

# Copy crisp PlayMe icons
cp "$ROOT_DIR/build/icons/48x48.png" "$NATIVE_DIR/res/mipmap-mdpi/ic_launcher.png"
cp "$ROOT_DIR/build/icons/64x64.png" "$NATIVE_DIR/res/mipmap-hdpi/ic_launcher.png"
cp "$ROOT_DIR/build/icons/128x128.png" "$NATIVE_DIR/res/mipmap-xhdpi/ic_launcher.png"
cp "$ROOT_DIR/build/icons/256x256.png" "$NATIVE_DIR/res/mipmap-xxhdpi/ic_launcher.png"
cp "$ROOT_DIR/build/icons/512x512.png" "$NATIVE_DIR/res/mipmap-xxxhdpi/ic_launcher.png"

echo "[1/6] Compiling resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$NATIVE_DIR/res" -o "$WORK_DIR/compiled/res.zip"

echo "[2/6] Linking resources and manifest..."
"$BUILD_TOOLS/aapt2" link \
  -o "$WORK_DIR/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$NATIVE_DIR/AndroidManifest.xml" \
  --java "$WORK_DIR/gen" \
  --auto-add-overlay \
  "$WORK_DIR/compiled/res.zip"

echo "[3/6] Compiling Java sources..."
javac --release 11 -classpath "$PLATFORM_JAR" -d "$WORK_DIR/classes" \
  "$NATIVE_DIR/src/com/playme/app/MainActivity.java" \
  "$WORK_DIR/gen/com/playme/app/R.java"

echo "[4/6] Converting bytecode to DEX with d8..."
mapfile -t CLASS_FILES < <(find "$WORK_DIR/classes" -name "*.class")
"$BUILD_TOOLS/d8" --lib "$PLATFORM_JAR" --output "$WORK_DIR/dex" "${CLASS_FILES[@]}"

echo "[5/6] Packaging & zipaligning APK..."
cp "$WORK_DIR/base.apk" "$WORK_DIR/unsigned.apk"
(cd "$WORK_DIR/dex" && zip -q -j "$WORK_DIR/unsigned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f 4 "$WORK_DIR/unsigned.apk" "$WORK_DIR/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "Generating persistent PlayMe signing keystore..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias playme \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass playme2027 -keypass playme2027 \
    -dname "CN=PlayMe, OU=App, O=PlayMe, L=City, S=State, C=US" >/dev/null 2>&1
fi

echo "[6/6] Signing APK with apksigner..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias playme \
  --ks-pass pass:playme2027 \
  --key-pass pass:playme2027 \
  --out "$OUT_APK" \
  "$WORK_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify "$OUT_APK"
rm -rf "$WORK_DIR"
ls -lh "$OUT_APK"
echo "DONE: Signed PlayMe APK built at $OUT_APK"
