(()=>{
 const profile='Interaktiv bewertet Antwortzeit und Schwankungen. Streaming bezieht zusätzlich kurze Downloads ein. Die Rohdaten bleiben erhalten.';
 const reaction='Ein Hinweis erscheint am Mac und bei Verbindung am Handy. Ein Alarm spielt den Ton am Mac ab. Du kannst beides zeitversetzt auslösen.';
 const time='0 bis 300 Sekunden ab Erkennung. Bei 0 reagiert RailNet sofort. Hinweis und Alarm haben unabhängige Wartezeiten.';
 const tips={
  'trip-title':'Eine Fahrt bündelt Standort, Netztests und verfügbare Funkdaten im lokalen Archiv. Du kannst sie am Mac oder am gekoppelten Handy steuern.',
  'devices-open':'Wähle das aktive Handy und ändere seinen Namen auf diesem Mac. Gespeicherte Geräte musst du nicht erneut koppeln.',
  'pair-open':'Nur für ein neues Handy oder nach dem Löschen einer Kopplung. Öffne auf dem Handy die Kopplung und scanne den QR-Code.',
  address:'Wähle die Verbindung des Macs zum Handy-Hotspot, damit das Handy den Mac erreichen kann.',
  'location-choice':'Automatisch nutzt im ÖBB-WLAN das Bord-GPS, sonst das Handy. Bei fehlenden Borddaten springt das Handy ein. Eine feste Auswahl bleibt auch bei WLAN-Wechsel bestehen.',
  'prefer-ble':'Normalerweise übernimmt Bluetooth bei einem Netzabbruch. Hier kannst du es als ersten Übertragungsweg für Handy-GPS wählen.',
  age:'Zeit seit der Handyposition einschließlich Übertragung. Beim Bord-GPS ist nur die Zeit seit dem Abruf bekannt.',
  accuracy:'Geschätzte Unsicherheit des Handy-GPS in Metern. Kleinere Werte sind besser. Das Bord-GPS meldet keine Genauigkeit.',
  clock:'Geschätzte Unsicherheit beim Zeitabgleich zwischen Mac und Handy.',
  internet:'Welcher Internetzugang wird am Mac gemessen? Eine manuelle Zuordnung gilt bis zum Netzwechsel. Das GPS kann unabhängig davon vom Handy kommen.',
  'connection-trend':'Antwortzeiten der letzten zwei Minuten. Hohe Ausschläge bedeuten längere Wartezeiten.',
  'quality-values':'Der Median ist die mittlere Antwortzeit. 95 % der erfolgreichen Tests waren höchstens so langsam wie p95. Große Schwankungen können Gespräche und Fernzugriff stören.',
  'measure-budget':'Das Stundenbudget gilt für Netztests aller Quellen zusammen. Wenn es erschöpft ist, laufen Standort und Aufzeichnung weiter.',
  'quality-profile':profile,
  'coverage-toggle':'Breite, unterbrochene Linien zeigen die typische Qualität früherer Fahrten. Die durchgezogene Linie zeigt die aktuelle Fahrt.',
  'coverage-filter':'Filtert frühere Fahrten nach Internetzugang. Das aktuelle Mobilfunknetz kann im Roaming vom SIM-Anbieter abweichen.',
  'route-clear':'Entfernt nur die Referenz für die Vorschau. Die Aufnahme bleibt im Archiv.',
  'towers-display':'Zeigt geschätzte Standorte von Funkzellen des Handys. Auch im Zug-WLAN beziehen sich die Markierungen auf das Handy.',
  'history-open':'Fahrten auf der Karte nachverfolgen, zuschneiden oder exportieren. Die Qualitätskarte vergleicht alle gespeicherten Fahrten.',
  'follow-setting':'Nach dem Verschieben pausiert die Kartenverfolgung. Das Fadenkreuz unten rechts aktiviert sie wieder.',
  'provider-osm':'Zeigt die Straßenkarte von OpenStreetMap. Der Kartendienst sieht den angefragten Ausschnitt und deine IP-Adresse.',
  'provider-basemap':'Österreichische Karte mit Luftbildern. Außerhalb Österreichs kann die Abdeckung fehlen.',
  'provider-google':'Erfordert einen eigenen API-Schlüssel. Auch 3D-Aufrufe können Kosten im Google-Projekt verursachen.',
  'google-report':'Zeigt die Nutzung in deinem Google-Projekt. Die Anzeige in RailNet zählt nur Aufrufe auf diesem Mac.',
  'wifi-suggest':'Bietet einen Fahrtstart an, wenn OEBB in der Nähe ist. RailNet wechselt weder das WLAN noch startet es selbst eine Fahrt.',
  'wifi-demo':'Zeigt eine Probe des Fahrtstart-Hinweises, ohne eine Fahrt anzulegen.',
  'folder-choose':'Wähle den Speicherort deiner lokalen Aufzeichnungen. Der bisherige Ordner bleibt als Sicherung erhalten.',
  'folder-open':'Öffnet den aktuellen Aufzeichnungsordner im Finder.',
  'measure-auto':'Während der Fahrt prüfen kleine HTTPS-Anfragen und kurze Downloads die Qualität des Internetzugangs am Mac.',
  'measure-limit':'Gemeinsames Budget in MiB je Stunde. Karten, Funkzellendaten und Community-Übertragung zählen separat.',
  'warning-demo':'Übt die Vorwarnung mit simulierten Qualitätswerten. Dabei werden keine Messungen gespeichert.',
  'towers-auto':'Prüft höchstens täglich auf neue Funkzellendaten für Österreich und Deutschland. Die letzte Version bleibt offline verfügbar.',
  'towers-load':'Ergänzt Standorte in der Umgebung. Overpass erhält das grobe Gebiet und deine IP-Adresse.',
  'community-enable':'Aktiviert freiwilliges Teilen mit dem angegebenen Server. Beiträge können bei einem Funkloch später gesendet werden.',
  'community-disable':'Stoppt das Teilen und entfernt lokal wartende Beiträge. Bereits gesendete Daten bleiben beim Server.',
  'journey-auto-arm':'Aktiviert den Schutz beim nächsten Fahrtstart, wenn die Fernsteuerung erlaubt ist. Für die laufende Fahrt nutze den Schalter oben.',
  'guard-stop':'Stoppt nur den Alarmton. Der Diebstahlschutz bleibt aktiv.',
  'guard-auto':'Versucht nach einem Abbruch erneut, das gekoppelte Handy über Bluetooth zu erreichen. Ausschalten deaktiviert auch den GPS-Ersatzweg über Bluetooth.',
  'guard-volume':'Lautstärke des Alarmtons auf dem Mac. Die Einstellung wird sofort übernommen, ohne einen Testton abzuspielen.',
  'guard-usb':'Wähle ein angeschlossenes Gerät mit Datenverbindung. Reine Ladekabel kannst du über Stromverlust überwachen.',
  'guard-power':reaction,'guard-usb-action':reaction,
  'guard-power-delay':time,'guard-power-alarm-delay':time,'guard-usb-delay':time,'guard-usb-alarm-delay':time,
  'guard-triggers-save':'Übernimmt Gerät, Reaktionen und Zeiten. Eine geänderte Regel setzt ihre laufende Wartezeit zurück.',
  'history-average':'Zeigt pro Abschnitt den Mittelwert aller passenden Netztests. Die laufende Fahrt ist als Momentaufnahme enthalten.',
  'history-single':'Wähle eine Fahrt mit den Pfeiltasten und untersuche einzelne Messungen auf der Zeitleiste.',
  'history-profile':profile,
  'history-import':'Importiert eine lokale RailNet-Aufzeichnung im JSONL-Format.',
  'avg-source':'Nur passende Netztests fließen in die Farben ein. Für Anbieter und Modell wähle Handy-Hotspot.',
  'avg-carrier':'Der vom Handy gemeldete SIM-Anbieter bleibt beim Roaming normalerweise gleich.',
  'avg-provider':'Kennung des tatsächlich besuchten Mobilfunknetzes. Damit kannst du auch Roaming getrennt auswerten.',
  'avg-model':'Ältere Messungen ohne Modellangabe findest du unter Unbekannt. Für einen fairen Vergleich wähle dasselbe Netz und dieselbe Strecke.',
  'avg-refresh':'Liest die lokalen Aufzeichnungen einschließlich der neuesten Messungen erneut ein.',
  'history-seek':'Ziehe den Regler zum gewünschten Zeitpunkt. Karte und Messwerte folgen der Auswahl.',
  'history-mark-start':'Setzt den Anfang des Ausschnitts auf den gewählten Zeitpunkt.',
  'history-mark-end':'Setzt das Ende des Ausschnitts auf den gewählten Zeitpunkt.',
  'history-trim':'Speichert den markierten Zeitraum als neue Aufzeichnung und behält das Original.',
  'history-export-format':'JSONL enthält alle Logdaten, GPX den Streckenverlauf. Beide Formate können genaue Positionen enthalten.',
  'history-route':'Verwendet diese Strecke für die Vorschau auf mögliche Verbindungsprobleme während der Fahrt.',
  'history-delete':'Verschiebt die ausgewählte Aufzeichnung nach Bestätigung in den lokalen Papierkorb.',
  'history-restore':'Verschiebt die Aufzeichnung aus dem Papierkorb zurück in das Archiv.'
 };
 function explain(node,text){
  if(!node||node.title===text)return;
  node.title=text;
  node.setAttribute('aria-description',text);
  const label=node.closest('label');
  if(label)label.title=text;
 }
 for(const [id,text] of Object.entries(tips))explain(document.getElementById(id),text);
 explain(document.querySelector('#path-key summary'),'Öffnet die Legende für das gewählte Qualitätsprofil. Grau steht für fehlende oder unzureichende Messwerte.');
 explain(document.querySelector('.connection details summary'),'Internetquelle prüfen, Messungen steuern und die Bewertung des Kartenpfads ändern.');
 explain(document.querySelector('#guard-power-group summary'),'Reaktion auf den Wechsel von Netzstrom auf Akku. Ein Stromausfall kann denselben Effekt haben wie das Abziehen des Kabels.');
 explain(document.querySelector('#guard-usb-group summary'),'Reagiert, wenn das gewählte USB-Gerät verschwindet. Speichere die Auswahl mit den Auslösern.');
 // Keyboard users get the same help without needing to hover.
 const hint=document.createElement('div');
 hint.className='keyboard-tip';hint.setAttribute('role','tooltip');hint.hidden=true;
 const hide=()=>{hint.hidden=true;};
 document.addEventListener('focusin',e=>{
  hide();const node=e.target;
  if(!node.matches(':focus-visible')||!node.title||node.matches('input:not([type=checkbox])'))return;
  (node.closest('dialog')||document.body).append(hint);
  hint.textContent=node.title;hint.hidden=false;
  const r=node.getBoundingClientRect();
  hint.style.left=Math.max(8,Math.min(innerWidth-hint.offsetWidth-8,r.left))+'px';
  hint.style.top=(r.bottom+hint.offsetHeight+12<innerHeight?r.bottom+6:Math.max(8,r.top-hint.offsetHeight-6))+'px';
 });
 for(const event of ['focusout','pointerdown','keydown','scroll'])document.addEventListener(event,hide,true);
 window.addEventListener('blur',hide);
})();
