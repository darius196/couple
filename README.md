# bby

Private Web-App für zwei. Statische Seite, kein Build, keine Abhängigkeiten zur Laufzeit außer den Dateien in `vendor/`.

Dieses Repo enthält nur Programmcode. Die Daten liegen verschlüsselt in einem getrennten privaten Repo und sind nur mit einem persönlichen Schlüssel lesbar.

- Lokal starten: `python3 -m http.server`, dann `/?demo=blue` und `/?demo=orange` öffnen
- Tests: `npm test`
- Aufbau: `SPEC.md`
