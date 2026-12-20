#!/usr/bin/env bash
# Trägt die iOS-Berechtigungstexte für Kamera und Fotos in die Info.plist ein.
# Einmal nach `npx cap add ios` ausführen (nur macOS).
set -euo pipefail
PLIST="ios/App/App/Info.plist"
[ -f "$PLIST" ] || { echo "Info.plist nicht gefunden – zuerst 'npx cap add ios' ausführen."; exit 1; }

set_key() {
  /usr/libexec/PlistBuddy -c "Set :$1 $2" "$PLIST" 2>/dev/null \
    || /usr/libexec/PlistBuddy -c "Add :$1 string $2" "$PLIST"
}

set_key NSCameraUsageDescription "Mealtrack nutzt die Kamera, um deine Mahlzeiten zu fotografieren und ihre Nährwerte zu schätzen."
set_key NSPhotoLibraryUsageDescription "Mealtrack greift auf deine Fotos zu, damit du ein Bild deiner Mahlzeit auswählen kannst."
set_key NSPhotoLibraryAddUsageDescription "Mealtrack kann Fotos deiner Mahlzeiten in deiner Mediathek sichern."
echo "Berechtigungstexte gesetzt."
