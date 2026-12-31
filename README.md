# RailNet

![RailNet-Logo](brand/railnet.png)

RailNet misst, wie gut das Internet auf Zugfahrten funktioniert. Auf der Karte siehst du, wo ÖBB-WLAN oder der Handy-Hotspot stabil waren, wo es Ausfälle gab und welche Abschnitte bei früheren Fahrten aufgefallen sind. Der Schwerpunkt liegt auf dem österreichischen Bahnnetz.

## Was die Vorschau kann

- **Live-Karte und Fahrtaufzeichnung.** Position vom gekoppelten Android-Handy über WLAN oder Bluetooth. Im ÖBB-WLAN kann RailNet die Bordposition und, sofern verfügbar, die Zuggeschwindigkeit abrufen. Die gewählte Standortquelle ist unabhängig vom gemessenen Internetzugang.
- **Vergleich entlang der Strecke.** Kurze HTTPS- und Durchsatztests mit einstellbarem Datenbudget. Das lokale Archiv enthält die Rohwerte. Die Qualitätskarte lässt sich nach Internetquelle filtern, bei Hotspots zusätzlich nach SIM-Anbieter, besuchtem Netz und Handymodell.
- **Vorausschau.** Eine gespeicherte Referenzstrecke ermöglicht Warnungen vor bekannten schwachen Abschnitten. Datenlücken und geänderte Netzbedingungen begrenzen die Aussagekraft.
- **Fahrtarchiv.** Verlauf und Einzelmessungen ansehen, Ausschnitte speichern sowie als JSONL oder GPX exportieren.
- **Notebook-Schutz.** Fernalarm vom gekoppelten Handy und konfigurierbare Reaktionen auf Stromverlust oder das Trennen eines USB-Geräts. Bei geschlossenem Deckel kann der Mac einschlafen.

RailNet ist ein unabhängiges Projekt für Menschen, die im Zug arbeiten. Der Community-Pilot startet mit Einladungen. Die Viewer-Funktionen brauchen keine Einladung. [Mitmachen und Fehler melden](CONTRIBUTING.md) · [Daten und Datenschutz](PRIVACY.md)

## Projektstruktur

| Ordner | Inhalt |
| --- | --- |
| [desktop](desktop/) | Electron-App, Karte und Auswertung, Swift-Helfer für Bluetooth und Alarm, macOS-Modul für WLAN |
| [android](android/) | Java-Begleitapp für Position, Kopplung und Fernsteuerung |
| [server](server/) | Lokaler Python-Prototyp zur Aggregation freiwilliger Beiträge |
| [brand](brand/) | Logo und Projektgrafiken |

## Lokal entwickeln

### macOS

Voraussetzungen sind ein Mac mit Apple Silicon, macOS ab 13, Xcode Command Line Tools und Node.js 22 mit npm. Die nativen Komponenten werden aus dem Quellcode gebaut. Das Beispiel nimmt an, dass die Node-Header neben der lokalen Node-Installation liegen.

```sh
cd desktop
npm ci
npm test

mkdir -p native/bin
swiftc -target arm64-apple-macosx13.0 native/RailNetBridge.swift \
  -o native/bin/railnet-bridge \
  -framework CoreBluetooth -framework AppKit -framework CoreAudio -framework IOKit
NODE_INCLUDE_DIR="$(dirname "$(command -v node)")/../include/node"
clang -arch arm64 -mmacosx-version-min=13.0 -fobjc-arc -shared \
  -undefined dynamic_lookup -I "$NODE_INCLUDE_DIR" native/WifiPermission.m \
  -o native/bin/wifi-permission.node \
  -framework AppKit -framework CoreLocation -framework CoreWLAN

npm start
```

Der integrierte Entwicklungsstart verwendet das lokale RailNet-Profil. Für separate Testdaten lässt sich `RAILPOSITION_DATA_DIR` auf einen eigenen Ordner setzen. Für eine App zum lokalen Testen gibt `npm run package` den Pfad des Builds aus. Die lokale Veröffentlichung über `publish:local` setzt die ursprüngliche Codex-Verzeichnisstruktur voraus.

### Android

Die Handy-App ist für Android 10 oder neuer verfügbar. [RailNet-Pilot-APK herunterladen](https://github.com/haemse/railnet/releases/download/android-v0.10.1/RailNet-Android.apk). Öffne die Datei auf dem Handy und bestätige die Installation. Falls Android danach fragt, erlaube die Installation aus der App, mit der du die Datei öffnest. Beim Wechsel von einer lokal gebauten Debug-Version zur Pilot-APK ist eine Neuinstallation mit anschließender Kopplung erforderlich.

Du kannst eine Debug-APK auch selbst bauen.

Mit JDK 17, Gradle 8.13 und Android SDK 35. Android Studio kann den Ordner `android/` als Projekt öffnen. Für die Kommandozeile muss das SDK lokal konfiguriert sein.

```sh
cd android
gradle :app:assembleDebug
```

Die Debug-APK liegt unter `app/build/outputs/apk/debug/`. Auf dem Mac **Neues Handy koppeln** auswählen und den QR-Code mit RailNet auf Android scannen. Für die erste Kopplung eignet sich der Handy-Hotspot.

### Community-Server

Der Cloudflare Worker unter [server/worker](server/worker/) nimmt Beiträge per Einladung an und liefert regionale Qualitätswerte aus D1. Der [Pilot-Leitfaden](server/worker/README.md) beschreibt lokalen Start, Bereitstellung und Einladungen. Der Python-Prototyp ist weiterhin im Ordner [server](server/).

## Daten und Karten

Der erste Start erklärt die Modi und die Datenfreigabe. Beim Mitmachen gehören genaue Messpositionen zum Beitrag. Handymodell und Mobilfunknetz sind vorausgewählt und lassen sich einzeln abwählen. Im Modus **Nur ansehen** lädt RailNet keine eigenen Messpunkte hoch. Die Community-Karte zeigt Zusammenfassungen ab drei Installationen je Rasterfeld, Quelle und Netz. [Details zu Daten und Löschung](PRIVACY.md)

Die mitgelieferten OpenCellID-Datensätze enthalten geschätzte Positionen von Funkzellen. Herkunft, Lizenz und Änderungen stehen in [CELL-DATA-LICENSE.txt](desktop/assets/CELL-DATA-LICENSE.txt). Google Maps lässt sich mit einem eigenen Schlüssel optional aktivieren.

## Lizenz

Der RailNet-Quellcode steht unter der [MIT-Lizenz](LICENSE). Die OpenCellID-Daten behalten ihre [eigene Lizenz](desktop/assets/CELL-DATA-LICENSE.txt). Drittanbieterbibliotheken unterliegen ihren jeweiligen Lizenzen.
