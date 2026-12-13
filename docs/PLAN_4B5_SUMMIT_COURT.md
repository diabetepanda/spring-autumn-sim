# 實作計畫：4B-5「會盟與廷議」

- **基準版本**：測試 1～86 全過，`tests/scan.sh` 通過，`worldHash = C19D4BCC`
- **日期**：2026-12-13
- **對應決策編號**：`D-072` ～ `D-078`（追加至 `docs/DECISIONS.md`）
- **測試執行環境**：JavaScriptCore（`jsc`）與 `tests/scan.sh`（測試 44 於 headless 維持跳過）；不 commit、不 push。

---

## 一、鐵律遵守

1. 純 HTML/CSS/JS，沿用 `window.Game` 命名空間，絕不使用 `import`/`export`/`require(`。
2. `/logic/` 絕不碰 DOM、`console.log`、`alert(`、`Date`、`Math.random`、`localStorage`；常數獨立置於 `*_const.js`（深凍結）；台詞模板獨立置於 `*_templates.js`（深凍結）。
3. 真實值與玩家感知值嚴格分離：
   - 會盟真相鍵 `SUMMIT_TRUTH_ONLY_KEYS`（`trueAgendas`、`trueAgendaTargets`、`voteWeightsTruth`、`betrayalPropensity`）嚴禁進入 `state.perception` 與 `summitView`。
   - 廷議真相鍵 `DEBATE_TRUTH_ONLY_KEYS`（`optionScores`、`bestOptionId`、`speakerCorrect`、`speakerRoleTruth`、`trueUtility`）嚴禁進入 `state.perception` 與 `courtDebateView`；大臣能力評等沿用 `court_rebel_est.computeAbilityRating`。
4. 不動凍結檔：`serialize.js`、`rng.js`、`balance_*.js`、`worldgen*.js`、`mapgen*.js`、`stateprofile.js`、`naming.js`（亦不動 `logic/session.js` 與 `logic/court_const.js`）。
5. 不放寬、刪除或跳過任何既有測試（測試 1～86 全過）。
6. 單檔 ≤ 400 行，接近 380 行即拆檔，拆後各自 ≤ 340 行。
7. 隨機一律使用 `Game.RNG.createRng(...).fork(...)`；專案內零 API 金鑰；台詞全由模板組成。

---

## 二、檔案清單與預估行數

### 新增檔案

| 檔案路徑 | 預估行數 | 職責摘要 |
|---|---:|---|
| `logic/summit_const.js` | ~155 | 會盟間隔、規模、隱藏盤算、暗盤參數、議程與背盟常數表（深凍結） |
| `logic/summit_templates.js` | ~185 | 春秋口吻會盟台詞模板庫（召會、三議程、暗盤成敗、背盟、純資料深凍結） |
| `logic/summit_engine.js` | ~214 | 會盟排程／重大事件召開、真實盤算與感知推測 |
| `logic/summit_step.js` | ~236 | 從 `summit_engine.js` 拆出之盟約成立、AI-AI 背景結算、歲貢與背盟月結 |
| `logic/summit_dark_deal.js` | ~188 | 從 `summit_resolve.js` 拆出之盟主加權計票、議程發言與暗盤四行動 |
| `logic/summit_resolve.js` | ~259 | 三議程表決、退席、盟主號召出兵、主動背盟與宣戰觸發背盟 |
| `logic/summit_view.js` | ~135 | 純感知會盟視圖與本月要事匯入（零真相鍵） |
| `logic/court_debate_const.js` | ~111 | 廷議五類議題、派系、頻率上限與忠誠怨氣常數表（深凍結） |
| `logic/court_debate_templates.js` | ~131 | 四角色風格（忠臣直言／佞臣迎合／能臣／庸臣）、派系互駁與事後回顧台詞模板庫 |
| `logic/court_debate_engine.js` | ~267 | 廷議觸發與年上限、真實選項利弊計分、大臣立場發言與互駁 |
| `logic/court_debate_step.js` | ~190 | 從 `court_debate_engine.js` 拆出之月度廷議觸發、純事實事後回饋與歷史修剪 |
| `logic/court_debate_resolve.js` | ~285 | 採納／乾綱獨斷裁決、忠誠怨氣與 `court_rebel_est` 聯動、操作帶入與純感知視圖 |
| `ui/experience_4b5.css` | ~120 | 會盟與廷議醒目卡片、覆蓋層、派系標籤與對話氣泡樣式 |
| `ui/panel_summit.js` | ~285 | C1 會盟卡片、覆蓋層（盤算推測、暗盤四行動、三議程與盟主號召出兵） |
| `ui/panel_court_debate.js` | ~255 | C2 廷議卡片與對話覆蓋層（派系＋官職＋姓名＋感知評等、互駁、採納與乾綱獨斷） |
| `tests/test_phase4b5_summit.js` | ~315 | 測試 87～90（會盟頻率／單場／背景結算、盤算隔離與情報準度、暗盤四行動、投票與背盟） |
| `tests/test_phase4b5_court_debate.js` | ~315 | 測試 91～94（廷議上限與立場互駁、能臣 vs 庸臣／佞臣統計檢定、忠誠怨氣叛變連動、存讀與 10 年統計） |
| `tests/tests_runner_4b5.js` | ~70 | 4B-5 測試套件串接器（測試 87～94） |

### 修改檔案

| 檔案路徑 | 修改摘要 |
|---|---|
| `logic/namespace.js` | 新增 `Game.Summit`、`Game.CourtDebate` |
| `logic/turn_const.js` | `STOP_REASON_CODES` 新增 `SUMMIT_INVITE`、`SUMMIT_SESSION`、`COURT_DEBATE` |
| `logic/turn_stops.js` | 支援會盟邀請／開議與廷議合併停下判定 |
| `logic/turn_engine_helpers.js` | 初始化與月結呼叫 `stepSummitMonth`／`stepCourtDebateMonth` 與歷史修剪 |
| `logic/turn_engine.js` | 傳遞當月朝廷與災變事件供廷議偵測並接入停下判定 |
| `logic/diplomacy.js` | `DECLARE_WAR` 檢查是否違背現行會盟互不侵犯條約 |
| `logic/session_4ap.js` | `ensure4apState` 補齊會盟／廷議欄位；`validate4apState` 掃描 4B-5 真相鍵 |
| `logic/session_state.js` | `getStateOpsView` 掛載視圖；路由會盟與廷議原子命令 |
| `logic/session_4app.js` | 暴露會盟與廷議 `Game.Session` 便利門面 |
| `logic/event_rank.js` | 匯入會盟與廷議至本月要事 |
| `logic/court_view.js` | B6：補上 `ministerTitle` 與 `dialogueLine`（「某官職某臣奏曰：……」對話格式） |
| `ui/panel_pressure.js` | 頂部緊急警報條整合醒目會盟與廷議入口 |
| `ui/screen_game.js` | 掛載會盟與廷議覆蓋層與分頁待決徽章 |
| `ui/panel_court_tab.js` | 掛載廷議卡片、回顧並以對話格式呈現近期進言 |
| `ui/panel_diplomacy_cards.js` | 掛載會盟卡片、盟主號召出兵與對外「廷議商戰」入口 |
| `ui/panel_events.js` | B6：「大臣奏報」分頁改用「某官職某大臣奏曰：……」對話格式 |
| `index.html` / `tests/tests.html` / `tests/scan.sh` | 註冊新腳本、樣式與 `S3_TARGETS` |
| `docs/DECISIONS.md` / `docs/FILES.md` | 補齊 `D-072`～`D-078` 與檔案索引 |

---

## 三、新增 State 欄位（皆為純 JSON，不改 `SCHEMA_VERSION` 與 `serialize.js`）

- `state.war.summit`:
  - `nextSeq`: `1`
  - `lastSummitAbsMonth`: `0`
  - `nextScheduledAbsMonth`: `0`（依 `difficulty` 排程，約 5–8 年）
  - `active`: 進行中之會盟（`id, convenerId, inviteeIds, phase ('INVITE'|'PREP'|'SESSION'|'SUMMARY'), playerAttending, inviteExpireAbsMonth, sessionAbsMonth, apLeft, stage (1..3), darkDeals, probedTargets, trueAgendas, trueAgendaTargets, voteWeightsTruth, hegemonId, chosenClause, warTargetId, signatories, speeches, summaryText`）
  - `pacts`: `[]`（最多保留 2 筆現行盟約：`id, hegemonId, memberIds, signatories, clause, warTargetId, startAbsMonth, expireAbsMonth, nextTributeAbsMonth, lastBetrayCheckAbsMonth, callCooldownUntil, active`）
  - `history`: `[]`（最多保留 4 筆簡歷）
  - `stats`: `{ totalSummits, playerInvited, playerAttended, betrayals }`
- `state.court.debate`:
  - `nextSeq`: `1`
  - `yearCount`: `{ year, count }`
  - `active`: 進行中之廷議（`id, topic, title, context, options, speakers, rebuttals, truth: { optionScores, bestOptionId, speakerCorrect, speakerRoleTruth }, status`）
  - `playerTendency`: `'hawk' | 'dove' | 'balanced'`
  - `tendencyScore`: `0`
  - `factionRejectStreak`: `{ HAWK: 0, DOVE: 0, NEUTRAL: 0 }`
  - `pendingRetro`: `[]`（最多 6 筆，待事後驗證回顧）
  - `retroLogs`: `[]`（最多 8 筆，已結案回顧）
  - `stats`: `{ totalDebates, adopted, autocrat }`
- `state.perception.summit`: `null` 或純感知摘要（絕不含真相鍵）。

---

## 四、決策規劃（D-072 ～ D-078）

- `D-072`：諸侯會盟召開節奏（依亂世程度約 5–8 年及重大事件）、同時最多一場、AI-AI 背景結算寫入情報紀錄與 `SUMMIT_INVITE` 停快轉。
- `D-073`：會盟隱藏盤算與情報品質驅動推測（附可信度）、會前暗盤四行動（串聯／收買／挑撥／打探）與收買揭發扣信。
- `D-074`：會盟三議程當場發言表決（`SUMMIT_SESSION` 僅在玩家赴會後觸發）、退席與盟主號召出兵、背盟扣信並連動 4B-4 覬覦記仇。
- `D-075`：廷議五類重大議題觸發、每年上限與合併 `COURT_DEBATE` 停下（不增加獨立停下次數，守住快轉錨點）。
- `D-076`：廷議大臣角色發言模型（忠臣直言／佞臣迎合／能臣／庸臣）、派系互駁與真實利弊隔離（能力沿用 `court_rebel_est` 感知評等）。
- `D-077`：廷議拍板（採納／乾綱獨斷）、忠誠影響力與派系連駁怨氣連動 `court_rebel_est`、直接帶入對應操作與事後事實回顧。
- `D-078`：日常朝會月報對話化（B6，「某官職某臣奏曰：……」不變動原數值與內容）與 4B-5 一屏 UI／卡片整合（C1–C3）。
