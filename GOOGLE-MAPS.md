# Google Maps in RailNet 0.3 einrichten

1. [Google Cloud Console](https://console.cloud.google.com/) öffnen, dein Projekt auswählen und das verknüpfte Abrechnungskonto prüfen.
2. Unter APIs und Dienste die **Maps JavaScript API** aktivieren.
3. Unter Anmeldedaten einen eigenen API-Schlüssel erstellen. Anwendungseinschränkung **Websites**: `http://127.0.0.1:48485/*`. API-Einschränkung: **Maps JavaScript API**. Speichern; Änderungen können etwas verzögert wirksam werden.
4. In RailNet → Einstellungen → Google Maps den Schlüssel lokal einfügen und speichern. Danach Google Maps als Kartenanbieter auswählen. Schlüssel nicht im Chat, Quellcode oder Screenshot veröffentlichen.
5. Zunächst die normale Karte prüfen, anschließend Satellit/Hybrid und **3D · Vorschau**. Beim ersten realen Test müssen insbesondere Schlüsselfreigabe, lokale Website-Einschränkung, Google-Fehler und 3D auf diesem Mac überprüft werden.

Der Schlüssel ist ein clientseitiger Maps-Schlüssel und wird zur Verwendung an Googles SDK übergeben. RailNet speichert ihn verschlüsselt über Electrons macOS-Schlüsselspeicher. Die lokale Website-Einschränkung ist für diesen persönlichen Prototyp gedacht; sie ist kein Nachweis, dass ein Aufruf tatsächlich von RailNet stammt. Für eine öffentliche Verteilung benötigen wir eine eigene Schlüssel-/Bereitstellungsstrategie.

## Was die Verbrauchsanzeige bedeutet

Stand 28.09.2026: **Dynamic Maps (2D): 10.000** und **Immersive Maps (3D): 5.000** kostenlose Kartenladungen monatlich. Es handelt sich um getrennte Google-Produkte. Andere Google-Leistungen haben andere Preise. [Offizielle Preise](https://developers.google.com/maps/billing-and-pricing/pricing).

Die Anzeige zählt automatisch die in RailNet **auf diesem Mac gestarteten Karteninstanzen**, getrennt nach 2D/3D, Schlüssel und Kalendermonat in US-Pacific-Zeit. Sie bleibt bei App-Neustarts erhalten. Fehlgeschlagene Kartenstarts können mitzählen. Positionsupdates, Zoomen, Verschieben und der Wechsel des Kartentyps in einer bestehenden 2D-Karte zählen lokal nicht erneut. 2D und 3D werden während einer Google-Sitzung wiederverwendet. Ein Anbieterwechsel weg von Google beendet die Google-Ansicht; eine erneute Auswahl lädt sie neu.

**Das ist eine lokale Schätzung, keine Synchronisation mit Googles Abrechnung.** Andere Geräte, andere Apps, frühere Nutzung und andere Schlüssel desselben Abrechnungskontos fehlen. Die Anzeige behauptet deshalb keinen verbindlichen Restfreibetrag und verhindert keine Kosten.

Über **Google-Nutzungsbericht öffnen** beziehungsweise **Abrechnung öffnen** gelangst du zum offiziellen Stand. Das passende Projekt/Konto auswählen und für den laufenden Monat die Produkte Dynamic Maps und Immersive Maps getrennt betrachten. Googles Daten können verzögert eintreffen. Eine automatische kontoweite Anzeige in RailNet benötigt zusätzlich autorisierten Zugriff auf geeignete Nutzungs-/Abrechnungsdaten. Der reine Maps-API-Schlüssel reicht dafür nicht. Diese Kontosynchronisation ist noch nicht eingebaut.

Ein Cloud-Budget ist eine Warnung, keine automatische Kostensperre. Verfügbare API-Quoten im Cloud-Projekt prüfen und passend begrenzen. [Google-Monitoring](https://developers.google.com/maps/reporting-and-monitoring/monitoring), [Berichte](https://developers.google.com/maps/reporting-and-monitoring/reporting).

## 3D und Bedienung

Die Vorschau verwendet Googles **Map3DElement**. Google liefert Darstellung und Gesten für Zoomen, Drehen und Neigen. Manuelle Bedienung pausiert RailNets Nachführen; „Zur Position“ aktiviert es wieder. Die Vorschau zeigt den Handy-Marker, noch keinen vollständigen 3D-Fahrtverlauf oder Genauigkeitskreis. Die Kamera behält ihren Blickwinkel beim Nachführen bei. Gebäude- und Geländedetails hängen von Googles Abdeckung ab. Das ist nicht die gesamte Google-Maps-App mit Suche, Routenplanung oder Street View.

Der Code und die Wiederverwendung der Karten sind mit einem isolierten Testadapter geprüft. Ohne einen gültigen Schlüssel sind erfolgreiche echte Google-Kartenladungen, Abrechnungsereignisse und das tatsächliche 3D-Steuerverhalten noch nicht bestätigt. [Google 3D Maps](https://developers.google.com/maps/documentation/javascript/3d/overview).

## Kostenlose Luftbilder ohne Google

OpenStreetMap stellt selbst keine Satellitenkarte bereit. Der Knopf **Luftbild · AT** in der OSM-Ansicht wechselt zu den bereits eingebauten Luftbildern von **basemap.at**. Kostenlos und ohne Konto, mit Abdeckung für Österreich. Über Einstellungen kannst du wieder zu OSM wechseln. Die Quellen bleiben korrekt beschriftet.
