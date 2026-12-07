# docs/DATA_FORMAT.md：資料格式與畫面層介面規格（第一至三階段）

> 本文件由 Antigravity 依實際程式碼撰寫、主設計（Grok）審查（D-017）。
> 若與 `docs/PLAYABILITY_CHECK.md`、`docs/DECISIONS.md` 或 `docs/PROJECT_BRIEF.md` 有細節差異，依優先順序並以本文件最後「假設」章節紀錄為準。

---

## 一、世界資料總體結構（`world`）

由 `Game.WorldGen.generatePlayableWorld(inputSeed, CONST)` 產生之完整世界物件：

| 欄位 | 型態 | 說明 |
|---|---|---|
| `world.meta` | `Object` | 世界生成詮釋資料：`inputSeed`（字串）、`actualSeed`（字串）、`attempt`（整數，從 `0` 起算）、`generatorVersion`（字串，目前 `'1.0.0'`） |
| `world.map` | `Object` | 節點與連線拓樸資料（供檢查器與生成使用） |
| `world.truth` | `Object` | **隱藏真相資料**（僅存於 `Session` 閉包內部，畫面層永遠讀不到） |
| `world.public` | `Object` | **公開資料**（與 `truth` 完全隔離，無任何共用參考） |

---

## 二、與 `PLAYABILITY_CHECK.md` 第 0 節之欄位對照

| 第 0 節概念 | 第 0 節假設欄位 | 本實作實際欄位位置與名稱 | 型態 | 說明 |
|---|---|---|---|---|
| 國力級別 | `country.tier` | `truth.countries[id].tier` 與 `public.countries[id].tier` | `number` | `1`=上國、`2`=雄鎮、`3`=中等、`4`=小邦、`5`=彈丸 |
| 兵力 | `country.troops` | `truth.countries[id].troops`（及 `truth.minorStates[id].troops`） | `number` | 可動員兵力（整數，真相專屬） |
| 糧倉存量 | `country.foodStock` | `truth.countries[id].foodStock` | `number` | 單位：人月口糧（真相專屬） |
| 年產糧 | `country.foodYield` | `truth.countries[id].foodYield` | `number` | 全年收成總量，於 `HARVEST_MONTH` 入倉（真相專屬） |
| 人口 | `country.population` | `truth.countries[id].population` | `number` | 決定每月口糧消耗（真相專屬） |
| 節點 | `node.owner`、`node.type`、`node.defense` | `map.nodes[].owner`、`map.nodes[].type`（`'都'`/`'邑'`/`'關'`）、`map.nodes[].defense` | `string`/`number` | 注意：`public.mapView.nodes[]` 不包含 `defense` |
| 連線 | `edge.distance`、`edge.terrain`、`edge.ford` | `map.edges[].distance`、`map.edges[].terrain`、`map.edges[].ford` | `number`/`string`/`boolean` | 地形：`'平原'`/`'丘陵'`/`'山地'`/`'河川'`/`'關隘'` |
| 關係（真相） | `truth.relations` | `truth.relations[fromId][toId]` | `Object` | 可含 `hostile`、`feud`、`alliance`、`effective`、`secretCollusion`、`suzerain`、`vassal`、`annexAmbition`、`sincere`、`loyal`、`marriage`、`hostage`、`friendly` |
| 關係（公開） | `public.relations` | `public.countries[id].relations[]` | `Array<Object>` | 每筆含 `{ targetId, targetName, type, label }` |
| 世仇與擴張 | `truth.feuds`、`truth.expansionist` | `truth.feuds[id]`（`string[]`）、`truth.expansionist[id]`（`string[]`）與 `truth.countries[id].expansionist` / `expansionTargetId` | `Array`/`boolean`/`string\|null` | 真相專屬 |
| 內部隱憂 | `truth.internalRisks[]` | `truth.countries[id].internalRisks[]` | `Array<Object>` | 每項含 `{ severity, clueTag, summary }`（`severity`: `1~3`） |

### 補充：可投入兵力 `C(a|c)` 的預留兵力排除規則
依 `PLAYABILITY_CHECK.md` 第 1.4 節與本階段規定：
$$C(a|c) = \max\left(\text{troops}(a) \times \text{MIN\_COMMIT\_RATE},\; \text{troops}(a) - \sum_{f \in \text{Enemies}(a),\; f \neq c} \text{RESERVE\_RATE} \times \text{troops}(f)\right)$$
計算 `a` 要預留多少兵力防範自己的敵人 `f` 時，**必須排除 `c` 本身（`f !== c`）**，因為 `c` 正是 `a` 攻打（或盟友馳援）的對象，不會額外再扣減預留。此規則實作於 `logic/balance_metrics.js` 的 `getCommitTroops`。

---

## 三、`truth` 與 `public` 欄位清單與隔離說明

### 3.1 `truth` 專屬欄位（嚴禁出現於 `public`）
- 國家數值：`troops`、`foodStock`、`foodYield`、`population`
- 隱藏意圖與外交細節：`expansionist`、`expansionTargetId`、`expansionTargets`、`feuds`、`effective`、`sincere`、`sincereSuzerain`、`secretCollusion`、`annexAmbition`、`loyalty`、`ambitionLevel`、`hiddenMotives`、`secretTokens`
- 隱藏內憂細節：`internalRisks`、`severity`
- 根物件：`truth`

> **隔離目的聲明（D-015）**：`Game.Session` 以閉包私有變數持有 `truth`，並對所有公開介面回傳深拷貝（`deepClone`）。此隔離目的是**防止畫面層程式誤用隱藏真相**，並非防止玩家使用瀏覽器開發者工具檢視（單人自玩純前端無法防玩家拆看記憶體）。

### 3.2 `public.countries[id]` 欄位清單
| 欄位 | 型態 | 意義 |
|---|---|---|
| `id` | `string` | 國家代號（如 `'C01'`） |
| `name` | `string` | 古風國名（單字） |
| `rulerName` | `string` | 君主姓名（虛構古風） |
| `tier` | `number` | 國力級別整數 `1~5`（供 V2 比對，不在選國畫面標示難度） |
| `tierTitle` | `string` | 禮制位階稱謂（如 `'上國大邦'`） |
| `color` | `string` | 地圖繪製色碼（十六進位） |
| `oneLiner` | `string` | 一句話處境簡介 |
| `basicSummary` | `string` | 基本盤與地理描述（不含精確數字） |
| `politicalStatus` | `string` | 政治地位（宗主／藩屬／獨立） |
| `relations` | `Array<Object>` | 公開外交條目：`{ targetId, targetName, type, label }`，其中 `type` 為 `'alliance'|'suzerain'|'vassal'|'marriage'|'hostage'|'feud'|'hostile'` |
| `threats` | `string[]` | 世仇與外部威脅描述句 |
| `internalConcerns` | `string[]` | 內部表面隱憂描述句 |
| `clueTags` | `string[]` | 對應致命威脅線索標籤（供 V1 檢查，例如 `'threat_strong_enemy'`、`'suzerain_ambition'`、`'risk_regent'` 等） |

---

## 四、地圖資料格式（`world.map` 與 `world.public.mapView`）

### 4.1 拓樸規則
- 座標範圍：`width = 1000`、`height = 700`。
- 全圖連通（W1）：所有節點同屬單一連通圖。
- **各國領地自身連通**：任一擁有複數節點之主要國，其所有節點必構成單一連通子圖（無飛地）。
- **背景小邦相鄰**：每個不可選的背景小邦（40~80 國，預設 44~64 國）至少有 1 個節點直接連至某個主要國節點。

### 4.2 節點與連線欄位
- `map.nodes[]`：`{ id: string, name: string, owner: string, type: '都'|'邑'|'關', x: number, y: number, defense: number }`
- `public.mapView.nodes[]`：`{ id, name, owner, ownerName, isMajor, type, x, y, color }`（省略 `defense`）
- `map.edges[]` / `public.mapView.edges[]`：`{ id: string, from: string, to: string, distance: number, terrain: '平原'|'丘陵'|'山地'|'河川'|'關隘', ford: boolean }`
- **地形欄位說明（D-029）**：第一階段資料中**無節點地形欄位**，地形僅存在於連線 `edges[].terrain` 與 `edges[].ford`；地圖繪製層不硬加節點層級的山／林／水裝飾，所有裝飾隨機性（外緣海岸線擾動、河段波浪方向）一律由 `rng.fork('map_deco')` 決定性派生，絕不影響 `worldHash` 與 `GENERATOR_VERSION`。

---

## 五、完整國家公開資料範例

```json
{
  "id": "C01",
  "name": "郇",
  "rulerName": "公孫桓",
  "tier": 1,
  "tierTitle": "上國大邦",
  "color": "#8B3A3A",
  "oneLiner": "郇國甲兵雖盛，然公室暗流已起，外圖霸業亦須先安內庭。",
  "basicSummary": "戶口蕃庶、甲兵雲集，為列國所矚目；境內沃野平疇，倉廩豐實而歲有餘糧。道路平曠四達，利於往來亦難憑險固守；地處四戰之衝，數月可通諸邦。",
  "politicalStatus": "獨立諸侯，不隸他邦。",
  "relations": [
    {
      "targetId": "C02",
      "targetName": "邠",
      "type": "feud",
      "label": "與邠國素有世仇宿怨"
    },
    {
      "targetId": "C06",
      "targetName": "郐",
      "type": "marriage",
      "label": "與郐國世代聯姻"
    }
  ],
  "threats": [
    "與邠國素有世仇宿怨。"
  ],
  "internalConcerns": [
    "卿大夫掌兵權日久，朝堂政令漸出私門"
  ],
  "clueTags": [
    "risk_regent"
  ]
}
```

---

## 六、畫面層可呼叫的邏輯層函式

畫面層（`/ui/*`）僅可透過下列函式存取狀態與執行操作，回傳之資料皆經深拷貝。

### 6.1 `Game.Session`（選國、公開資料與存檔門面）
| 函式名稱 | 參數 | 回傳值 |
|---|---|---|
| `Game.Session.generateWorld(inputSeed)` | `inputSeed: string \| number` | `{ ok: boolean, meta: Object\|null, error: string\|null }` |
| `Game.Session.getWorldMeta()` | 無 | `{ inputSeed, actualSeed, attempt, generatorVersion, countryCount, selectedCountryId } \| null` |
| `Game.Session.getPublicMap()` | 無 | `{ width, height, nodes, edges } \| null`（選國畫面用之公開開局地圖視圖；若已有動態狀態則回傳動態歸屬視圖） |
| `Game.Session.getPerceivedMap()` | 無 | `{ width, height, nodes, edges } \| null`（D-029 遊戲畫面專用之**玩家認知地圖視圖**：本國領土即時反映，他國叛變割據與新國僅於對應傳報抵達 `perception.intel` 後才更新，零真相鍵） |
| `Game.Session.getPublicCountryList()` | 無 | `Array<{ id, name, rulerName, tier, tierTitle, color, oneLiner }>` |
| `Game.Session.getPublicCountryProfile(countryId)` | `countryId: string` | 完整公開國家檔案物件（見第三節），找不到回傳 `null` |
| `Game.Session.confirmSelectCountry(countryId)` | `countryId: string` | `{ ok, code, message, saveInfo?, startedGame?, turnState? }` |
| `Game.Session.loadExistingSave()` | 無 | `{ ok, code, message, data, turnState?, meta }`（重建開局世界並比對 `worldHash` 後套用 `dynamicState`） |
| `Game.Session.advanceOneMonth()` | 無 | 推進並原子寫入 1 個月：`{ ok, code, message, monthsAdvanced, arrivedIntel, stopReasons, turnState, saveInfo }` |
| `Game.Session.fastForward()` | 無 | 逐月原子寫入並快轉直到停下條件 `(a)~(e)` 成立：`{ ok, code, message, monthsAdvanced, arrivedIntel, stopReasons, turnState, saveInfo }` |
| `Game.Session.getTurnState()` | 無 | 玩家認知之當前主畫面狀態（年月、季節旗標、本國糧倉描述、本國既有盟約期限、情報筆數、停下原因、存檔資訊），未開局回傳 `null` |
| `Game.Session.getPlayerIntel(options?)` | `{ limit?: number, countryId?: string }` | 已抵達玩家之情報條目陣列（由新到舊，附 `source` 與 `asOf`，不含未抵達事件與真相欄位） |
| `Game.Session.getLastStopReasons()` | 無 | `Array<{ code, label, eventId }>`（最近一次操作之停下原因清單） |
| `Game.Session.getCourtView()` | 無 | 玩家國朝廷公開總覽（國君、攝政、繼承人、在職大臣公開檢視、已抵達徵兆、可加封空邑、待審人才數與進行中調查數），未開局回傳 `null` |
| `Game.Session.getMinisterDetail(ministerId)` | `ministerId: string` | 單一大臣公開檢視及關聯之近期奏報與進言，找不到回傳 `null` |
| `Game.Session.getCourtReports(options?)` | `{ ministerId?, verifyStatus?, limit? }` | 玩家國已呈現之大臣奏報列表（由新到舊，含驗證狀態，不含說謊真相鍵） |
| `Game.Session.getCourtAdvices(options?)` | `{ category?, ministerId?, limit? }` | 玩家國大臣進言列表（僅含進言內容、進言者戰績、親疏分級與表面獲利對象） |
| `Game.Session.getCandidates()` | 無 | `{ talentPool: Array, selfRecommended: Array }`（僅公開履歷與基本資料，不含真人才／騙子／間諜真相） |
| `Game.Session.getInvestigations()` | 無 | `{ active: Array, completed: Array }`（已結案僅回傳調查官之描述性結論，事後不驗證） |
| `Game.Session.executeCourtCommand(cmd)` | `{ type, ... }` | 執行 7 類朝廷命令之一，原子驗證並單次寫檔；4A/D-034 新增回傳 `receipt`（含數值變化與大臣性格反應） |
| `Game.Session.getDashboardView()` | 無 | D-034 國情總覽面板（帳面府庫／存糧／兵冊／城池數／月稅合計；奏報失真民心與士氣含可信度；每月變化摘要與極簡趨勢） |
| `Game.Session.getCityListView()` | 無 | D-034 我國城池清單（排名、類型、月稅／年糧／兵源貢獻、守軍、城防等級、戰略意義與失城後果） |
| `Game.Session.getNodeInspectView(nodeId)` | `nodeId: string` | D-034 地圖點城詳情（本國同城池清單；他國依認知地圖與情報顯示，無情報顯示「不詳」） |
| `Game.Session.getStateOpsView()` | 無 | 4A 內政／軍事／外交選單選項（含可行性、代價預估、灰掉原因、待回應使節與群臣方針建議） |
| `Game.Session.getMarchRoutes(targetNodeId, originNodeId?)` | `string, string?` | 計算出發點至目標節點之前 $K$ 條可行行軍路線與當月預估行軍月數 |
| `Game.Session.previewCommand(scope, cmd)` | `'court'\|'state', Object` | D-034 下令前預覽（純邏輯、零真相鍵：數值變動方向、風險提示、預估見效月數） |
| `Game.Session.executeStateCommand(cmd)` | `{ type, ... }` | 原子執行 4A 內政（6 類）／軍事（3 類）／外交（6 類）命令，寫檔前經 full 驗證並回傳 D-034 `receipt` |
| `Game.Session.getMonthlyHighlights()` | 無 | D-035 本月要事（`top3` 置頂與 `collapsed` 收起，所有標題 ≤ 24 字，純函式排序） |
| `Game.Session.getCourtCardsView()` | 無 | D-036 朝堂重臣前 6 位（`top6`）與其餘群臣（`others`），含四派系印章色、一行純認知標籤與首屏 ≤ 80 字簡介 |
| `Game.Session.getCourtGraphView()` | 無 | D-036 朝廷認知關係圖資料與座標（僅玩家已知／傳聞關係，傳聞附可信度，零真相鍵） |
| `Game.Session.getDiplomacyGraphView()` | 無 | D-036 列國認知關係圖資料與座標（同盟／交戰／敵對／猜忌／親善與最近原因；他國之間依延遲規則，無情報標「不詳」） |
| `Game.Session.getMemorialsView()` | 無 | D-037 待批奏章（0～2 份）與近期歷史（已去真相鍵，每項附兩層預覽） |
| `Game.Session.previewMemorialOption(memorialId, optionId)` | `string, string` | D-037 兩層預覽（即時帳面確切數值＋延遲僅公開說明；一般版與奸臣版逐字一致） |
| `Game.Session.resolveMemorial(memorialId, optionId)` | `string, string` | D-037 原子批閱奏章（寫檔前 full 驗證，回傳含滿意／不滿名單與即時變化之回執） |
| `Game.Session.clearSave()` | 無 | 無回傳值（移除現有存檔、已選國家與動態狀態） |
| `Game.Session.getLastError()` | 無 | `string \| null` |

### 6.2 `Game.AIClient`（設定頁與通用 OpenAI 相容連線測試，D-020）
| 函式名稱 | 參數 | 回傳值 |
|---|---|---|
| `Game.AIClient.saveSettings(endpointUrl, apiKey, modelName)` | `endpointUrl: string, apiKey: string, modelName: string` | `boolean`（是否成功寫入本機儲存） |
| `Game.AIClient.loadSettings()` | 無 | `{ endpointUrl: string, apiKey: string, modelName: string }` |
| `Game.AIClient.getDailyUsage()` | 無 | `{ date: 'YYYY-MM-DD', count: number }` |
| `Game.AIClient.validateEndpointUrl(rawUrl)` | `rawUrl: string` | `{ ok: boolean, cleanedUrl: string, reason: string\|null }` |
| `Game.AIClient.testConnection(overrideEndpoint?, overrideApiKey?, overrideModel?)` | 選填覆蓋值 | `Promise<{ ok, category, statusCode, title, detail, usage }>` |

**AI 服務連線測試、安全性與額度說明（D-020）**：
- **通用 OpenAI 相容格式**：對 `{端點網址去掉結尾斜線}/chat/completions` 發送 `POST` 請求，標頭帶 `Authorization: Bearer <金鑰>`，內容為 `{ model, messages, max_tokens: 8 }`。
- **端點協議限制**：僅允許 `https://` 網址，以及本機開發用之 `http://localhost` 與 `http://127.0.0.1`；其他 `http://` 網址一律於發送前拒絕（`INVALID_ENDPOINT`）。
- **舊版鍵清理**：載入時自動刪除舊版 Gemini 專用鍵（`spring_autumn_gemini_api_key`、`spring_autumn_gemini_model`、`spring_autumn_gemini_daily_usage_v1`），不自動搬移，亦不觸及無關鍵。
- **錯誤分類與去敏**：回傳分類包含 `SUCCESS`、`INVALID_KEY`（401/403）、`RATE_LIMIT`（429）、`INVALID_MODEL`（404，或 400 且伺服器訊息提到 `model`）、`CORS_BLOCKED`、`NETWORK_ERROR`、`CORS_OR_NETWORK_UNKNOWN`、`OTHER_ERROR`。錯誤訊息摘要會先將金鑰字串與常見金鑰前綴（`AIza`、`sk-or-`、`sk-`、`gsk_`）遮蔽，絕不出現在畫面摘要或主控台。
- **本機每日計數**：依瀏覽器本機日期（`YYYY-MM-DD`）重置，僅為**本機估算計數**，不等於各服務商官方配額重置時間。每次正式發送測試請求皆計入 `1` 次（D-010）。
- **CORS 與網路失敗區分方式**：當第一次 `fetch` 拋出 `TypeError` 時，系統立即對同一個 API 網址發送一次不帶金鑰的 `fetch(url, { mode: 'no-cors' })` 探測請求（**此探測不計入每日請求次數**）：若取得 `opaque` 回應則代表網路可達目標端點，原本失敗判定為「被 CORS 擋（`CORS_BLOCKED`）」；若探測同樣失敗則判定為「網路失敗（`NETWORK_ERROR`）」；其餘無法區分情形則回報「CORS 或網路問題（無法區分）（`CORS_OR_NETWORK_UNKNOWN`）」。

---

## 七、存檔格式與驗證規則（`Game.Storage`）

### 7.1 存檔介面契約（可替換驅動）
- 驅動方法：`{ save(key, rawString), load(key), exists(key), remove(key) }`，透過 `Game.Storage.setDriver(driver)` 抽換；預設使用 `logic/storage_local.js`。
- 寫入流程：在記憶體中組裝並驗證 `payload`、計算標準化序列化與檢查碼、檢查 UTF-8 長度（超過 `4MB` 設定 `sizeWarning: true`），全部通過後才呼叫底層驅動單次寫入（D-011）。

### 7.2 存檔封套結構（第四階段 A 起：`schemaVersion = 4`，D-021；不遷移舊存檔）
```json
{
  "schemaVersion": 4,
  "savedAt": "2026-12-06T08:00:00.000Z",
  "checksum": "A1B2C3D4",
  "payload": {
    "inputSeed": "CHUNQIU_001",
    "actualSeed": "8c3f1a904e2b7d11",
    "attempt": 0,
    "generatorVersion": "1.0.0",
    "worldHash": "19F0E2A4",
    "playerCountryId": "C01",
    "year": 1,
    "month": 4,
    "dynamicState": {
      "year": 1,
      "month": 4,
      "absMonth": 4,
      "turnIndex": 1,
      "lastSettled": { "year": 1, "month": 3, "absMonth": 3 },
      "monthFlags": { "season": "春", "isWinter": false, "isRainy": false, "isFarmBusy": true, "isHarvest": false },
      "countries": {},
      "alliances": [],
      "truthEvents": [],
      "perception": { "intel": [], "knownRelations": { "allyIds": [], "enemyIds": [] }, "countrySnapshots": {} },
      "pendingTriggers": [],
      "lastStopReasons": [],
      "nextEventSeq": 1
    }
  }
}
```
- `checksum`：對 `Game.Serialize.canonicalStringify(payload)`（所有物件鍵排序後序列化）計算純 JS IEEE 802.3 **CRC32**（僅偵測損壞，不防蓄意竄改，D-013）。
- `generatorVersion` 與 `worldHash`：第二階段沿用第一階段世界生成（`GENERATOR_VERSION = '1.0.0'`）；讀檔重建開局世界並驗證 `worldHash` 與 `dynamicState` 完整性後才套用動態狀態。

### 7.3 讀檔錯誤碼
`NOT_FOUND`（無存檔）、`PARSE_ERROR`（JSON 損毀）、`INVALID_STRUCTURE`（缺關鍵欄位或動態狀態驗證失敗）、`VERSION_MISMATCH`（`schemaVersion` 不符）、`CHECKSUM_MISMATCH`（CRC32 不符）、`GENERATOR_MISMATCH`（`generatorVersion`、`actualSeed`、`attempt` 或 `worldHash` 不符）、`OK`（成功）。

---

## 八、第二階段回合與事件資料結構

### 8.1 曆法與當月旗標（`monthFlags`，D-006、D-024）
- 基礎曆法常數沿用 `Game.Balance.DEFAULT_CONST`（`MONTHS_PER_YEAR=12`、`START_MONTH=3`、`HARVEST_MONTH=9`、`WINTER_MONTHS=[11,12,1]`、`SEASON_COEF`、`REF_SEASON`、`FOOD_PER_CAPITA`）。
- 第二階段常數表 `Game.Turn.DEFAULT_CONST` 定義 `SEASON_MONTHS`（春 2~4、夏 5~7、秋 8~10、冬 11~1）、`RAINY_MONTHS=[5,6]`、`FARM_BUSY_MONTHS=[4,5,9]`、人口增減率、事件機率／影響、情報延遲、停下門檻與觸發類型列舉。
- 時鐘語意：開局停在第 1 年 3 月初（`turnIndex=0`），按「下一月」先結算當月（依 D-007：收成入倉→扣口糧→月底存量→人口變動→事件與情報抵達→重決策觸發→停下判定），驗證與存檔通過後時鐘進入下月初。

### 8.2 真相事件（`dynamicState.truthEvents[]`，僅存於閉包與存檔，畫面層不可存取）
| 欄位 | 型態 | 意義 |
|---|---|---|
| `id` | `string` | 決定性事件編號（如 `'E_0001'`） |
| `type` | `string` | `HARVEST_BUMPER` / `HARVEST_POOR` / `FLOOD` / `DROUGHT` / `PLAGUE` / `FAMINE` / `ALLIANCE_EXPIRED` |
| `year` / `month` / `absMonth` | `number` | 事件發生時間 |
| `countryId` / `secondaryCountryId` / `nodeId` | `string \| null` | 主要國家、締約另一方（僅盟約到期）與地點節點 |
| `severity` | `1 \| 2 \| 3` | 真相數字嚴重度（絕不輸出至玩家認知） |
| `cause` | `string[]` | 造成此事件的結構化條件清單 |
| `truthData` | `Object` | 真相影響細節（收成倍率、糧食／人口增減等） |
| `publicSummaryData` | `Object` | 公開敘事之結構化來源（含 `levelLabel`：`'輕微'|'顯著'|'重大'`，D-023） |
| `delayMonths` / `arriveYear` / `arriveMonth` / `arriveAbsMonth` | `number` | 依 `balance_travel`（`REF_SEASON`）換算之情報延遲與抵達月（涉及本國為 `0`） |

### 8.3 玩家認知條目（`perception.intel[]`）與快照（`perception.countrySnapshots`）
- `intel[]` 每筆含：`intelId`、`eventId`、`eventType`、`source`（第二階段僅 `'傳報'`）、`asOf: { year, month }`、`arrivedAt: { year, month }`、`countryId`、`countryName`、`secondaryCountryId`、`secondaryCountryName`、`nodeId`、`nodeName`、`levelLabel`、`summary`（純由 `publicSummaryData` 模板生成，D-023）。
- `countrySnapshots[playerId]` 每月更新本國描述性糧倉文字（無精確數字），且開局起即記錄本國參與盟約的到期年月（含名存實亡盟約，由 `rng.fork('treaties_init')` 派生）。
- `countrySnapshots[otherId]` 開局為 `UNKNOWN`，僅於該國情報抵達時更新，且 `asOf` 等於該情報之 `asOf`（絕不每月從真相同步）。
- 停下條件 `(d)` 之「盟國／敵國」嚴格讀取 `perception.knownRelations`（源自開局公開檔案並隨已抵達盟約到期更新），僅於本國當月觸發或觸發事件於本月抵達時停下。

### 8.4 待決觸發條目（`dynamicState.pendingTriggers[]`）
由純函式 `Game.Turn.collectRedecisionTriggers(prevState, nextState, monthEvents, TURN_CONST)` 產出：`{ countryId, triggerType, eventId, year, month }`，其中 `triggerType` 列舉為 `'FAMINE'`、`'SEVERE_DISASTER'`、`'ALLIANCE_EXPIRED'`、`'RULER_DEATH'`、`'REBELLION'`（第三階段仍只記錄不呼叫 AI）。

---

## 九、第三階段朝廷、奏報、叛變與繼承資料結構（D-025～D-028）

### 9.1 朝廷初始化與真相隔離（D-025）
- 於 `initDynamicState` 以 `rng.fork('court_init')` 決定性派生各主要國之國君、繼承人與 `5~9` 位大臣，不改世界生成（`GENERATOR_VERSION` 維持 `'1.0.0'`）；背景小邦無朝廷（D-022）。
- 必須與第一階段 `internalRisks` 一致：`risk_regent` 必生高兵權野心權臣、`risk_succession` 必生幼主或野心兄弟、`risk_clan` 必生高不滿宗親、`risk_unrest` 必生貪鄙小人並抬升全朝不滿。
- 第三階段真相專屬鍵（嚴禁出現於 `perception` 與 `Session` 公開檢視）：`ability`、`loyalty`、`ambition`、`integrity`、`troopShare`、`grievance`、`ties`、`foreignTie`、`trueArchetype`、`rebelPressure`、`trueIdentity`、`isLie`、`distortionType`、`beneficiaryId`、`trueMotive`、`isAccurate`、`isFalseAccusation`、`isTruthful`。畫面層僅取得描述性分級（如兵權「頗重」、親疏「往來甚密」）與公開形象（`TWO_FACED` 外顯與 `LOYAL_UPRIGHT` 同為「忠直之臣」）。

### 9.2 大臣奏報與進言（D-027）
- **早到理由**：大臣擁有私人消息管道，因此部分遠方事件可由大臣先奏報，最多比「傳報」提早 `MINISTER_REPORT_LEAD_MONTHS`（預設 1）個月抵達，且**絕不得早於事件發生的月份**。
- 準確率為 `f(ability)` 加模板修正；低操守或涉及其 `foreignTie` 主子時會以四種方式扭曲：`exaggerate`（誇大）、`downplay`（淡化）、`conceal`（隱瞞）、`fabricate`（捏造）。
- 同事件之「傳報」抵達後自動核實大臣奏報，捏造奏報於 `FABRICATE_VERIFY_DELAY_MONTHS` 月無傳報佐證時自動判錯，結果累積至大臣 `reportStats: { correct, wrong, unverified }`。
- 調查（`INVESTIGATE`）耗時 `INVESTIGATE_MONTHS` 月，僅產出描述性分級結論（不給數字），調查官可說謊且**事後不驗證**，玩家須藉其奏報戰績自行判斷。

### 9.3 叛變、割據獨立與政變（D-026、D-028）
- 8 項徵兆：`S_TROOPS`、`S_FIEF`、`S_KIN`、`S_ABSENT`、`S_ENVOY`（含他臣誣告可能）、`S_FACTION`、`S_PRIVATE`、`S_RITUAL`。
- **有跡可循閘門（D-026）**：叛變前至少須有 `REBEL_MIN_SIGNS`（預設 2）個**不重複代碼且非誣告**的該叛臣徵兆已抵達玩家，且最早一個早於叛變 `≥ SIGN_LEAD_MONTHS`（預設 3）個月，否則延後至滿足為止。本國大臣首次累積滿 `REBEL_MIN_SIGNS` 個有效徵兆當月觸發一次預警停下（「某某異動跡象已多」）。
- **單國叛變冷卻**：任一國家發生割據或政變（含逼宮）後，`REBEL_COUNTRY_COOLDOWN_MONTHS`（預設 36）個月內該國不得再觸發叛變；冷卻期間徵兆照常累積於 `minister.signLedger`，期滿後仍須符合 D-026。測試 25 驗證單國十年內叛變次數 `≤ REBEL_PER_COUNTRY_DECADE_MAX`（3）。
- **第三階段校準常數（`logic/court_const.js`）**：
  - `REBEL_THRESHOLD = 56`（第三階段校準值；原草案值 `62`）
  - `SIGN_P_HIGH = 44`（第三階段校準值；原草案值 `48`）
  - `REBEL_OPPORTUNITY_PROB = 0.45`（第三階段校準值；原草案值 `0.32`）
  - `REBEL_COUNTRY_COOLDOWN_MONTHS = 36`（第三階段新增；防單國連環政變）
  - `COURT_HISTORY_KEEP_MONTHS = 24`、`MAX_SAVE_BYTES_TARGET = 400000`（第三階段新增；存檔修剪與 400KB 上限）
- **存檔歷史修剪**：已驗證奏報、進言、已結案調查、玩家文字徵兆及離任大臣細節僅保留最近 `COURT_HISTORY_KEEP_MONTHS`（24）個月；AI 國徵兆與 D-026 門檻由精簡 `minister.signLedger` 永久追蹤，奏報戰績以計數永久保存於 `minister.reportStats`，非待審候選人即時清理（統計存於 `talentStats`）。
- **割據與政變分支**：持有 `≥ 1` 個非國都封地且全國主要國總數未達 `MAX_TOTAL_MAJOR_COUNTRIES`（35）時，取封地最大連通子圖獨立為新國（存於 `dynamicState.dynamicCountries`，結構相容主要國、由既有命名器派生不重複國名、與原宗主互為敵對）；無封地或達國家上限時改走宮廷政變（AI 國野心兄弟廢君自立、權臣攝政並設 `ruler.isPuppet = true`；玩家國改走「逼宮」）。

### 9.4 已知限制（第三階段限定）
- **玩家國逼宮限制**：第三階段不廢黜玩家國君，玩家國發生無封地政變時一律改為「逼宮」——叛臣兵權增加 `COUP_TROOPS_GAIN`，且玩家對該臣下達 `STRIP_POWER`、`PUNISH`、`DISMISS`（含減兵權）命令於 `COUP_LOCK_MONTHS` 個月內一律失敗並回傳原因（`COUP_LOCKED`）。玩家被廢與流亡轉折留待第六階段實作。
- **AI 國省容量設計**：AI 國完整運行大臣數值、徵兆、壓力、繼承、叛變與簡易規則命令，但不生成文字奏報與文字進言（僅玩家國生成），以維持 120 月存檔低於 `MAX_SAVE_BYTES_TARGET`（600,000 位元組）。

---

## 九之一、第四階段 A 與 D-034 戰爭、內政、外交、方針與回饋資料結構（D-030～D-034）

- **存檔版本與加速**：`SCHEMA_VERSION = 4`（不遷移舊存檔）；`logic/serialize_fast.js` 提供與第一階段凍結檔 `logic/serialize.js` 逐位元組一致之零配置 `utf8ByteLength` 與串流 `crc32`；`stepOneMonth` 內部採不可變歷史結構共享與增量驗證，**每次寫檔前一律執行完整 `validateDynamicState`**（D-011）。
- **動態國力（`dynamicState.countries[cid]` 新增）**：沿用既有 `foodStock`、`population`、`troops`、`foodYield`；新增 `morale`（0~100）、`publicOrder`（0~100）、`treasury`（≥0）、`credit`（0~100）、`pendingHarvestBonus`、`eliminated`、`eliminatedAtAbsMonth`、`lastDirectiveDecideAbsMonth`、`lastTaxAbs`、`farmYear`、`farmCount`、`warStats`。
- **背景小邦（D-022 只增不改）**：第一階段 `world.truth.minorStates` 不動；動態狀態存於 `dynamicState.war.minors[mid] = { troops, eliminated }`。
- **城池派生經濟（D-034，不改第一階段節點）**：`dynamicState.war.nodeEconomy[nodeId] = { pop, foodYield, weight }`，開局由 `actualSeed` 依節點類型權重（都 3.0／邑 1.8／關 1.0）決定性分配，保證各國城池月稅加總 === 國家月稅總收入、年糧加總 === `foodYield`、人口加總 === `population`。
- **戰爭、外交與方針（`dynamicState.war`）**：含 `armies[]`、`sieges{}`、`wars[]`、`truces[]`、`proposals[]`、`recognizedRebels{}`、`directives{}`、`directiveHistory[]`、`fortify[]`、`nodeDefenses{}`、`lastMonthLedger`（玩家月度變化精確帳本）、`playerHistory[]`（近 24 月極簡趨勢）、`playerFallen`。
- **4A 真相專屬鍵（`Game.War.DEFAULT_CONST.WAR_TRUTH_ONLY_KEYS`）**：`nodeDefenses`、`treasury`、`morale`、`publicOrder`、`credit`、`personality`、`directives`、`directiveHistory`、`supplyMonths`、`commandingArmyId`、`trueCasualties`、`trueOutcome`、`prestigeShare`、`warReports`、`fieldShareGain`、`generalId`（嚴禁出現於 `perception`、地圖模組與公開視圖；帳面公開鍵改以 `ledgerTreasury`、`assignedTroopPct` 等區隔，民心／士氣則以 D-027 奏報失真呈現）。

---

## 九之二、4A+ 遊戲體驗資料結構（D-035～D-037）

- **存檔版本相容**：維持 `SCHEMA_VERSION = 4`；讀入舊 4A 存檔時由 `Game.Exp4ap._session.ensure4apState` 決定性補齊 `state.memorials`、`perception.courtRelations`、`perception.diplomacyEdges` 與大臣 `factionId`/`recentActions`。
- **公開派系與認知關係**：每位在職大臣具公開 `factionId`（`royal`/`military`/`clan`/`scholar`）與 `recentActions[]`（最多 5 筆公開摘要）；`court_view.js` 之 `closeTies` 與 `closeContacts` 統一改讀 `perception.courtRelations`（零未揭露 `m.ties` 外洩）；列國圖讀 `perception.diplomacyEdges`（開局源自 `world.public`，後續僅依已抵達 `perception.intel` 更新，無情報標「不詳」）。
- **奏章系統（`dynamicState.memorials`，不寫入 `truthEvents`）**：含 `active[]`（上限 2）、`history[]`（保留近 24 月）、`delayedEffects[]`、`recentNotices[]`（保留近 24 月）、`cooldowns{}`、`stats`、`nextSeq`。
- **4A+ 真相專屬鍵（`Game.Exp4ap.DEFAULT_CONST.MEMORIAL_TRUTH_ONLY_KEYS`）**：`hiddenMotive`、`hiddenBeneficiaryId`、`isSchemerVariant`、`schemerEffect`、`secretDelayedSpec`、`isTrueSpy`、`isFalseCharge`（同模板一般版與奸臣版之預覽與回執文字逐字完全一致）。

---

## 九之三、4A++ 試玩回饋修正資料結構（D-038～D-041）

- **存檔版本相容**：維持 `SCHEMA_VERSION = 4`；讀入舊 v4 存檔時由 `ensure4apState` 補齊 `dynamicState.audience`（含 `lastHeldAbsMonth`、`current`、`deferred`、`history`、`cooldowns`、`stats`、`nextSeq`，歷史保留近 24 月）。
- **新增公開門面（`logic/session_4app.js`，`session.js` 零改動）**：`openAudience()`、`getAudienceView()`、`previewAudienceItem(itemId, decision)`、`decideAudienceItem(itemId, decision)`、`closeAudience()`、`getCourtColumnsView()`、`getDiplomacyColumnsView()`、`getDiplomacyCardsView()`。
- **地圖板塊與迷霧（D-041）**：`buildPerceivedMapView` 純依 `perception` 與 `MAP_VISIBLE_HOPS`（2）推導 `node.intelKnown`；`logic/map_plates.js` 以記憶體快取完整外框 Voronoi 板塊，不寫入存檔、不影響 `worldHash`。

---

## 十、假設（規格補充與假設清單）

1. **常數表與 S4 掃描範圍**：`PLAYABILITY_CHECK.md` 第 7 節常數表本身必然包含門檻數字，而第 8 節與 S4 要求檢查器原始檔除 `0`、`1`、`-1` 外不得有數字字面值。採分離檔案處理：`logic/balance_const.js` 只放 `DEFAULT_CONST` 純資料，S4 掃描 `logic/balance_travel.js`、`logic/balance_metrics.js`、`logic/balance_public.js`、`logic/balance_paths.js`、`logic/balance_country.js`、`logic/balance_check.js`。
2. **`Enemies(c)` 為空時的 `Fort(c)` 與 A7**：第 1.5 節定義 `Fort(c)` 為各 `Enemies(c)` 到國都最短路徑之山地／關隘比例平均；假設 `Enemies(c)` 為空時 `Fort(c) = 0`（避免除零），且 A7（兵力多於最強敵國 × `TROOP_ADV_RATIO`）不觸發。針對 B4（純好牌：大國糧多、險要、有盟友、無強敵、無內憂），「無強敵」指沒有觸發 D1 的強敵。
3. **可及方向性與 `W4`／`C9`／`P3`／`P6`**：依第 1.2 節定義，`Enemies(x)` 採 `T(a→x) ≤ THREAT_REACH_MONTHS`；`TrueAllies(c)` 與 `Potential(c)` 採 `T(x→c) ≤ ALLY_REACH_MONTHS`；`C9`、`P3`、`P6` 採 `T(c→x) ≤ THREAT_REACH_MONTHS`；`W4` 夾縫小邦檢視 `Enemies(c)` 與雙向可觸及主要國聯集中的強國數量。
4. **名存實亡盟約與 `Potential(c)`**：為避免 B6（假盟約）因共有敵人而被誤算為 P2，假設「名存實亡的盟約」仍屬「目前已結盟」，故既不在 `TrueAllies(c)` 也不在 `Potential(c)`；且 `Potential(c)` 與 `P6` 要求之「真相中不敵對」採雙向皆無敵對與世仇。
5. **背景小邦參與範圍**：40~80 個背景小邦參與 `W1`（地圖連通）、`W2`（不重名）、`C9`（可觸及國家數）與 `P3`（可併吞對象，含可選之 `protectorId` 與 `protectorSincere`）；不計入主要國專用檢查（`W0`、`W3`~`W8`、`C1`~`C8`）。
6. **P5（強敵互相牽制）判定**：從 `Enemies(c)` 依兵力由大到小取前兩名（同兵力以國 ID 字典序破平），需兩國在真相中彼此敵對或世仇，且兵力比落在 `[1 / MUTUAL_DETER_RATIO, MUTUAL_DETER_RATIO]`。
7. **`MAX_REGEN_ATTEMPTS` 上限邊界**：`attempt = 0` 為初次生成，`1..MAX_REGEN_ATTEMPTS` 為重生次數；若嘗試至 `MAX_REGEN_ATTEMPTS` 仍失敗即停止並回報錯誤。
8. **`file://` 下分辨 CORS 與網路失敗**：第一次 `fetch` 拋出 `TypeError` 時，對同一網址發起一次不帶金鑰的 `fetch(url, { mode: 'no-cors' })`（不計入每日次數）：拿到 `opaque` 回應判為「被 CORS 擋」，同樣失敗判為「網路失敗」，無法區分時顯示「CORS 或網路問題（無法區分）」。
9. **文件輕微差異與優先順序**：`PROJECT_BRIEF.md` 僅禁止金鑰輸出主控台，而 `PLAYABILITY_CHECK.md` S2 禁止 `/logic` 出現任何 `console.log`。依文件優先順序採較嚴格的 S2，`/logic` 完全禁用 `console.log`；`Date` 僅允許於存檔時間戳記檔（`storage_interface.js`）與 `ai_client.js`（本機每日計數重置），兩者列入 `scan.sh` 白名單且絕不被世界生成呼叫。
