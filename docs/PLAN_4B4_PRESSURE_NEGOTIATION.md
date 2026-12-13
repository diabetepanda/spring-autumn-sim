# 實作計畫：4B-4「壓迫感與談判」

- **基準版本**：`main` `a064cca`（測試 1～79 全過，`tests/scan.sh` 通過，worldHash = `C19D4BCC`）
- **日期**：2026-12-13
- **對應決策編號**：`D-065` ～ `D-071`（追加至 `docs/DECISIONS.md`）
- **測試執行環境**：JavaScriptCore（`jsc`）與 `tests/scan.sh`（測試 44 於 headless 維持跳過）；不 commit、不 push。

---

## 一、鐵則遵守

1. 純 HTML/CSS/JS，沿用 `window.Game` 命名空間，絕不使用 `import`/`export`/`require(`。
2. `/logic/` 絕不碰 DOM、`console.log` 或 `alert(`；常數獨立置於 `*_const.js`（深凍結）；談判台詞模板獨立置於 `logic/negotiation_templates.js`。
3. 真實值（truth）與玩家感知值（perceived）嚴格分離；`state.perception`、`mapView` 與 `ui/map_*.js` 不含任何真相鍵（包含 `patience`、`bottomLine`、`covetScore`、`trueTroops`、`powerRatio`、`envoyAbility`）。
4. 不動凍結檔：`serialize.js`、`rng.js`、`balance_*.js`、`worldgen*.js`、`mapgen*.js`、`stateprofile.js`、`naming.js`；亦不動 `logic/session.js`（389 行）與 `logic/court_const.js`。
5. 不放寬、刪除或跳過任何既有測試（測試 1～79 全過）。
6. 單檔 ≤ 400 行，接近 380 行者拆檔（`ui/screen_select.js` 拆出 `ui/screen_select_profile.js`），拆後各自 ≤ 340 行。
7. 隨機一律使用 `Game.RNG.createRng(...).fork(...)`；專案內零 API 金鑰；台詞全由模板組成。

---

## 二、檔案清單與預估行數

### 新增檔案

| 檔案路徑 | 預估行數 | 職責摘要 |
|---|---:|---|
| `logic/pressure_const.js` | ~175 | A1～A3 亂世程度、覬覦分數、屯兵預警、勒索與真相鍵常數表（深凍結） |
| `logic/pressure_covet.js` | ~220 | A1 覬覦分數（財富、弱勢、邊防空虛、舊仇／背盟、低信譽、相鄰）與同時對玩家開戰上限 |
| `logic/pressure_engine.js` | ~320 | A2 屯兵預警（2～4 月、情報誤差／漏報、玩家增防重評）、勒索使者、條款執行與開戰推進 |
| `logic/pressure_view.js` | ~185 | 純感知壓迫視圖、地圖屯兵投影、本月要事匯入（零真相鍵） |
| `logic/negotiation_const.js` | ~155 | B1～B6 談判回合數、五行動參數、虛張聲勢、耐心／底線與估計區間常數表（深凍結） |
| `logic/negotiation_templates.js` | ~255 | 春秋口吻談判台詞模板庫（依性格語氣 × 三場合 × 各階段，≥ 70 句，純資料） |
| `logic/negotiation_engine.js` | ~325 | B1～B5 通用談判引擎（勒索／議和／結盟、五行動、耐心歸零破裂、虛張聲勢與信譽扣除） |
| `logic/negotiation_view.js` | ~195 | B3/C1 純感知談判視圖（AI 耐心估計區間、底牌提示、風險提示、台詞與行動按鈕） |
| `ui/panel_pressure.js` | ~210 | C2 屯兵預警卡、勒索使者卡與頂部緊急提醒條 |
| `ui/panel_negotiation.js` | ~260 | C1 談判一屏覆蓋層（春秋台詞、耐心估計條、底牌提示、風險提示、五行動按鈕） |
| `ui/screen_select_profile.js` | ~155 | 從 `ui/screen_select.js` 拆出之公開檔案檢視與開局佔位卡 |
| `tests/test_phase4b4_pressure.js` | ~320 | 測試 80～83（覬覦排序、屯兵誤差／重評、勒索四結局、開戰上限、存讀檔往返與決定性） |
| `tests/test_phase4b4_negotiation.js` | ~320 | 測試 84～86（通用談判／耐心歸零／快轉停下、虛張聲勢與 C-1 逾期、A4 三程度 10 年統計） |
| `tests/tests_runner_4b4.js` | ~75 | 4B-4 測試套件串接器（測試 80～86） |

### 修改檔案

| 檔案路徑 | 修改摘要 |
|---|---|
| `logic/namespace.js` | 新增 `Game.Pressure`、`Game.Negotiation` |
| `logic/directive_score.js` | `EXPAND` 改採 `Game.Pressure._covet.pickCovetTarget`（保留小邦擴張與上限控管） |
| `logic/directive_engine.js` | AI `EXPAND` 目標為玩家且未交戰時，先進入 2～4 月屯兵預警流程 |
| `logic/turn_const.js` | `STOP_REASON_CODES` 新增 `THREAT_MASSING`、`ULTIMATUM_RECEIVED`、`NEGOTIATION_TURN` |
| `logic/turn_stops.js` | 支援上述三種停下原因判定（每次屯兵只停一次） |
| `logic/turn_engine_helpers.js` | `initDynamicState` 寫入 `difficulty`；`stepWarMonth` 呼叫 `stepPressureMonth` 與剪枝 |
| `logic/turn_engine.js` | 傳遞進行中談判狀態 `negotiationWaiting` 至停下條件判定 |
| `logic/session_4ap.js` | `ensure4apState` 補齊壓迫與談判欄位；`validate4apState` 掃描 `PRESSURE_TRUTH_ONLY_KEYS` |
| `logic/session_helpers.js` | `buildTurnStateView` 輸出 `difficulty` 與 `difficultyLabel` |
| `logic/session_state.js` | `getStateOpsView` 掛載視圖；支援 `RESPOND_ULTIMATUM`／`START_NEGOTIATION`／`NEGOTIATION_ACTION`／`CLOSE_NEGOTIATION` |
| `logic/session_4app.js` | 包裝 `confirmSelectCountry` 傳入 `difficulty`，並暴露壓迫與談判便利門面 |
| `logic/event_rank.js` | 匯入屯兵預警、勒索與待回話談判至本月要事 |
| `logic/map_view.js` | 投影純感知 `massingWarnings` 供地圖繪製 |
| `ui/screen_select.js` | 拆檔並加入「亂世程度（太平／標準／亂世）」選擇器 |
| `ui/screen_game.js` | 掛接緊急警報條、談判覆蓋層與外交待決計數徽章 |
| `ui/panel_topbar.js` | 顯示亂世程度標籤與進行中談判按鈕 |
| `ui/panel_diplomacy_cards.js` | 掛載勒索／屯兵卡；C-1 `PEACE` 與 `ALLIANCE` 提議卡新增「進入談判」入口 |
| `ui/map_svg.js` / `ui/map_svg_layers.js` | 繪製邊境屯兵預警標記與「屯兵：X國約Y萬」標籤（零 S7 鍵） |
| `ui/experience_4app.css` | 談判覆蓋層、估計耐心條、風險提示、警報卡與難度選擇器樣式 |
| `index.html` / `tests/tests.html` / `tests/scan.sh` | 註冊新腳本與 `S3_TARGETS` |
| `docs/DECISIONS.md` / `docs/FILES.md` | 補齊 `D-065`～`D-071` 與檔案索引 |

---

## 三、新增 State 欄位（不改 `SCHEMA_VERSION` 與 `serialize.js`）

- `state.difficulty`: `'peaceful' | 'standard' | 'chaotic'`（預設 `'standard'`）
- `state.war.pressure`:
  - `nextSeq`: `{ massing, ultimatum, hostage, vassal }`
  - `massings`: `[]`（正在邊境屯兵之真相紀錄：`id, aggressorCid, targetCid, aiBorderNodeId, targetNodeId, startAbsMonth, readyAbsMonth, initialScore, baselineDefenseScore, plannedTroops, stopAlerted, missedInitially, status`）
  - `ultimatums`: `[]`（待決／已結之勒索：`id, massingId, fromCountryId, toCountryId, createdAbsMonth, expireAbsMonth, terms, status, openingQuote`）
  - `hostages`: `[]`（質子：`id, fromCountryId, toCountryId, startAbsMonth, expireAbsMonth, active`）
  - `vassals`: `[]`（稱臣納貢：`id, vassalCid, suzerainCid, startAbsMonth, expireAbsMonth, monthlyGoldRatio, active`）
  - `grudges`: `{}`（舊仇紀錄：`aiCid -> targetCid -> { score, lastAbsMonth, betrayalCount }`）
  - `cooldowns`: `{}`（各國與全局對玩家屯兵冷卻：`{ globalPlayerUntil, byCountry }`）
- `state.war.negotiation`:
  - `nextSeq`: `1`
  - `active`: 進行中之通用談判（含 `id, kind, status, fromCountryId, toCountryId, proposalId, ultimatumId, round, maxRounds, envoyId, envoyName, terms, termValue, truth: { patience, maxPatience, bottomLine, powerRatio, envoyAbility, intelQuality, toneGroup }, history: [], lastAiLine`）
  - `recentOutcomes`: `[]`（最近結案紀錄，上限 4 筆）
- `state.perception.massingWarnings`: `[]`（純感知屯兵預警，不含真實兵力與結束月）
- `state.perception.ultimatums`: `[]`（純感知勒索卡資料，不含隱藏耐心與底線）

---

## 四、決策規劃（D-065 起）

- `D-065`：亂世程度（太平／標準／亂世，預設標準）與開局傳參、存檔相容。
- `D-066`：A1 鄰國覬覦分數六因子加權抽選與同時對玩家開戰／威脅上限。
- `D-067`：A2 開戰前 2–4 月屯兵預警（情報誤差與漏報、單次僅停一次快轉、玩家增防重評撤兵）。
- `D-068`：A2 勒索使者流程（割城／納貢／質子／稱臣）與接受／拒絕／逾期開戰後果。
- `D-069`：B1–B3 通用談判引擎（勒索／議和／結盟、2–4 回合、五行動、隱藏耐心底線與估計區間）。
- `D-070`：B4 虛張聲勢機制與信譽（`credit`）扣除、B5 春秋模板台詞庫與 B6 `NEGOTIATION_TURN` 快轉停下。
- `D-071`：C1–C3 UI 整合（談判覆蓋層、屯兵／勒索卡、地圖屯兵位置與開局亂世選項）。

---

## 五、新測試清單（80～86）

- **測試 80**：覬覦分數六因子單調性與加權抽選驗證。
- **測試 81**：屯兵預警誤差隨情報品質收窄、低情報漏報、感知層零真相鍵、單次屯兵只停一次 `THREAT_MASSING`、玩家增防後 AI 重評放棄。
- **測試 82**：勒索四種結局（接受割城／納貢／質子／稱臣、拒絕開戰、逾期開戰、談判成交／破裂／撤回）與 `ULTIMATUM_RECEIVED` 停下。
- **測試 83**：同時對玩家開戰上限、亂世程度與新欄位在凍結 `serialize.js` 下存讀檔往返一致、同種子完全可重現。
- **測試 84**：通用談判三場合（勒索／議和／結盟）與五行動、耐心歸零破裂、真實與估計分離且隨使者／情報收窄、台詞變化度、`NEGOTIATION_TURN` 停快轉。
- **測試 85**：虛張聲勢成功與識破分支（識破破裂並扣 `credit`）；既有 C-1 `PEACE` proposal 3 個月逾期規則與升級談判相容性。
- **測試 86**：三種亂世程度 10 年統計門檻驗證（標準每十年預警 ≥ 2、勒索 ≥ 1、存活率 ≥ 75%，三級壓迫單調遞增，存檔 ≤ 600,000 B）。
