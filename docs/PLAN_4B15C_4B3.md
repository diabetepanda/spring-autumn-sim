# 實作計畫：4B-1.5 C 回合小修 ＋ 4B-3 合縱外交

- **基準版本**：`main` `d7f63d3`（測試 1～69 全過，`tests/scan.sh` 通過，worldHash = `C19D4BCC`）
- **日期**：2026-12-09
- **對應決策編號**：`D-056` ～ `D-064`（追加至 `docs/DECISIONS.md`）
- **實作順序**：先完成第一部分（C-1～C-6）並通過 jsc 全測與 Part 1 嚴格錨點，再進行第二部分（H-1～H-5）並通過 jsc 全測、`scan.sh` 與 Part 2 錨點。

---

## 一、鐵則與拆檔前置作業

1. **先拆 `logic/turn_engine.js`（現 379 行）**：將 `initDynamicState` 與 4A/4B 月度戰爭外交調度（`stepWarAndCoalitionMonth`）移入 `logic/turn_engine_helpers.js`，使兩檔皆 ≤ 260 行（遠低於 340 行上限）。
2. **不動凍結與禁漲檔**：
   - 第一階段凍結檔（`serialize.js`、`rng.js`、`balance_*.js`、`worldgen*.js`、`mapgen*.js`、`stateprofile.js`、`naming.js`）完全不動。
   - `logic/war_army_recall.js`（361 行）完全不動。
   - `logic/session.js`（389 行）完全不動（新門面掛於 `logic/session_4app.js`）。
3. **純 HTML/CSS/JS、`window.Game` 命名空間、邏輯層零 DOM、真相與認知嚴格分離、單檔 ≤ 400（≥380 必拆且拆後 ≤340）、不放寬既有測試（1～69）。**
4. **所有新增 `/logic/*.js` 皆加入 `index.html`、`tests/tests.html` 與 `tests/scan.sh` 的 `S3_TARGETS`。**

---

## 二、檔案清單與預估行數

### 第一部分（4B-1.5 C 回合小修：C-1～C-6）

| 檔案路徑 | 動作 | 預估行數 | 職責摘要 |
|---|---:|---:|---|
| `logic/exp4b15c_const.js` | 新增 | ~155 | C-1～C-6 專用常數表（深凍結，`Game.Exp4b15c.DEFAULT_CONST`） |
| `logic/diplomacy_peace.js` | 新增 | ~230 | C-1/C-2 附條件和談（單純停戰／割讓一城／賠款）、AI 對玩家建 pending 提議與冷卻、玩家回應與條款執行 |
| `logic/war_loot_report.js` | 新增 | ~260 | C-3 破城戰利品計算（安撫／劫掠結算卡）與 C-6 戰役戰報（議和／滅國總結） |
| `logic/court_rebel_est.js` | 新增 | ~165 | C-5 官員叛心區間估計（seeded RNG fork 偏移、必含真值、耳目收窄、不洩真值）、能力評等與賞罰預覽變化 |
| `ui/panel_war_settlement.js` | 新增 | ~165 | C-3 玩家破城戰後結算卡（安撫／劫掠按鈕）與 C-6 戰役戰報總結卡片 UI |
| `logic/turn_engine.js` | 拆改 | ~250 | 拆出初始化與戰爭月結輔助至 `turn_engine_helpers.js`，掛接求和停下／戰後結算 |
| `logic/turn_engine_helpers.js` | 修改 | ~210 | 承接 `initDynamicState`、`stepWarMonth`、擴充 `cloneStateForStep` 與歷史剪枝 |
| `logic/turn_const.js` | 修改 | ~175 | 新增 `STOP_REASON_CODES.PEACE_PROPOSAL_RECEIVED`、`POST_BATTLE_SETTLEMENT` |
| `logic/turn_stops.js` | 修改 | ~195 | 收到 AI 求和提議時快轉停下一次；玩家破城待結算時可提示（不破測試 16） |
| `logic/directive_engine.js` | 修改 | ~245 | C-1 修正第 84／115 行：對象是玩家時轉由 `diplomacy_peace.js` 建 pending 提議（附戰敗條件），AI 間流程與機率不變 |
| `logic/diplomacy.js` | 修改 | ~325 | `PROPOSE_PEACE` 與 `RESPOND_PROPOSAL(PEACE)` 委派 `diplomacy_peace.js`；議和結算呼叫 C-6 戰報 |
| `logic/diplomacy_cards.js` | 修改 | ~240 | 顯示待回應求和提議（條件、期限）、外交卡附條件求和按鈕 |
| `logic/war_conquest.js` | 修改 | ~235 | 破城觸發 C-3 戰利品／結算卡；滅國與失城計入 C-6 戰報 |
| `logic/war_battle_step.js` | 修改 | ~205 | 野戰與攻城傷亡累加至當前戰爭記錄（供 C-6 戰報） |
| `logic/assault_general_eval.js` | 修改 | ~265 | C-4 目標導向「出征適任分（0～100）」：能力先驗、兵種／地形相性、年齡、異動扣分與明細文字、不建議分區（純公開） |
| `logic/assault_recommend.js` | 修改 | ~340 | 依適任分排序、前三名排除重大異動／過老者，並輸出 `notRecommendedGenerals` |
| `logic/court_commands.js` | 修改 | ~265 | C-5 玩家 `REWARD(gift)` 套用強化後的玩家賞賜效果常數（不動 `court_const.js`，保持 AI 朝廷與測試 25/45 不變） |
| `logic/court_view.js` | 修改 | ~345 | 大臣公開視圖掛入 `rebelRiskEst`（區間）與 `abilityRating`（評等），零真相鍵 |
| `logic/character_tags.js` | 修改 | ~272 | 透傳 `rebelRiskEst` 與 `abilityRating` 至朝堂人物卡 |
| `logic/command_preview.js` | 修改 | ~290 | C-5 `REWARD`／`PUNISH` 預覽忠誠與叛心區間大約變化；支援 `RESOLVE_BATTLE_LOOT` 與附條件 `PROPOSE_PEACE` |
| `logic/state_view_4a.js` | 修改 | ~280 | 輸出 `pendingPeaceProposals`、`pendingLootCards`、`warSummaries` |
| `logic/event_rank.js` | 修改 | ~275 | 本月要事匯入待回應求和提議、戰後結算卡、戰役戰報 |
| `logic/session_4ap.js` | 修改 | ~192 | `ensure4apState` 補齊 Part 1 新存檔欄位（舊檔相容） |
| `logic/session_state.js` | 修改 | ~205 | 支援 `RESOLVE_BATTLE_LOOT` 命令執行 |
| `ui/panel_diplomacy_cards.js` | 修改 | ~215 | 待回應求和提議卡（對方、條件、和約期限、接受／拒絕）＋ 附條件求和選擇器 |
| `ui/panel_assault_advisor.js` | 修改 | ~195 | 顯示適任分（0～100）、各項加減分明細文字、以及「不建議出征」折疊／獨立區 |
| `ui/panel_court_cards.js` | 修改 | ~155 | 大臣卡顯示「能力評等」與「叛心估計區間」 |
| `ui/panel_military_tab.js` | 修改 | ~210 | 掛接戰後結算卡與最近戰役戰報區塊 |

### 第二部分（4B-3 合縱外交：H-1～H-5）

| 檔案路徑 | 動作 | 預估行數 | 職責摘要 |
|---|---:|---:|---|
| `logic/coalition_const.js` | 新增 | ~125 | H-1～H-5 全部常數（加盟機率、出兵限期、背約機率、AI 合縱條件與頻率上限、傳聞參數，深凍結） |
| `logic/coalition_engine.js` | 新增 | ~325 | H-1 發起合縱、H-2 盟軍強制出兵與分城履約、H-3 拖延／私和／違約判定、H-4/H-5 AI 合縱觸發與頻率上限 |
| `logic/coalition_view.js` | 新增 | ~245 | H-1 純感知加盟預估、H-2 聯軍進度視圖、H-4 純感知合縱傳聞產生器（絕不讀真相） |
| `ui/panel_coalition.js` | 新增 | ~235 | H-1 發起合縱操作表單（選目標、邀 1～3 國、分城約定）＋ H-2 聯軍進度面板 UI |
| `logic/diplomacy.js` | 修改 | ~340 | 新增 `PROPOSE_COALITION` 命令委派 `coalition_engine.js` |
| `logic/map_view.js` | 修改 | ~275 | H-2 輸出 `coalitionArmies`（盟國顏色、目標城與座標，零 S7 真相鍵） |
| `ui/map_svg.js` | 修改 | ~196 | 傳入 `mapView.coalitionArmies` 給 `MapSvgLayers` |
| `ui/map_svg_layers.js` | 修改 | ~285 | H-2 以盟國顏色繪製盟軍標記、目標箭頭與標籤（零 S7 真相鍵） |
| `logic/war_conquest.js` | 修改 | ~248 | 破城時通知 `coalition_engine.onCityCapturedByCoalition` 執行分城約定／違約檢查 |
| `logic/turn_engine_helpers.js` | 修改 | ~228 | 呼叫 `stepCoalitionsMonth` 與純感知 `stepCoalitionRumors`、歷史剪枝 |
| `logic/event_rank.js` | 修改 | ~300 | 本月要事匯入合縱成立、背約嫌隙、合縱耳目傳聞 |
| `logic/session_4ap.js` | 修改 | ~200 | `ensure4apState` 補齊合縱相關存檔欄位（舊檔相容） |
| `logic/session_4app.js` | 修改 | ~85 | 掛載 `getCoalitionView`、`previewCoalition`、`getWarSummaries` 等便利門面 |
| `ui/panel_diplomacy_cards.js` | 修改 | ~235 | 外交分頁掛接「合縱伐敵」與「聯軍進度」面板 |
| `ui/experience_4app.css` | 修改 | ~290 | 戰後結算卡、適任分標籤、叛心區間與合縱聯軍面板樣式 |

### 測試與文件

| 檔案路徑 | 動作 | 預估行數 | 職責摘要 |
|---|---:|---:|---|
| `tests/test_phase4b15_round_c.js` | 新增 | ~340 | Part 1 測試 70～75 |
| `tests/test_phase4b3_coalition.js` | 新增 | ~340 | Part 2 測試 76～79 |
| `tests/tests_runner_4b15c_4b3.js` | 新增 | ~80 | 串接測試 70～79 至瀏覽器與 jsc 套件 |
| `index.html` / `tests/tests.html` / `tests/scan.sh` | 修改 | +25 | 註冊新邏輯／UI／測試檔與 S3 靜態掃描名單 |
| `docs/DECISIONS.md` / `docs/FILES.md` | 修改 | +40 | 補齊 `D-056`～`D-064` 與檔案索引 |

---

## 三、新常數與初始值

### 1. `logic/exp4b15c_const.js`（`Game.Exp4b15c.DEFAULT_CONST`）

- **C-1 / C-2 附條件和談**：
  - `PEACE_TERMS`: `['WHITE_PEACE', 'CEDE_CITY', 'INDEMNITY']`
  - `PEACE_OFFER_CEDE_ACCEPT_BONUS`: `0.32`
  - `PEACE_DEMAND_CEDE_ACCEPT_PENALTY`: `-0.30`
  - `PEACE_OFFER_INDEMNITY_ACCEPT_BONUS`: `0.18`
  - `PEACE_DEMAND_INDEMNITY_ACCEPT_PENALTY`: `-0.16`
  - `PEACE_INDEMNITY_TREASURY_RATIO`: `0.30`、`PEACE_INDEMNITY_MIN`: `60`、`PEACE_INDEMNITY_MAX`: `400`
  - `PEACE_AI_DEFEAT_TROOP_RATIO`: `0.65`、`PEACE_AI_DEFEAT_CITY_CEDE_MIN_CITIES`: `3`
  - `PEACE_AI_TO_PLAYER_COOLDOWN_MONTHS`: `6`（避免 AI 每月洗版對玩家求和導致快轉碎裂）
- **C-3 戰後結算**：
  - `LOOT_CITY_SIZE_MULT`: `{ 都: 1.5, 關: 1.15, 邑: 1.0 }`
  - `LOOT_FOOD_YIELD_RATIO`: `0.12`、`LOOT_TREASURY_POP_RATIO`: `0.08`、`LOOT_CAPTIVE_GARRISON_RATIO`: `0.22`
  - `LOOT_PACIFY_MULT`: `0.65`、`LOOT_PLUNDER_MULT`: `1.45`
  - `LOOT_PACIFY_ORDER_DELTA`: `2`、`LOOT_PLUNDER_ORDER_DELTA`: `-12`
  - `LOOT_PLUNDER_NODE_DEFENSE_LOSS`: `0.08`、`LOOT_PLUNDER_POP_LOSS_RATIO`: `0.08`
  - `LOOT_AI_DEFAULT_MODE`: `'pacify'`、`LOOT_PENDING_MAX_KEEP`: `6`
- **C-4 選將適任分（0～100）**：
  - `SUITABILITY_BASE_SCORE`: `50`、`SUITABILITY_ABILITY_SCALE`: `0.45`
  - `SUITABILITY_PRIME_AGE_MAX`: `48`（`+4`）、`SUITABILITY_OLD_AGE_MILD`: `55`（`-8`）、`SUITABILITY_OLD_AGE_HIGH`: `60`（`-15`）、`SUITABILITY_TOO_OLD_AGE`: `65`（`-24`，進不建議區）
  - `SUITABILITY_SUSPICION_MAJOR_PENALTY`: `-20`（進不建議區）、`SUITABILITY_SUSPICION_MILD_PENALTY`: `-6`
  - `SUITABILITY_HEAVY_TROOP_PCT`: `25`（`-8`）、`SUITABILITY_VERY_HEAVY_TROOP_PCT`: `35`（`-14`）
  - `SUITABILITY_GOOD_REPORT_BONUS`: `5`、`SUITABILITY_BAD_REPORT_PENALTY`: `-8`、`SUITABILITY_LONG_MARCH_PENALTY`: `-6`
  - `SUITABILITY_TERRAIN_BY_IMAGE`：依公開形象／兵種相性加減 `-6`～`+8`
- **C-5 叛心估計與玩家賞賜強化**：
  - `REBEL_EST_BASE_HALF_WIDTH`: `14`、`REBEL_EST_MIN_HALF_WIDTH`: `4`、`REBEL_EST_MAX_HALF_WIDTH`: `16`
  - `REBEL_EST_INV_NARROW`: `5`（上限 `7`）、`REBEL_EST_REPORT_NARROW`: `2`（≥4 次核實 `4`）、`REBEL_EST_SIGN_NARROW`: `2`（上限 `4`）
  - `REBEL_EST_ROUND_STEP`: `5`、`REBEL_EST_REFRESH_MONTHS`: `3`
  - `PLAYER_REWARD_GIFT_LOYALTY`: `14`（原 `court_const` 8）、`PLAYER_REWARD_GIFT_GRIEVANCE`: `-16`（原 -10）、`PLAYER_REWARD_GIFT_AMBITION`: `4`（原 5）— 僅作用於玩家下達的 `REWARD(gift)`，使單次賞賜之叛心壓力實降從 `-5.35` 提升至 `-10.90`，同時完全不改 AI 朝廷與既有測試。
- **C-6 戰役戰報**：
  - `WAR_SUMMARY_MAX_KEEP`: `12`

### 2. `logic/coalition_const.js`（`Game.Coalition.DEFAULT_CONST`）

- **H-1 玩家發起合縱**：
  - `COALITION_MIN_INVITEES`: `1`、`COALITION_MAX_INVITEES`: `3`
  - `COALITION_ACCEPT_BASE`: `0.26`
  - `COALITION_ACCEPT_REL_MOD`: `{ allied: 0.25, friendly: 0.14, unknown: 0, wary: -0.14, hostile: -0.30, war: -0.50 }`
  - `COALITION_ACCEPT_TARGET_FEUD_BONUS`: `0.24`（與目標素有仇隙／交戰）
  - `COALITION_ACCEPT_POWER_WEIGHT`: `0.15`（目標過強時更願合縱）
  - `COALITION_ACCEPT_ASSIGNED_CITY_BONUS`: `0.10`（有分得指定城邑時提高意願）
  - `COALITION_ACCEPT_PERSONALITY_MOD`: `{ 雄猜好戰: 0.10, 老成持重: -0.05, 深沉多謀: 0.12, 剛愎自用: -0.10, 仁厚守禮: 0.04, 陰鷙善斷: 0.08 }`
  - `COALITION_ACCEPT_MIN`: `0.05`、`COALITION_ACCEPT_MAX`: `0.90`
  - `COALITION_PLAYER_COOLDOWN_MONTHS`: `12`
- **H-2 盟軍實際出兵**：
  - `COALITION_DISPATCH_DEADLINE_MONTHS`: `4`
  - `COALITION_DISPATCH_MIN_HOME_RATIO`: `0.30`
  - `COALITION_DISPATCH_SEND_RATIO`: `0.45`
  - `COALITION_MAX_DURATION_MONTHS`: `36`
- **H-3 背約與嫌隙**：
  - `COALITION_DELAY_BASE_PROB`: `0.12`
  - `COALITION_SEPARATE_PEACE_MIN_MONTHS`: `6`、`COALITION_SEPARATE_PEACE_BASE_PROB`: `0.08`
  - `COALITION_BREAK_PARTITION_BASE_PROB`: `0.18`
  - `COALITION_BETRAY_CREDIT_PENALTY`: `12`、`COALITION_DELAY_CREDIT_PENALTY`: `5`
  - `COALITION_BETRAY_PERSONALITY_MOD`: `{ 雄猜好戰: 0.04, 老成持重: -0.06, 深沉多謀: 0.06, 剛愎自用: 0.08, 仁厚守禮: -0.10, 陰鷙善斷: 0.12 }`
- **H-4 / H-5 AI 合縱與頻率上限**：
  - `COALITION_MIN_START_ABS_MONTH`: `18`（開局首年不觸發）
  - `COALITION_MAX_ACTIVE_GLOBAL`: `2`
  - `COALITION_AI_CHECK_INTERVAL_MONTHS`: `6`
  - `COALITION_GLOBAL_COOLDOWN_MONTHS`: `24`
  - `COALITION_AI_MAX_PER_DECADE`: `3`
  - `COALITION_ANTI_PLAYER_MIN_CITY_SHARE`: `0.18`、`COALITION_ANTI_PLAYER_MIN_CITIES`: `5`、`COALITION_ANTI_PLAYER_TROOP_RATIO`: `1.45`
  - `COALITION_ANTI_PLAYER_COOLDOWN_MONTHS`: `48`、`COALITION_ANTI_PLAYER_MAX_PER_GAME`: `2`
  - `COALITION_AI_TARGET_MIN_CITY_SHARE`: `0.16`、`COALITION_AI_TARGET_MIN_CITIES`: `4`、`COALITION_AI_TARGET_TROOP_RATIO`: `1.35`
  - `COALITION_AI_FORM_BASE_PROB`: `0.28`
  - `COALITION_PLOT_LEAD_MONTHS`: `3`
- **H-4 合縱耳目傳聞（純感知）**：
  - `COALITION_RUMOR_COOLDOWN_MONTHS`: `6`
  - `COALITION_RUMOR_TTL_MONTHS`: `6`
  - `COALITION_RUMOR_MAX_KEEP`: `6`
  - `COALITION_RUMOR_BASE_PROB`: `0.35`
  - `COALITION_RUMOR_MIN_PLAYER_CITIES`: `3`

---

## 四、存檔新欄位與舊檔修補

不變更 `SCHEMA_VERSION`（維持 4）與 `GENERATOR_VERSION`，所有新欄位皆可省略並於 `ensure4apState`（`logic/session_4ap.js`，讀檔與開局皆呼叫）冪等補齊：

- `state.war.peaceProposalCooldowns` (`{}`): `fromCid -> expireAbsMonth`，控管 AI 對玩家求和冷卻。
- `state.war.pendingLootCards` (`[]`): 玩家破城後待決「安撫／劫掠」結算卡（上限 6）。
- `state.war.warSummaries` (`[]`): 戰爭結束（議和／滅國）戰報總結（上限 12）。
- `state.war.coalitions` (`[]`): 活躍與近期合縱聯軍紀錄。
- `state.war.coalitionMeta` (`{ nextSeq: 1, lastAiFormAbsMonth: -999, lastAntiPlayerAbsMonth: -999, aiFormedHistory: [], antiPlayerCount: 0, playerLastFormAbsMonth: -999 }`): 合縱頻率上限與冷卻追蹤。
- `state.war.coalitionPlots` (`[]`): AI 密謀合縱階段佇列（僅引擎內部，絕不進 `perception`）。
- `state.perception.warSummaries` (`[]`): 玩家參與戰爭之公開安全戰報視圖（不含 `WAR_TRUTH_ONLY_KEYS`）。
- `state.perception.coalitionRumors` (`[]`): 純感知合縱耳目傳聞（上限 6，不含任何真相鍵）。
- `state.war.proposals[*]`（擴充舊陣列元素欄位）：`kind: 'PEACE'` 新增 `termType`（`WHITE_PEACE`／`CEDE_CITY`／`INDEMNITY`）、`cedeNodeId`、`cedeNodeName`、`indemnityAmount`、`truceMonths`、`direction`（`offer`／`demand`）。
- `state.war.wars[*]`（舊紀錄惰性補齊）：`citiesCapturedByA`, `citiesCapturedByB`, `casualtiesA`, `casualtiesB`, `lootA`, `lootB`。

---

## 五、新測試清單（編號 70 起）

### 第一部分測試（`tests/test_phase4b15_round_c.js`）
- **測試 70（C-1 求和 bug 修復）**：AI（`RECOVER` 與 `DEFEND` 久戰）向玩家求和時絕不自動擲骰停戰，必建立 `state.war.proposals` 之 `kind:'PEACE'` pending 提議並觸發快轉停下一次；玩家接受／拒絕／逾期皆正確運作；AI 之間求和維持原本即時擲骰流程與機率。
- **測試 71（C-2 附條件和談）**：驗證雙向「單純停戰／割讓一城／賠款」三種條件之接受率調整方向、割讓城邑歸屬與經濟移轉正確、賠款府庫加減正確、AI 戰敗向玩家求和附割城或賠款、和約期限正確。
- **測試 72（C-3 破城戰利品與安撫／劫掠結算卡）**：驗證破城依城池規模與守軍算得之存糧／降兵／錢財精確符合常數公式；玩家破城產生結算卡並驗證「劫掠」所得較高但民心／城防／戶口下降、「安撫」所得較少但民心穩定；AI 破城固定預設不增決策分支。
- **測試 73（C-4 選將適任分與真相隔離）**：驗證適任分（0～100）含能力、兵種／地形相性、年齡、異動等明細扣分文字；前三名排除重大異動與過老將領並分列「不建議」區；篡改所有真相欄位（`ability`、`loyalty`、`ambition`、`integrity`、`rebelPressure`、`troops`、`defense`）後輸出逐字完全相同且零真相鍵。
- **測試 74（C-5 叛心估計區間、能力評等與賞罰預覽）**：驗證叛心區間必包含真值（`low <= trueVal <= high`）、耳目／暗訪／核實奏報越多區間越窄、輸出物件與文字絕不直接洩漏真值與任何 `COURT_TRUTH_ONLY_KEYS`；賞賜／處罰預覽正確反映忠誠與叛心區間變化。
- **測試 75（C-6 戰役戰報與 Part 1 舊檔相容）**：驗證議和與滅國皆正確產出戰報總結（得失城池、兵力損耗、戰利品、耗時）且零真相鍵；刪除所有 Part 1 新欄位之舊存檔讀檔後可自動修補並推進 12 月。

### 第二部分測試（`tests/test_phase4b3_coalition.js`）
- **測試 76（H-1 玩家發起合縱與純感知預覽）**：驗證可邀 1～3 國、分城約定（各取所下／指定歸屬）、加盟機率受關係／仇隙／實力／性格影響、預覽篡改真相欄位（`effective`、`personality`、`troops`）後輸出逐字不變且零真相鍵。
- **測試 77（H-2 盟軍限期實質出兵、地圖顯示與聯軍進度）**：驗證加盟 AI 確實在 `COALITION_DISPATCH_DEADLINE_MONTHS` 內派兵向目標城進軍、地圖 `coalitionArmies` 以盟國顏色與目標呈現且零 S7 真相鍵、聯軍進度正確記載派兵與攻城。
- **測試 78（H-3 背約與嫌隙）**：驗證拖延出兵、私下議和、違反分城約定三類事件皆依常數與性格正確觸發並扣除信用、惡化關係與通知玩家。
- **測試 79（H-4/H-5 AI 合縱、頻率上限、純感知傳聞與舊檔相容）**：驗證玩家過強時 AI 可合縱伐玩家且受頻率／冷卻上限約束；AI 之間合縱亦受上限約束；合縱傳聞篡改真相欄位（含 `coalitionPlots`、`troops`、`expansionist`、`personality`）後輸出逐字完全相同且零真相鍵；舊存檔（缺合縱欄位）讀檔補齊並推進 12 月正常。

---

## 六、錨點影響預估

| 錨點項目 | 基準（`d7f63d3`） | 第一部分完成預估 | 第二部分完成預估 |
|---|---|---|---|
| `worldHash200` | `C19D4BCC` | 不變（`C19D4BCC`） | 不變（`C19D4BCC`） |
| 測試 16（年均事件 ≤18／快轉 ≥2.0） | 待基線實測記錄 | 幾乎不變（求和冷卻＋不增 `truthEvents`） | 守住 ≤18 與 ≥2.0（合縱頻率受上限控管） |
| 測試 25（玩家被動叛亂 ≤2／單國 ≤3） | 待基線實測記錄 | 不變（不動 `court_const.js`） | 不變（≤2／≤3） |
| 測試 28（地圖重疊 0） | `0` | `0` | `0`（盟軍標記在軍隊層不改地名標籤） |
| 測試 37（戰爭、存活率、最大存檔） | 待基線實測記錄 | 戰爭與存活數字不變（驗證 AI 破城預設與 C-1 零干擾） | 允許 AI 戰爭微幅變動，玩家存活率 ≥70%（≥65% 要求） |
| 測試 43（最大存檔 ≤600KB） | 待基線實測記錄 | ≤600,000 B（新紀錄皆剪枝限額） | ≤600,000 B（合縱與傳聞皆剪枝限額） |
| 測試 45（異動分布） | 待基線實測記錄 | 與基準逐字完全相同 | 與基準逐字完全相同 |
| `tests/scan.sh` | 0 項失敗 | 0 項失敗 | 0 項失敗 |

---

## 七、DECISIONS 新列規劃（D-056 起）

- `D-056`（2026-12-09）：`logic/turn_engine.js` 拆檔（移出 `initDynamicState` 與戰爭月結輔助至 `turn_engine_helpers.js`，雙檔 ≤ 260 行）。
- `D-057`（2026-12-09）：C-1 修復 AI 對玩家求和自動擲骰 bug（改建 `state.war.proposals` pending 提議、快轉停下一次、冷卻防洗版，AI 間流程不變）。
- `D-058`（2026-12-09）：C-2 附條件和談（單純停戰／割讓一城／賠款；接受率常數化；AI 戰敗對玩家求和可附條件）。
- `D-059`（2026-12-09）：C-3 破城戰利品與戰後結算卡（安撫／劫掠二選一；AI 固定預設不增決策分支）與 C-6 戰役戰報總結。
- `D-060`（2026-12-09）：C-4 目標導向選將適任分（0～100、兵種／地形相性、年齡與異動扣分明細、前三名排除重大異動與過老者、純公開計算）。
- `D-061`（2026-12-09）：C-5 官員叛心區間估計（seeded RNG fork 偏移必含真值、耳目收窄、不洩真值）、能力評等、賞罰預覽與玩家賞賜效果調整。
- `D-062`（2026-12-09）：H-1 玩家發起合縱伐敵（邀 1～3 國、分城約定、純感知接受率預覽）與 H-2 盟軍限期實質出兵、地圖盟軍著色與聯軍進度面板。
- `D-063`（2026-12-09）：H-3 合縱背約與嫌隙（拖延出兵、私下議和、違反分城約定，機率常數化並受性格影響）。
- `D-064`（2026-12-09）：H-4/H-5 AI 合縱伐強者／伐玩家（頻率與冷卻常數上限）與純感知合縱耳目傳聞（可不準、零真相讀取）。
