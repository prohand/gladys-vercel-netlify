# Vercel / Netlify

Verfolgen Sie die Deployments Ihrer **Vercel**-Projekte und **Netlify**-Websites in Gladys: Jedes Projekt wird zu einem Gerät, das den Status seines letzten Deployments anzeigt, eine Szene kann reagieren, wenn ein Deployment fehlschlägt oder online geht, und ein Dashboard-Widget fasst alles zusammen.

Die Integration nutzt die Cloud-APIs von Vercel und Netlify: Gladys braucht Internetzugang. Sie funktioniert weltweit.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Vercel / Netlify** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Geben Sie mindestens eines der beiden Tokens ein; lassen Sie das andere leer, um diese Plattform zu ignorieren.

- **Vercel-Zugriffstoken**: Öffnen Sie bei Vercel [Account settings → Tokens](https://vercel.com/account/tokens) und erstellen Sie ein Token. Sein Geltungsbereich muss das zu verfolgende Konto bzw. Team umfassen.
- **Vercel-Team-ID** (optional): Fügen Sie für ein Team-Konto die Team-ID ein (`team_...`, unter **Settings → General** des Teams). Leer: Ihr persönliches Konto.
- **Netlify-Zugriffstoken**: Öffnen Sie bei Netlify [User settings → Applications → Personal access tokens](https://app.netlify.com/user/applications#personal-access-tokens) und erstellen Sie ein Token.
- **Aktualisierungsintervall**: wie oft die Deployments gelesen werden, in Sekunden (standardmäßig 300, mindestens eine Minute).

Speichern Sie und klicken Sie dann auf **Verbindung testen**: Die Meldung zeigt, wie viele Projekte jede Plattform geliefert hat oder warum es fehlschlug (Token abgelehnt, Plattform nicht erreichbar). Der Verbindungsstatus der Integration zeigt dasselbe.

Die Tokens werden von Gladys gespeichert und nur an die API ihrer Plattform gesendet; sie erscheinen nie in den Logs.

## Geräte

Öffnen Sie den Tab **Erkennung**: Jedes Vercel-Projekt und jede Netlify-Website (höchstens 100 pro Plattform) wird als `Vercel – <Projekt>` oder `Netlify – <Website>` aufgeführt. Fügen Sie die hinzu, die Sie verfolgen möchten. Jedes Gerät hat zwei Funktionen:

| Funktion          | Inhalt                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------- |
| Deployment status | Status des letzten Deployments: `queued`, `building`, `ready`, `error` oder `canceled` |
| Build duration    | Build-Dauer des letzten abgeschlossenen Deployments, in Sekunden                       |

Das letzte Deployment ist das neueste, Produktion oder Vorschau. Ein umbenanntes Projekt bleibt dasselbe Gerät.

## Szenen und Dashboards

### Szenen-Auslöser

- **Deployment-Status geändert**: Ein Projekt hat ein neues Deployment, oder sein letztes Deployment hat den Status geändert. Filter: Projekt, Plattform, neuer Status (z. B. nur `error`) und Umgebung (Produktion, Vorschau). In der Szene verfügbare Variablen: Projektname, Plattform, neuer und vorheriger Status, Umgebung, Deployment-URL, Git-Branch, Commit-Nachricht und Deployment-ID. Beispiel: _Wenn ein Produktions-Deployment fehlschlägt, schicke mir eine Nachricht mit der Commit-Nachricht_.
- **Plattform nicht erreichbar**: Vercel oder Netlify antwortet nicht mehr oder lehnt das Token ab (abgelaufen, widerrufen). Filter: Plattform. Variablen: Plattform, Token abgelehnt (ja/nein), Fehler. Er wird einmal pro Ausfall ausgelöst, und nur für eine Plattform, die vorher geantwortet hat.

Die beim Start der Integration gelesenen Status dienen als Referenz: Ein Neustart löst nichts aus.

### Szenen-Aktionen

- **Deployments aktualisieren**: liest beide Plattformen sofort. Ausgaben: Anzahl der Projekte, bereit, laufend und fehlgeschlagen.
- **Deployment-Status lesen**: letztes Deployment eines gewählten Projekts, wie bei der letzten Aktualisierung gelesen. Ausgaben: Status, online (ja/nein), Umgebung, URL, Branch, Commit-Nachricht, Erstellungsdatum.
- **Deployment starten**: startet ein neues Produktions-Deployment eines gewählten Projekts — ein Redeploy des letzten Produktions-Deployments bei Vercel, ein neuer Build bei Netlify. Ausgabe: die ID des neuen Deployments. Das Token braucht Schreibrechte.

### Dashboard-Widget

Das Widget **Deployments** zeigt die Anzahl der bereiten, laufenden und fehlerhaften Projekte, die Liste der Projekte mit Status und Branch ihres letzten Deployments (Fehler zuerst, höchstens zehn Projekte) und eine Schaltfläche **Aktualisieren**. Mit der Einstellung **Plattform** wird nur Vercel oder nur Netlify angezeigt.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-vercel-netlify/issues).
