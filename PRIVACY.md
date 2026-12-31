# Welche Daten RailNet verarbeitet

RailNet ist eine Entwicklungsfassung für Messfahrten im österreichischen Bahnnetz. Im ersten Dialog am Mac ist **Mitmachen** vorausgewählt. Uploads beginnen nach Bestätigung und erfolgreicher Freischaltung per Einladung. Die Wahl lässt sich in den Einstellungen jederzeit ändern.

| Daten | Ziel und Zweck |
| --- | --- |
| GPS-Position, Genauigkeit und verfügbare Mobilfunkdaten | Die Android-App übermittelt sie dem gekoppelten Mac zur Anzeige und Auswertung. Android lädt keine Fahrten direkt zum Community-Server hoch. |
| Fahrten, Rohmesswerte, Einstellungen und Kopplungen | Auf dem Mac. Auf Wunsch kannst du Aufzeichnungen als JSONL oder GPX exportieren. Diese Dateien können genaue Positionen enthalten. |
| Kartenanfragen und IP-Adresse | Beim gewählten Kartenanbieter. Die Google-Kartenansicht verarbeitet auch die angezeigte Position. |
| Netzanfragen und IP-Adresse | Google und Cloudflare sind Ziele kleiner HTTPS-Tests. Die Tests schicken keinen GPS-Track. |
| Grober Kartenausschnitt zur Schienenerkennung | Overpass erhält das abgefragte Gebiet und die IP-Adresse. |
| Community-Raster, Quelle, Qualitätsklasse, zusammengefasste Netzwerte und Messtag | Im Mitmachen-Modus auf dem Pilot-Server bei Cloudflare. Der Viewer fragt zusammengefasste Abdeckung der gewählten Region ab. |
| Genaue Messposition und Reihenfolge innerhalb der Fahrt | Gehören beim Mitmachen zum Beitrag. Erfasst wird eine Folge von Messpunkten mit Schienennähe oder frischen ÖBB-Borddaten, typischerweise maximal ein Punkt pro Rasterfeld, Netz und Tag je Installation. Für die Nutzung ohne Standort-Uploads gibt es den Modus **Nur ansehen**. |
| Handy-Modellcode, besuchtes Mobilfunknetz | Beim Mitmachen für neue Teilnehmende vorausgewählt und einzeln abwählbar. Die Übertragung erfolgt für verifizierte Handy-Hotspots, soweit die Angaben verfügbar sind. IMEI, Seriennummer, Telefonnummer, Gerätename, SSID und Funkzellenkennung werden nicht an den Community-Server übertragen. |

Der Pilot kennt pro Installation eine zufällige Kennung. Er speichert deren Hash für Deduplizierung, Limits und Löschanfragen. Standortfolgen sind **pseudonym**. Auch bekannte Zugstrecken können in Kombination mit weiteren Informationen Rückschlüsse auf eine Person erlauben.

Die D1-Datenbank ist für die EU vorgesehen. Cloudflare verarbeitet bei Zugriffen die IP-Adresse und verwendet sie kurzfristig zum Schutz vor Missbrauch. RailNet schreibt IP-Adressen oder Anfragetexte nicht in die Community-Datenbank. In öffentlichen Kartenantworten erscheinen nur Qualitätsverteilungen je Rasterzelle, Quelle und Netz ab drei freigeschalteten Installationen. Genaue Punkte, Modelle, Kennungen und Zeitangaben bleiben aus diesen Antworten heraus.

Einträge werden nach 14 UTC-Kalendertagen aus der aktiven Datenbank entfernt. **Eigene Beiträge vom Server löschen** löscht die Beiträge der Installation und widerruft ihre Freigabe. Die App merkt die Anfrage bei fehlender Verbindung vor. Karten-Caches laufen zeitversetzt ab. Cloudflares D1-Wiederherstellung kann ältere Datenstände noch bis zu sieben Tage vorhalten. Der Wechsel zum Viewer stoppt neue Beiträge und verwirft wartende Uploads. Bereits gesendete Beiträge lassen sich separat löschen. Lokale Fahrten verwaltest du im Archiv.

Für Datenschutzfragen verwende einen privaten Kontaktweg zum Projektbetreiber. In öffentlichen GitHub-Issues bitte nur anonymisierte Beispiele verwenden.
