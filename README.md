# Politi Test Lab — Fysisk Optagelsesprøve (v1 — Etape 1)

Selvstændig, build-fri og offline-kompatibel Vanilla JS/CSS PWA dedikeret 100 % til afvikling, karakterberegning og træningsfeedback for **Politiets Fysiske Optagelsesprøve**.

## Data- og Cloud-isolering (kan køre side om side med Kraft Test Lab)
- **localStorage:** alle nøgler bruger præfikset `politi_test_lab_...`
- **IndexedDB:** egen database `politi_test_lab_idb`
- **BroadcastChannel:** `politi_test_lab_tab_sync_v1`
- **Service Worker:** `politi-test-lab-v1` (sletter kun egne `politi-test-lab-*` caches)
- **Firestore Cloud Sync:** `politi_lab_workspaces` og `politi_live_captures`
- **JSON Backup-lås:** `appId: "politi-test-lab"`

## Sådan starter du appen
1. Åbn mappen på en lokal webserver (f.eks. `python3 -m http.server 8080` eller VS Code *Live Server*) eller host direkte på GitHub Pages / Firebase Hosting.
2. Indsæt evt. samme Firebase Web App-konfiguration under `⚙️ Indstillinger → ☁️ Cloud-synkronisering` (husk at tilføje `politi_lab_workspaces` og `politi_live_captures` i dine Firestore-regler).
