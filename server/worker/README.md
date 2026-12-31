# RailNet-Pilot auf Cloudflare

Der Worker implementiert die Community-API v2. Der Python-Prototyp im übergeordneten Ordner dient als Referenz für das ursprüngliche Verfahren. Die App 0.10 verwendet v2.

Die Pilot-API ist [über HTTPS erreichbar](https://railnet-community.railnet-community.workers.dev/health). Für die offizielle Mac-App ist die Serveradresse voreingestellt.

## Lokal prüfen

```sh
npm ci
npm test
npm run check
npx wrangler d1 migrations apply railnet-community --local
npm run dev -- --port 48486
```

Der Worker hat `/health`, `/v2/enroll`, `/v2/contributions` und `/v2/coverage?region=…`. Lokale Karten-Snapshots lassen sich mit einem Cron-Test in Wrangler oder über die Worker-Tests erzeugen.

## Erste Bereitstellung

1. Im Cloudflare-Konto **Workers Free** verwenden und D1 mit EU-Jurisdiktion anlegen. Bei einer eigenen Bereitstellung `database_id` durch die ID der eigenen Datenbank ersetzen. Die ID ist eine Ressourcenkennung. Zugangsdaten kommen weder in die Konfiguration noch ins Git-Repo.
2. Migration mit `npx wrangler d1 migrations apply railnet-community --remote` anwenden. Beim ersten Deployment per Wrangler oder Git-Integration den Worker im Cloudflare-Konto anlegen und HTTPS unter `workers.dev` aktivieren.
3. Workers Builds mit GitHub verbinden und den Zugriff auf `haemse/railnet` beschränken. Repository-Pfad `server/worker`, Branch `main`, Build-Befehl `npm test`, Deploy-Befehl `npx wrangler deploy`. Produktionsmigrationen vor dem jeweiligen Deploy separat anwenden. Preview-URLs sind deaktiviert.
4. `/health` prüfen. Die HTTPS-Adresse im Client unter `desktop/src/community-endpoint.json` hinterlegen oder beim ersten Start im Feld **Pilot-Server** eintragen.

## Einladung ausstellen

Ein Code gilt sieben Tage und bindet sich beim ersten erfolgreichen Einlösen an genau eine Installation. Das folgende Kommando erzeugt die Einladung, hinterlegt den Hash und schreibt den Code in eine private lokale Datei. Die Datei enthält ein Geheimnis. Verschicke den Code nur direkt an die betreffende Person.

```sh
node scripts/invite.mjs --remote
```

Ohne `--remote` schreibt es in die lokale D1-Datenbank. Der Worker akzeptiert bis zu 240 Beiträge pro Installation und UTC-Tag, insgesamt bis zu 2.400 pro Tag. Er zählt pro Installation, Netz, Rasterzelle und Messtag höchstens einen Punkt. Ein Cronlauf aktualisiert Regionen alle 30 Minuten und entfernt abgelaufene Beiträge. Pilot-Kontingente und D1-Zeilenverbrauch im Dashboard prüfen. Die Datenspeicherung und Löschung beschreibt [PRIVACY.md](../../PRIVACY.md).
