# Legge l'URL temporaneo della cronologia desideri dalla cache locale PC di Genshin Impact
# e aggiorna data/wishes.json unendo solo i pull nuovi allo storico di Paimon.moe.
# Requisito: apri la pagina "Cronologia" dei Desideri dentro Genshin Impact prima di eseguirlo.

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Split-Path -Parent $scriptDir
$wishesPath = Join-Path $rootDir "data\wishes.json"

$logPaths = @(
  "$env:USERPROFILE\AppData\LocalLow\miHoYo\Genshin Impact\output_log.txt",
  "$env:USERPROFILE\AppData\LocalLow\miHoYo\YuanShen\output_log.txt"
)

$gameDir = $null
foreach ($lp in $logPaths) {
  if (Test-Path $lp) {
    $content = Get-Content $lp -Raw -ErrorAction SilentlyContinue
    if ($content -match "([A-Z]:/.+?/(?:GenshinImpact_Data|YuanShen_Data))") {
      $gameDir = $matches[1] -replace "/", "\"
      break
    }
  }
}

if (-not $gameDir) {
  Write-Output '{"ok":false,"error":"Cartella di Genshin Impact non trovata in output_log.txt. Apri il gioco e la Cronologia Desideri prima di riprovare."}'
  exit 0
}

$webCachesDir = Join-Path $gameDir "webCaches"
if (-not (Test-Path $webCachesDir)) {
  Write-Output '{"ok":false,"error":"Cartella webCaches non trovata."}'
  exit 0
}

$latestCache = Get-ChildItem -Path $webCachesDir -Directory | Sort-Object Name -Descending | Select-Object -First 1
$data2 = Join-Path $latestCache.FullName "Cache\Cache_Data\data_2"
if (-not (Test-Path $data2)) {
  Write-Output '{"ok":false,"error":"File cache data_2 non trovato. Apri la schermata Cronologia Desideri nel gioco."}'
  exit 0
}

$tmpCopy = Join-Path $env:TEMP "genshin_data2_copy"
Copy-Item -Path $data2 -Destination $tmpCopy -Force
$rawBytes = [System.IO.File]::ReadAllText($tmpCopy, [System.Text.Encoding]::UTF8)
Remove-Item $tmpCopy -Force -ErrorAction SilentlyContinue

$matches = [regex]::Matches($rawBytes, "https://[^\x00`"'<>]+?getGachaLog[^\x00`"'<>]+")
if ($matches.Count -eq 0) {
  Write-Output '{"ok":false,"error":"Nessun link cronologia trovato nella cache. Apri la Cronologia Desideri dentro Genshin Impact e riprova."}'
  exit 0
}

$baseUrl = $matches[$matches.Count - 1].Value -replace "&gacha_type=\d+", "" -replace "&page=\d+", "" -replace "&size=\d+", "" -replace "&end_id=\d+", ""
$bannersMap = @{
  "301" = "character"
  "302" = "weapon"
  "200" = "standard"
}

$fetched = @{}
foreach ($code in $bannersMap.Keys) {
  $list = @()
  $endId = "0"
  for ($page = 1; $page -le 20; $page++) {
    $url = "$baseUrl&gacha_type=$code&page=$page&size=20&end_id=$endId"
    $resp = Invoke-RestMethod -Uri $url -Method Get
    if ($resp.retcode -ne 0) {
      Write-Output ("{""ok"":false,""error"":""API HoYoverse ha risposto con codice " + $resp.retcode + " (" + $resp.message + "). Riapri la Cronologia nel gioco per rinnovare il token.""}")
      exit 0
    }
    $items = $resp.data.list
    if (-not $items -or $items.Count -eq 0) { break }
    $list += $items
    $endId = $items[$items.Count - 1].id
    Start-Sleep -Milliseconds 350
  }
  $fetched[$bannersMap[$code]] = $list
}

$tmpOut = Join-Path $env:TEMP "genshin_new_wishes.json"
$fetched | ConvertTo-Json -Depth 6 | Set-Content -Path $tmpOut -Encoding UTF8

# Merge via Node script inline
$mergeCode = @"
const fs = require('fs');
const wishesPath = process.argv[1];
const fetchedPath = process.argv[2];
const fetched = JSON.parse(fs.readFileSync(fetchedPath, 'utf8'));
const store = fs.existsSync(wishesPath) ? JSON.parse(fs.readFileSync(wishesPath, 'utf8')) : { version: 1, banners: { character: { pulls: [] }, weapon: { pulls: [] }, standard: { pulls: [] } } };
let added = 0;
for (const [bKey, items] of Object.entries(fetched)) {
  if (!Array.isArray(items) || items.length === 0) continue;
  const banner = store.banners[bKey] || { total: 0, pity5: 0, pity4: 0, guaranteed: false, pulls: [] };
  const existingIds = new Set(banner.pulls.map(p => p.uid_pull_id).filter(Boolean));
  const lastTime = banner.pulls.length ? banner.pulls[banner.pulls.length - 1].time : '';
  const ordered = [...items].reverse();
  for (const it of ordered) {
    if (existingIds.has(it.id)) continue;
    if (lastTime && it.time <= lastTime) continue;
    const normId = String(it.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const rarity = Number(it.rank_type || 3);
    banner.pulls.push({
      seq: banner.pulls.length + 1,
      id: normId,
      name: it.name,
      type: String(it.item_type || '').toLowerCase() === 'character' ? 'character' : 'weapon',
      rarity,
      time: it.time,
      code: String(it.gacha_type || ''),
      pity: 1,
      uid_pull_id: it.id
    });
    added++;
  }
  // Recalculate pity cleanly
  let p5 = 0, p4 = 0, guar = false;
  const std5 = new Set(['diluc','jean','keqing','mona','qiqi','tighnari','dehya','yumemizuki_mizuki','mizuki']);
  for (const p of banner.pulls) {
    p5++; p4++;
    if (p.rarity === 5) {
      p.pity = p5;
      if (bKey === 'character') {
        if (std5.has(p.id)) { p.status5050 = 'lost'; guar = true; }
        else { p.status5050 = guar ? 'guaranteed' : 'won'; guar = false; }
      }
      p5 = 0;
    } else if (p.rarity === 4) {
      p.pity = p4;
      p4 = 0;
    } else {
      p.pity = 1;
    }
  }
  banner.total = banner.pulls.length;
  banner.pity5 = p5;
  banner.pity4 = p4;
  banner.guaranteed = bKey === 'character' ? guar : false;
  store.banners[bKey] = banner;
}
store.importedAt = new Date().toISOString();
fs.writeFileSync(wishesPath, JSON.stringify(store, null, 2), 'utf8');
console.log(JSON.stringify({ ok: true, added, message: added > 0 ? 'Aggiunti ' + added + ' nuovi pull dalla cache PC!' : 'Nessun nuovo pull rispetto allo storico salvato.' }));
"@

node -e $mergeCode $wishesPath $tmpOut
Remove-Item $tmpOut -Force -ErrorAction SilentlyContinue
