# 實作計畫：4B-6「體感加強與數值調整」

- **基準版本**：`d640021`（測試 1～94 全過，`tests/scan.sh` S1～S7 全過，`worldHash = C19D4BCC`）
- **日期**：2026-12-13
- **對應決策編號**：`D-079` ～ `D-083`（追加至 `docs/DECISIONS.md`）
- **測試執行環境**：JavaScriptCore（`jsc`）與 `tests/scan.sh`；不 commit、不 push。

---

## 一、鐵律遵守

1. 純 HTML/CSS/JS，沿用 `window.Game` 命名空間，絕不使用 `import`/`export`/`require(`。
2. `/logic/` 不碰 DOM、不寫 `console.log`/`alert(`/`Date`/`Math.random`/`localStorage`；常數集中於 `*_const.js`（深凍結）；真實值與感知值嚴格分離。
3. 凍結檔零改動：`serialize.js`、`rng.js`、`balance_*.js`、`worldgen*.js`、`mapgen*.js`、`stateprofile.js`、`naming.js`。
4. 不放寬、刪除或跳過既有測試；唯一例外為測試 86 與測試 94 之統計門檻，將依本輪目標更新並補上「上限」以防調過頭。
5. 單檔 ≤ 400 行（達 380 行即拆檔）；僅使用 seeded RNG；零 API 金鑰。
6. 決策紀錄自 `D-079` 起；新測試自 95 起；新增測試串接檔為 `tests/tests_runner_4b6.js`。

---

## 二、基線診斷（12 種子 × 120 月，被動玩家）

| 亂世程度 | 屯兵預警 | 勒索 | 實際被攻打 | 10 年存活率 | 會盟次數 | 玩家受邀 | 首次會盟月 | 背盟 | 廷議 | 平均快轉月 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 太平（基線） | 0.50 | 0.33 | 0.67 | 100.0% | 1.00 | 0.67 | 91.5 | 0.75 | 6.83 | 2.286 |
| 標準（基線） | 2.25 | 1.67 | 2.42 | 91.7% | 1.00 | 0.00 | 82.2 | 1.50 | 10.42 | 1.863 |
| 亂世（基線） | 2.92 | 2.25 | 3.08 | 83.3% | 1.25 | 0.08 | 63.4 | 0.92 | 10.08 | 1.735 |

主要瓶頸分析：
1. **壓迫感偏弱**：
   - 屯兵期滿未發勒索時（約 25–30%），因 `MASSING_SURPRISE_WAR_RATIO = 2.0` 過高而直接無故撤兵，導致實際被攻打偏低。
   - `standard` 的 `massingCheckIntervalMonths = 2`、冷卻 `6/3` 與 `maxConcurrentPlayerWars = 2` 使玩家一旦同時與 2 國交戰即鎖死多年無新預警。
   - `ULTIMATUM_WAR_SEND_RATIO = 0.45` 過於保守，被動玩家存活率偏高（標準 91.7%、亂世 83.3%）。
2. **會盟過稀與反常**：
   - 首場會盟沿用 `72–90` 月長間隔，導致開局 6–7 年後才首次會盟，10 年僅約 1 次。
   - 玩家受邀機率固定 `0.58` 且未考慮距離／國力；強國召集人交戰或擲骰失敗即全無受邀。
   - 背盟機率未依亂世程度分級，導致標準（1.50）反而高於亂世（0.92）。
3. **賞罰體感不足**：
   - 玩家賞賜（忠誠 +8、怨氣 -10）與處罰（忠誠 -18、怨氣 +22）幅度偏小，且賞罰後回執缺乏忠誠／怨氣感知變化、叛心估計區間前後對照，以及依個性／心境挑選的反應台詞。
4. **既有測試硬約束（標準難度）**：
   - 測試 16：`avgEventsPerYear <= 18.0`（基線 17.512）、`avgFastForwardMonths >= 2.0`（基線 2.018，且遠高於 1.6 月底線）。
   - 測試 25：被動叛亂 `2`、單一國 `3`（必須不變）。
   - 測試 26：驗證 `executePlayerCommand` 與 `CT.CMD_REWARD_* / CMD_PUNISH_*` 一致（需透過獨立 `AI_REWARD_*` 與玩家倍率推導 `CMD_*` 以同時保住 AI 不變與測試 26）。
   - 測試 37：每十年戰爭 `<= 28.0`（基線 26.2）、玩家存活率 `>= 70%`。
   - 測試 45：`M6 {0:2,1:7,2:11,gt2:0}`、`M24 {0:1,1:5,2:14,gt2:0}`（必須不變）。
   - 測試 87：標準 4 種子會盟 `0.5–4.0` 次／十年。

---

## 三、預計調整常數與邏輯修改

### A. 壓迫感調兇（`logic/pressure_const.js`、`logic/pressure_engine.js`、`logic/pressure_ultimatum.js`）
- **常數調整（初版預估，實作時將以 12～24 種子腳本反覆校準）**：
  - `peaceful`：全部維持原值（預警約 0.5、存活 100%）。
  - `standard`：
    - `covetThreshold`: `22 → 16`
    - `maxConcurrentPlayerWars`: `2 → 3`
    - `ultimatumProbBase`: `0.68 → 0.72`
    - `massingCheckIntervalMonths`: `2 → 1`
    - `massingBaseProb`: `0.86 → 0.90`
    - `massingPlayerCooldownMonths`: `6 → 3`
    - `globalPlayerMassingCooldown`: `3 → 1`
    - `minTroopRatio`: `0.68 → 0.55`
    - 新增 `surpriseWarRatio`: `{ peaceful: 2.0, standard: 1.05, chaotic: 0.85 }`
    - 新增 `ultimatumWarSendRatio`: `{ peaceful: 0.45, standard: 0.56, chaotic: 0.68 }`
    - `avoidPileOn`: 維持 `true`（僅於玩家剩 1 城且已在交戰時避免瞬間圍毆致死，穩定 70%–85% 存活率）。
  - `chaotic`：
    - `covetThreshold`: `14 → 10`
    - `maxConcurrentPlayerWars`: `3 → 4`
    - `ultimatumProbBase`: `0.76 → 0.78`
    - `massingBaseProb`: `0.90 → 0.94`
    - `massingPlayerCooldownMonths`: `4 → 2`
    - `globalPlayerMassingCooldown`: `1 → 0`
    - `minTroopRatio`: `0.55 → 0.42`
    - 新增 `allowSecondaryFrontMassing: true`（亂世下強敵即使已有 1 場戰事，若兵力充裕仍可對玩家屯兵施壓）。
  - `MASSING_MIN_MONTHS / MAX_MONTHS`: 維持 `2 / 4`（或微調為 `2 / 3` 以減少停滯）。
- **邏輯小修**：
  - `pressure_engine.js` 屯兵期滿未發勒索分支改用難度專屬 `surpriseWarRatio`，使強敵屯兵後實際出兵而非大量無故撤軍。
  - `pressure_ultimatum.js` 開戰出兵改用難度專屬 `ultimatumWarSendRatio`，讓標準與亂世的實際壓迫力與存活率落在目標區間（70%–85%／50%–72%）。
  - 確保 `MASSING_MIN_START_ABS_MONTH` 不低於 6，避免干擾測試 45 之 M6 錨點。

### B. 會盟變頻繁（`logic/summit_const.js`、`logic/summit_engine.js`、`logic/summit_step.js`）
- **常數調整**：
  - `SUMMIT_MIN_START_ABS_MONTH`: `30 → 18`
  - `SUMMIT_MAJOR_EVENT_COOLDOWN_MONTHS`: `36 → 18`
  - 新增 `SUMMIT_FIRST_START_BY_DIFFICULTY`：
    - `peaceful`: `{ minMonths: 34, maxMonths: 52 }`
    - `standard`: `{ minMonths: 24, maxMonths: 40 }`（確保首次會盟必在 24–48 月內）
    - `chaotic`: `{ minMonths: 18, maxMonths: 30 }`
  - `SUMMIT_INTERVAL_BY_DIFFICULTY`：
    - `peaceful`: `{ minMonths: 42, maxMonths: 56, majorEventProb: 0.22 }`（目標 ≥1.5 次）
    - `standard`: `{ minMonths: 28, maxMonths: 38, majorEventProb: 0.30 }`（目標 ≥2.5 次且 ≤4.0）
    - `chaotic`: `{ minMonths: 20, maxMonths: 28, majorEventProb: 0.50 }`（目標 ≥3.5 次）
  - 玩家受邀機率因子：
    - `SUMMIT_INVITE_PLAYER_BASE_PROB`: `0.58 → 0.72`
    - `SUMMIT_INVITE_BORDER_BONUS: 0.24`（鄰國幾乎必邀）
    - `SUMMIT_INVITE_NEAR_MONTHS: 3.0`、`SUMMIT_INVITE_NEAR_BONUS: 0.14`
    - `SUMMIT_INVITE_FAR_MONTHS: 4.5`、`SUMMIT_INVITE_FAR_PENALTY: -0.22`
    - `SUMMIT_INVITE_POWER_BONUS: 0.20`（中大國幾乎必邀）
    - `SUMMIT_INVITE_WEAK_PENALTY: -0.20`（偏遠小國才可能不被邀）
    - `SUMMIT_INVITE_PROB_MIN: 0.22`、`SUMMIT_INVITE_PROB_MAX: 0.98`
  - 背盟機率改依難度分級（`SUMMIT_BETRAY_BASE_BY_DIFFICULTY`）：
    - `peaceful: 0.02`、`standard: 0.055`、`chaotic: 0.12`（嚴格保證 太平 < 標準 < 亂世）。
  - 防歲貢與盟約疊加失控：
    - `PACT_DURATION_MONTHS`: `36 → 30`
    - `SUMMIT_MAX_ACTIVE_PACTS`: 維持 `2` 並於成立新盟約時即時強制上限。
    - 新增 `SUMMIT_MAX_TRIBUTE_PACTS_PER_PAYER: 1`（單一國家同時至多向 1 份歲貢盟約納貢，新歲貢盟約成立時自動取代該國舊歲貢義務）。
    - 新增 `SUMMIT_TRIBUTE_MAX_GOLD_RATIO: 0.20`、`SUMMIT_TRIBUTE_MAX_FOOD_RATIO: 0.10`（單次歲貢不得超過府庫 20% 與存糧 10%）。
  - 調整 `BG_CLAUSE_WEIGHTS`: `{ NON_AGGRESSION: 62, TRIBUTE_TO_HEGEMON: 30, JOINT_WAR: 8 }`（會盟變多後避免過多聯軍戰爭推爆測試 37 十年戰爭上限）。

### C. 賞罰效果看得到（`logic/court_const.js`、`logic/court_ai.js`、`logic/court_debate_templates.js`、`logic/command_preview.js`、`logic/session_court.js`、`logic/session_state.js`、`ui/panel_court_tab.js`）
- **獨立倍率常數（`logic/court_const.js`）**：
  - 保留原 AI 朝廷數值：`AI_REWARD_GIFT_LOYALTY: 8`、`AI_REWARD_GIFT_GRIEVANCE: -10`（`logic/court_ai.js` 改讀此兩鍵，保證測試 25／45 零變動）。
  - 新增玩家倍率常數：`PLAYER_REWARD_LOYALTY_MULT: 1.75`、`PLAYER_REWARD_GRIEVANCE_MULT: 1.8`、`PLAYER_PUNISH_LOYALTY_MULT: 1.65`、`PLAYER_PUNISH_GRIEVANCE_MULT: 1.6`、`PLAYER_PUNISH_AMBITION_MULT: 1.7`。
  - 玩家 `CMD_REWARD_*`／`CMD_PUNISH_*` 由原值 × 倍率四捨五入得：
    - 賞賜禮金：忠誠 `+8 → +14`、怨氣 `-10 → -18`（野心維持 `+5`）
    - 加封城邑：忠誠 `+6 → +11`、怨氣 `-12 → -22`（野心維持 `+12`）
    - 處罰：忠誠 `-18 → -30`、怨氣 `+22 → +35`、野心 `-6 → -10`
    - 連坐宗族：忠誠 `-10 → -17`、怨氣 `+18 → +29`
  - 因 `court_commands.js`、`court_rebel_est.js`（預覽）與測試 26 皆讀取 `CT.CMD_*`，玩家預覽、實際執行與測試 26 天然 100% 一致。
- **賞罰後即時回饋**：
  - `logic/court_debate_templates.js` 擴充 `REWARD_PUNISH_REACTIONS` 與 `pickRewardPunishReaction`（涵蓋忠臣謝恩、佞臣奉承、心懷不滿者冷淡、一般端方謝恩；被罰惶恐請罪、怨懟不服）。
  - `logic/command_preview.js` 的 `buildReceipt` 新增可選第 6 參數 `world`（`session_court.js`／`session_state.js` 傳入 `ctx.world`），對 `REWARD` 與 `PUNISH` 產出：
    - 忠誠與怨氣之「純感知變化描述」（如「似有大幅提升」「怨望似大為消解」「恐已驟降」「怨懟驟生」，絕不輸出真實數值或真相鍵）。
    - 執行前後之叛心估計區間對照（共用 `court_rebel_est.computeRebelRiskEstimate`）。
    - 依大臣性格／忠誠／怨氣挑出之 `court_debate_templates` 反應台詞（輸出不含任何真相標籤）。
  - `ui/panel_court_tab.js` 呈現回執時清楚條列感知變化、叛心區間前後對照與大臣反應台詞。

### D. 快轉與打斷（`logic/pressure_engine.js`、`logic/summit_step.js`、`logic/turn_stops.js`）
- 絕不刪除任何停止原因。
- 為守住測試 16 平均快轉月數 `≥ 2.0`（且遠高於 1.6 底線）：
  - 屯兵預警與定期會盟排程優先於「同月已有重要月結／或偶數月節奏」觸發（合併同月停止），並量測調整後的標準難度 10 年停止原因次數分佈，視實測結果微調合併對齊策略。

### E. 測試與門檻（測試 86、94 與新增測試 95～98）
- 更新 `pressure_const.js` 與 `test_phase4b4_negotiation.js`（測試 86）：
  - 加入三難度壓迫感指標（屯兵、勒索、被攻、存活率）之新下限與上限，以及嚴格單調性驗證。
- 更新 `summit_const.js` 與 `test_phase4b5_court_debate.js`（測試 94）：
  - 加入三難度會盟次數、玩家受邀、首次會盟月數、背盟單調性之新上下限驗證。
- 新增 `tests/test_phase4b6_tuning.js` 與 `tests/tests_runner_4b6.js`（測試 95～98）：
  - **測試 95**：A／B 壓迫感與會盟目標值、單調性與首場會盟 24–48 月、距離／國力受邀機率驗證。
  - **測試 96**：玩家賞罰獨立倍率生效、預覽與實際執行一致、AI 朝廷沿用原數值不變。
  - **測試 97**：賞罰後即時回饋（忠誠／怨氣感知文字、叛心區間前後對照、依個性挑選之反應台詞、零真相鍵與真相詞彙外洩）。
  - **測試 98**：歲貢與盟約疊加防失控上限驗證（同時活躍盟約 ≤ `SUMMIT_MAX_ACTIVE_PACTS`、單一納貢國同時至多 1 份歲貢盟約、單次歲貢受府庫／存糧比例上限約束）。

---

## 四、決策紀錄規劃（D-079 ～ D-083）

- **D-079**：4B-6 壓迫感難度階梯調校與非勒索出兵判定（太平持平、標準與亂世強化屯兵／勒索／開戰並控管 10 年存活率於目標帶）。
- **D-080**：4B-6 會盟頻率提升、首次會盟 24–48 月、距離×國力受邀機率、難度單調背盟與歲貢／盟約防疊加上限。
- **D-081**：4B-6 玩家賞罰獨立倍率（AI 朝廷維持原值保測試 25／45）、賞罰預覽實效一致與純感知即時回饋＋個性化台詞。
- **D-082**：4B-6 快轉同月停止合併與節奏維護（不刪停止原因，守住測試 16 快轉與年均事件門檻）。
- **決策紀錄（D-079 ～ D-083）**：皆已追加至 `docs/DECISIONS.md`。
- **最終校準結果備註（歷經 14 輪 12／50 種子模擬校準定案）**：
  - `pressure_const.js`：`standard` 定案 `covetThreshold=15, maxConcurrentPlayerWars=2, earlyCapUntilAbsMonth=26, earlyMaxConcurrentPlayerWars=1, earlyWarSendRatio=0.40, ultimatumProbBase=0.72, massingCheckIntervalMonths=2, massingBaseProb=0.92, massingPlayerCooldownMonths=6, globalPlayerMassingCooldown=4, minTroopRatio=0.52, surpriseWarRatio=1.25, ultimatumWarSendRatio=0.56, followupWaveIntervalMonths=0, staleWarCloseMonths=30, staleWarTruceMonths=14, nearMassingMaxMonths=3.2, maxAggressorExistingWars=1`；`chaotic` 定案 `covetThreshold=8, maxConcurrentPlayerWars=3, ultimatumProbBase=0.78, massingCheckIntervalMonths=2, massingBaseProb=0.96, massingPlayerCooldownMonths=4, globalPlayerMassingCooldown=2, minTroopRatio=0.35, surpriseWarRatio=0.75, ultimatumWarSendRatio=0.40, followupWaveIntervalMonths=22, followupWaveTroopRatio=1.35, staleWarCloseMonths=16, staleWarTruceMonths=8, nearMassingMaxMonths=4.0, maxAggressorExistingWars=2`。
  - `summit_const.js`：`SUMMIT_MIN_START_ABS_MONTH=16`、首場視窗 `peaceful 34–52 / standard 24–40 / chaotic 16–26`、後續間隔 `peaceful 42–56 / standard 26–34 / chaotic 18–25`、`SUMMIT_INVITE_PLAYER_BASE_PROB=0.84`、`BG_CLAUSE_WEIGHTS={72,27,1}`、背盟基礎 `0.02/0.055/0.12`、盟約期 `30` 月、單國歲貢上限 `1`、單次歲貢上限 `20% 金 / 10% 糧`。
  - `exp4app_const.js`：`URGENT_ALIGN_EVEN_MONTH=true, URGENT_BASE_MONTH_PROB=0.24`（偶數月合併派送，並保留首月 `absMonth<=3` 相容測試 61，守住測試 16 快轉與測試 43 奏章頻率）。
