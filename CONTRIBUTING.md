# Mitmachen bei RailNet

RailNet richtet sich zuerst an Leute, die im Zug durch Österreich arbeiten und wissen wollen, wo ein Call, ein VPN oder ein großer Upload realistisch ist. Messfahrten mit Hotspot und ÖBB-WLAN helfen, Unterschiede auf derselben Strecke sichtbar zu machen.

## Messfahrt

1. Starte die macOS-App und kopple die Android-App, wenn du deren GPS verwenden möchtest.
2. Wähle im ersten Dialog **Nur ansehen** oder **Mitmachen**. Einladungen für den Pilot gibt der Projektbetreiber aus. Die Datenoptionen findest du unter **Einstellungen → RailNet Community**.
3. Starte eine Fahrt. Kontrolliere, welche Internetquelle und welche Standortquelle die App anzeigt.
4. Beende die Fahrt am Ziel. Im lokalen Archiv kannst du Messwerte und Streckenverlauf prüfen.

## Fehler melden oder Code beitragen

Öffne ein Issue mit App-Version, Betriebssystem, Internetquelle, beobachtetem Verhalten und möglichst kurzen Schritten zum Nachstellen. Streckenabschnitt und Fahrtrichtung reichen in der Regel. Schwärze Standortverlauf, Hotspot-Namen, Kopplungscodes, Einladungen und andere private Daten.

Erstelle für Codeänderungen einen Fork und öffne daraus einen Pull Request gegen `main`. Beschreibe den Anwendungsfall und führe die Tests des betroffenen Teils aus. Build-Schritte stehen im [README](README.md), den Umgang mit Daten beschreibt [PRIVACY.md](PRIVACY.md).

Für Tests des Community-Servers verwende [Wrangler mit einer lokalen D1-Datenbank](server/worker/README.md) und synthetische Messpunkte. Der reguläre Testlauf braucht weder Zugang zum Pilot-Server noch echte Fahrtdaten. Der Projektbetrieb prüft Änderungen vor dem Merge. Ein Merge von Servercode in `main` kann automatisch den Pilot-Worker aktualisieren. Offizielle Android-Updates werden separat mit dem beim Projektbetrieb verwahrten Schlüssel signiert.

Sicherheitsprobleme und versehentlich geteilte persönliche Daten bitte privat melden. [Hinweise zur Meldung](SECURITY.md)
