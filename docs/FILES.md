# docs/FILES.md：檔案分類與維護權限清單

> 本文件定義「不可動」（邏輯層）、「可動」（畫面層）、「測試工具」與「設計文件」之明確邊界，供日後畫面交接（Muse）與 `diff` 驗收比對之基準。

---

## 一、不可動清單（邏輯層 `/logic/`）

日後交接畫面設計（Muse）或各階段擴充介面時，以下檔案**不可改動**（須以 `diff` 逐檔比對一致）：

| 檔案路徑 | 職責摘要 |
|---|---|
| `logic/namespace.js` | 初始化單一全域命名空間 `window.Game` 與子模組物件 |
| `logic/serialize.js` | 標準化序列化（鍵排序）、純 JS CRC32 檢查碼、UTF-8 長度、深拷貝（第一階段凍結檔，不動） |
| `logic/serialize_fast.js` | 4A 零配置加速版 `utf8ByteLength` 與串流 `crc32`（與 `serialize.js` 逐位元組一致） |
| `logic/rng.js` | 決定性帶種子 Mulberry32 亂數器與 `hashSeed`（無全域亂數狀態） |
| `logic/storage_interface.js` | 可替換存檔介面、版本號與檢查碼驗證、4MB 警告與單次寫入原則 |
| `logic/storage_local.js` | `localStorage` 驅動實作（`save`／`load`／`exists`／`remove`） |
| `logic/balance_const.js` | `Game.Balance.DEFAULT_CONST` 常數表（純資料，深凍結） |
| `logic/balance_travel.js` | 行軍月數最短路徑矩陣 `T(a→b)`、單起點節點最短行軍 `computeNodeTravelFrom` 與險要比例（S4 無數字字面值） |
| `logic/balance_metrics.js` | 方向性 `Enemies(x)`、`C(a\|c)`、`Fort`、`D(c)`、`TrueAllies`、`Potential`、`A(c)`（S4） |
| `logic/balance_public.js` | 公開檔案線索與真相隔離檢查 `V1~V3`（S4） |
| `logic/balance_paths.js` | 活路類型判定 `P1~P6`（S4） |
| `logic/balance_country.js` | 單國檢查 `C1~C9`、首年糧食模擬 `C3` 與優劣勢 `A1~A7`／`D1~D7`（S4） |
| `logic/balance_check.js` | 檢查器主函式 `Game.Balance.check(world, CONST)` 與世界檢查 `W0~W9`（S4） |
| `logic/naming.js` | 春秋古風不重複命名器（含真實歷史國名與人名黑名單） |
| `logic/mapgen_layout.js` | 各級國家規格規劃與地理區域配置 |
| `logic/mapgen.js` | 連通節點連線地圖生成器（含領地自身連通與背景小邦相鄰） |
| `logic/worldgen_internal.js` | 背景小邦庇護與各國內部隱憂生成 |
| `logic/worldgen_diplomacy.js` | 隱藏真相關係網、擴張野心與外交平衡生成 |
| `logic/stateprofile.js` | 純模板公開檔案生成器（零 AI，與 `truth` 完全斷開參考） |
| `logic/worldgen.js` | 世界生成主流程、`GENERATOR_VERSION` 與決定性重生迴圈 |
| `logic/turn_const.js` | 回合常數表 `Game.Turn.DEFAULT_CONST`（深凍結純資料，含第三階段事件／觸發／停下代碼） |
| `logic/turn_calendar.js` | 月份推進、季節與月份旗標（D-006／D-024）及情報延遲月數換算 |
| `logic/turn_events_helpers.js` | 動態國家清單查詢、河川渡口掃描與真相事件建立輔助 |
| `logic/turn_events.js` | 決定性天災、經濟、糧荒與盟約到期事件引擎（支援動態叛變新國） |
| `logic/turn_food_pop.js` | 開局盟約期限派生、天災即時影響與 D-007 糧食／人口月結算 |
| `logic/court_const.js` | 第三階段朝廷常數表 `Game.Court.DEFAULT_CONST`（8 性格模板、命令副作用、叛變與繼承門檻） |
| `logic/court_init_helpers.js` | 朝廷初始化純輔助（姓氏剖析、加權模板抽樣、大臣建構與兵權正規化） |
| `logic/court_init.js` | 以 `rng.fork('court_init')` 派生各主要國朝廷並強制對照第一階段內憂真相（D-025） |
| `logic/court_reports.js` | 大臣先期奏報、四種說謊扭曲、傳報事後驗證戰績（D-027）與兩類進言生成 |
| `logic/court_succession.js` | 年度長歲、依年齡分段月死亡率、繼承鏈、幼主攝政與 `RULER_DEATH` 事件 |
| `logic/court_rebel_split.js` | 叛變割據獨立建國（D-028：連通封地子圖、既有命名器不重複命名、敵對與新國朝廷）與逼宮兵權上限分配 |
| `logic/court_rebel.js` | 叛變壓力 $P$、8 項徵兆、D-026 有跡可循閘門、機會事件、割據與政變／逼宮結算 |
| `logic/court_recruit.js` | 每年 `rng.fork('talent', year)` 人才池、每季毛遂自薦與大臣暗訪調查結算 |
| `logic/court_commands.js` | 玩家 7 類選單式朝廷命令執行、代價副作用與逼宮鎖檢查 |
| `logic/court_ai.js` | AI 國簡易朝廷規則引擎（不呼叫 AI）與單月朝廷總調度器 `stepCourtsMonth` |
| `logic/map_view.js` | 從 `court_view.js` 拆出之動態／玩家認知地圖視圖（含 4A 城陷傳報延遲更新與已知軍隊行軍標示） |
| `logic/court_view.js` | 真相隔離之朝廷公開檢視建構器（含 D-034 帳面兵權顯示） |
| `logic/turn_intel_text.js` | 從 `turn_intel.js` 拆出之結構化事件敘事模板（含 4A 戰爭／城陷／外交／滅國） |
| `logic/turn_intel.js` | 玩家認知存放區、$O(1)$ 視窗情報派送、城陷認知更新與大臣奏報驗證 |
| `logic/turn_stops.js` | 從 `turn_triggers.js` 拆出之快轉停下判定（含 4A 宣戰／敵軍入境／戰報／城陷／求援／和約／政令／亡國） |
| `logic/turn_triggers.js` | 純函式 `collectRedecisionTriggers`（A 類立即與 B 類冷卻觸發） |
| `logic/turn_validate_4a.js` | 4A 動態國力、軍隊、滅國與 4A 真相專屬鍵零外洩驗證器 |
| `logic/turn_validate.js` | 回合原子性動態狀態驗證器（支援 `incremental` 內部增量驗證與寫檔前 `full` 完整驗證） |
| `logic/war_const.js` | 4A 常數表 `Game.War.DEFAULT_CONST`（行軍、戰力、攻城、內政、外交、方針與健康度門檻；深凍結） |
| `logic/war_routes.js` | 4A 行軍路網快取、前 $K$ 條可行路線與預估行軍月數、補給距離計算 |
| `logic/war_util.js` | 4A 動態初始化、節點／軍隊／交戰／和約／性格查詢（幼主／傀儡採攝政映射）與事件建立 |
| `logic/war_economy.js` | D-034 城池派生經濟（各城月稅加總 === 國家月稅）與玩家月度變化精確帳本 |
| `logic/war_domestic.js` | 4A 內政 6 類命令可行性預估、執行與月度經濟／築城結算 |
| `logic/war_combat.js` | D-032 野戰戰力／戰損、將領陣亡／被俘與跨月攻城純函式公式 |
| `logic/war_conquest.js` | 城邑易手、城池經濟轉移、國都陷落遷都最大連通區塊與滅國清理 |
| `logic/war_battle_step.js` | 從 `war_armies.js` 拆出之同節點敵對野戰與跨月攻城月結算（含玩家攻城折損過半停下奏報） |
| `logic/war_army_recall.js` | 4B-1.5 A 回合（D-050／D-051）：共用單月行軍推進、回師尋路、輾轉歸國、讀檔自動修復與在外軍隊白話視圖 |
| `logic/war_scout_warning.js` | 4B-1.5 B 回合（D-055）：敵軍來犯斥候預警（0～1 月延遲佇列、模糊兵力與抵達月數、純感知地圖投影） |
| `logic/war_armies.js` | 軍隊出兵／回師／駐守、逐月行軍、補給減員與 D-033 領兵兵權（`prestigeShare <= 20`） |
| `logic/war_reports.js` | D-033 領兵大臣戰報扭曲與驗證、D-034 民心／士氣奏報失真與群臣建議方針 |
| `logic/diplomacy.js` | 4A 基礎外交（宣戰與背盟失信、求和與和約、結盟、盟友求援、承認叛變新國） |
| `logic/directive_score.js` | 4A 規則式戰略方針評分表（6 君主性格 × 處境）與決定性抽選 |
| `logic/directive_engine.js` | 4A 方針重決冷卻、完成／失敗判定與規則模式月度自動執行（D-031） |
| `logic/command_preview.js` | D-034 全命令下令前預覽（不洩真相）與下令後回執（含大臣性格反應） |
| `logic/state_view_4a.js` | 4A 與 D-034 國情總覽、每月變化摘要、城池清單、點城詳情與政務／軍務／外交選單視圖 |
| `logic/exp4ap_const.js` | 4A+ 常數表 `Game.Exp4ap.DEFAULT_CONST`（字長上限、四派系、排序權重、奏章頻率與健康度門檻；深凍結） |
| `logic/memorial_templates_a.js` | D-037 奏章模板庫前半（軍事 MIL、財政 FIN、人事 PER，12 種純資料） |
| `logic/memorial_templates_b.js` | D-037 奏章模板庫後半（外交 DIP、災荒 DIS、派系 FAC，12 種純資料） |
| `logic/memorial_select.js` | 奏章模板資格判定與上奏者／反對者／奸臣變體選取 |
| `logic/memorial_engine.js` | 奏章月度引擎：0～2 份產生、延遲後果結算、逾期預設後果與 24 月歷史修剪 |
| `logic/memorial_resolve.js` | D-037 兩層預覽（一般／奸臣逐字一致）、原子批閱結算與回執建構 |
| `logic/event_rank.js` | D-035 本月要事純函式排序（Top 3 置頂）與標題 ≤ 24 中文字產生器 |
| `logic/character_tags.js` | D-036 四公開派系指派、Top 6 重臣排序、一行純認知標籤與首屏 ≤ 80 字簡介 |
| `logic/relations_graph.js` | D-036 朝廷／列國認知關係維護與 SVG 圖資料／座標產生器（零 DOM） |
| `logic/turn_engine_helpers.js` | 從 `turn_engine.js` 拆出之開局初始化、結構共享複製、4A/4B 戰爭外交月步進與歷史修剪輔助（D-056） |
| `logic/turn_engine.js` | 單月結算主流程（含 4A+ 奏章、認知關係、4B-1.5 C 與 4B-3 合縱步進） |
| `logic/exp4b15c_const.js` | 4B-1.5 C 回合專用常數表（附條件和談、戰利品倍率、適任分權重、叛心區間參數；深凍結） |
| `logic/diplomacy_peace.js` | D-057／D-058 AI 對玩家求和待覆提議、雙向附條件和談（停戰／割城／賠款）與條款執行 |
| `logic/war_loot_report.js` | D-059 破城戰利品計算、玩家安撫／劫掠結算卡、AI 固定預設與戰役戰報總結 |
| `logic/court_rebel_est.js` | D-061 官員叛心估計區間（`rng.fork` 偏移必含真值且耳目收窄）、能力評等與賞罰預覽 |
| `logic/coalition_const.js` | 4B-3 合縱外交專用常數表（加盟率、出兵期限、背約機率與性格修正、AI 頻率上限與傳聞參數；深凍結） |
| `logic/coalition_engine.js` | D-062／D-063 合縱核心引擎上篇（狀態補齊、真值加盟率、發起與分城履約／違約） |
| `logic/coalition_step.js` | D-062～D-064 合縱月度步進下篇（盟軍限期實質出兵、拖延與私下議和、AI 合縱伐玩家與伐強邦） |
| `logic/coalition_view.js` | D-062／D-064 純感知合縱邀請估計、聯軍進度視圖、地圖盟軍投影與合縱耳目傳聞（零真相讀取） |
| `logic/session_helpers.js` | `Game.Session` 存檔組裝、玩家認知檢視表、動態國家列表與讀檔驗證輔助 |
| `logic/session_turn.js` | 從 `session.js` 拆出之單月原子推進、快轉迴圈與寫檔前 full 驗證提交 |
| `logic/session_court.js` | `Game.Session` 第三階段朝廷公開查詢與朝廷命令原子執行（附 D-034 回執） |
| `logic/session_state.js` | `Game.Session` 4A 與 D-034 查詢、預覽與政令原子執行輔助 |
| `logic/session_4ap.js` | `Game.Session` 4A+ 查詢、奏章原子批閱與舊 4A 存檔決定性補齊 |
| `logic/session.js` | 畫面層唯一門面（閉包持有 `truth` 與 `_dynamicState`，對外轉發） |
| `logic/map_labels_geom.js` | 從 `map_geom.js` 拆出之文字框估算與四級地名防重疊純幾何（零 DOM、零真相鍵） |
| `logic/map_geom.js` | D-029 地圖純幾何計算（凸包自然收邊、Voronoi 半平面分區、領土合併與邊界分類；零 DOM） |
| `logic/ai_errors.js` | AI 連線金鑰去敏、錯誤解析（物件／陣列格式）、HTTP 狀態分類與 `no-cors` 探測 |
| `logic/ai_client.js` | 設定頁通用 OpenAI 相容 AI 連線測試、設定存取與本機每日計數 |

---

## 二、可動清單（畫面層 `/ui/` 與進入點）

日後交給 Muse 或替換 UI 風格時，可依 `docs/DATA_FORMAT.md` 自由重寫或修改（但不得繞過 `Game.Session`／`Game.AIClient`，不得要求修改 `/logic`）：

| 檔案路徑 | 職責摘要 |
|---|---|
| `index.html` | 進入點 HTML（支援 `file://` 直接雙擊開啟，以一般 `<script>` 依序載入） |
| `ui/style.css` | 樸素紙墨介面樣式（無動畫；4A 不再加行） |
| `ui/state_ops.css` | 4A 與 D-034 政務／軍務／外交、預覽回執、國情面板與城池清單專用樣式（無動畫） |
| `ui/experience_4ap.css` | 4A+ 一屏固定版面（1280×800）、單行國情列、印章頭像、人物卡、奏章與關係圖專用樣式（無動畫；不改 `style.css`） |
| `ui/map.css` | D-029 策略領土地圖專用樣式（仿古紙底、縮放控制列、浮動提示框與圖示圖例；無動畫） |
| `ui/map_labels.js` | D-029 仿古毛筆感系統字體地名繪製與「圖示＋說明」圖例渲染器 |
| `ui/map_interact.js` | D-029 地圖縮放、拖曳、懸停提示、點選切換國家與 D-034 點選城池詳情控制器 |
| `ui/map_svg.js` | D-029 策略遊戲式純 SVG 領土地圖繪製器（含 4A 已知軍隊行軍標示） |
| `ui/screen_select.js` | 選國畫面、公開檔案檢視與不可逆選國確認 |
| `ui/screen_court.js` | 朝廷畫面與 4A+ 右欄朝廷分頁（整合待批奏章、Top 6 人物卡、命令預覽回執與摺疊人才／暗訪） |
| `ui/screen_city_panel.js` | D-034 國情總覽、每月變化摘要、我國城池清單與地圖點城詳情 |
| `ui/screen_state_ops.js` | 4A 與 D-034 內政／軍事／外交三分頁選單（支援嵌入 4A+ 右欄分頁） |
| `ui/panel_topbar.js` | D-035 上方單行國情列、奏報可信度懸停提示、待批奏章徽章與回合按鈕 |
| `ui/panel_events.js` | D-035 下方事件列（一行一則、本月要事 Top 3 置頂與點開詳情） |
| `ui/panel_court_cards.js` | D-036 姓氏印章頭像、Top 6 重臣卡、群臣摺疊區與首屏 ≤ 80 字詳情 |
| `ui/panel_memorials.js` | D-037 待批奏章清單、兩層預覽與批閱回執渲染 |
| `ui/graph_svg.js` | D-036 朝廷關係圖與列國關係圖純 SVG 繪製與點選原因框 |
| `ui/screen_game.js` | D-035 一屏國政主畫面殼（單行國情列＋左圖大/小/收起＋右 6 分頁＋下方事件列） |
| `ui/screen_settings.js` | AI 服務設定頁（端點網址、金鑰、模型名稱）與連線測試結果畫面 |
| `ui/main.js` | 啟動載入檢查、損壞存檔回報與分頁切換 |

---

## 三、測試與掃描工具（`/tests/`）

| 檔案路徑 | 職責摘要 |
|---|---|
| `tests/tests.html` | 瀏覽器開啟即自動執行的第一階段測試頁 |
| `tests/test_fixtures_good.js` | 手工固定好世界對照組 G1~G3 與基準世界 |
| `tests/test_fixtures_bad.js` | 手工固定壞世界 B1~B13 與 B13 錯誤算法對照 |
| `tests/test_fixtures_boundary.js` | v0.4 常數敏感度測試專用單因邊界世界構造 |
| `tests/test_sensitivity.js` | 常數表 v0.4 雙極端嚴格敏感度測試 |
| `tests/test_ai_client.js` | 通用 OpenAI 相容 AI 連線與假網址金鑰不外洩測試 |
| `tests/tests_batch200.js` | 200 個種子分批批量驗證與領地／小邦連通檢查 |
| `tests/test_turn_phase2.js` | 第二階段自動化測試 11~13（24 月決定性、12+12 存讀一致、情報延遲構造情境） |
| `tests/test_turn_iso_atomic.js` | 第二階段自動化測試 14~15（玩家認知真相隔離、回合原子性與寫檔回滾） |
| `tests/test_turn_stops_and_cal.js` | 第二階段自動化測試 17~18（停下規則 `(a)~(e)` 構造情境、12 月旗標、D-007 與純函式觸發點） |
| `tests/test_turn_health.js` | 第二階段自動化測試 16（50 種子 × 120 個月健康度模擬、最大存檔與耗時統計） |
| `tests/tests_runner_phase2.js` | 第二階段測試 11~18 串接與報表 HTML 區塊產生器 |
| `tests/test_court_init_iso.js` | 第三階段自動化測試 19、23、27（朝廷生成決定性與內憂一致、真相隔離、含朝廷操作存讀一致） |
| `tests/test_court_rebel_succ.js` | 第三階段自動化測試 20、21、22（D-026 有跡可循、D-028 新國結構與連通、繼承鏈與攝政） |
| `tests/test_court_reports_cmd.js` | 第三階段自動化測試 24、26（D-027 奏報準確度統計與四種扭曲、7 類命令效果副作用與回滾） |
| `tests/test_court_health.js` | 第三階段自動化測試 25（50 種子 × 120 月健康度、割據／政變分佈、騙子間諜比例） |
| `tests/tests_runner_phase3.js` | 第三階段測試 19~27 串接與報表 HTML 區塊產生器 |
| `tests/tests_report.js` | 測試結果 HTML 報表渲染 |
| `tests/test_map_upgrade.js` | D-029 測試 28（點落格、SVG 決定性、worldHash、零真相鍵、200 種子測時、國名國都零重疊、遠方叛變認知延遲） |
| `tests/tests_runner_map.js` | 測試 28 獨立串接與報表區塊渲染器（不增加 `tests_runner.js` 行數） |
| `tests/test_phase4a_core.js` | 第四階段 A 測試 29～32（決定性、存讀一致、原子性、真相零外洩、加速雜湊不變與 `serialize_fast` 等價） |
| `tests/test_phase4a_war.js` | 第四階段 A 測試 33～36（D-033 戰報與兵權、攻城易手與遷都、滅國、外交信用與和約） |
| `tests/test_phase4a_health.js` | 第四階段 A 測試 37（50×120 月健康度與首年滅亡率）與測試 38（D-034 全面驗證） |
| `tests/test_phase4ap_core.js` | 4A+ 測試 39（決定性、存讀與舊 4A 存檔相容）、測試 40（零真相洩漏與奸臣逐字一致）、測試 42（要事排序與字長上限） |
| `tests/test_phase4ap_memorials.js` | 4A+ 測試 41（奏章預覽一致、延遲／逾期後果與快轉停下）與測試 44（1280×800 版面無整頁捲動） |
| `tests/test_phase4ap_health.js` | 4A+ 測試 43（50 種子 × 120 月年奏章數、六類占比、逾期對照差值與測試 25 叛變對照） |
| `tests/tests_runner_4ap.js` | 測試 39～49 串接與報表渲染器 |
| `tests/test_phase4app_audience.js` | 4A++ 測試 45（上朝核心／留中／奸臣與理由詞庫一致／異動標籤）與測試 46（不上朝零懲罰＋主動 vs 對照壓力回報） |
| `tests/test_phase4app_ui_map.js` | 4A++ 測試 47（D-039 分欄）、測試 48（D-040 外交資訊卡）、測試 49（D-041 板塊 100% 覆蓋與出兵聯動） |
| `tests/tests_runner_4app.js` | 4A++ 測試 45～49 串接與報表渲染器 |
| `logic/exp4app_const.js` | 4A++ 專用常數表（D-038～D-041 與異動徵兆標籤門檻） |
| `logic/audience_templates.js` | D-038 擴充朝會議題（6 則）與忠奸共用公開表態理由詞庫 |
| `logic/audience_resolve.js` | D-038 朝會議題配對、公開表態、兩層預覽與裁決結算 |
| `logic/audience_engine.js` | D-038 上朝生命週期引擎（開朝、留中、退朝、跨月零懲罰清理） |
| `logic/audience_session.js` | D-038 上朝原子寫檔包裝與驗證 |
| `logic/session_4app.js` | 4A++ `Game.Session` 公開便利門面（不增 `session.js` 行數） |
| `logic/relations_columns.js` | D-039 朝廷陣營分欄與外交五欄純邏輯 |
| `logic/diplomacy_cards.js` | D-040 外交國家資訊卡純邏輯與玩家外交即時邊同步 |
| `logic/map_plates.js` | D-041 完整外框 Voronoi 板塊推導、記憶體快取、小國實色與行軍路線幾何 |
| `ui/panel_court_tab.js` | D-038 新朝廷分頁 UI（頂部上朝按鈕、緊急奏章、Top 6 人物卡） |
| `ui/panel_audience.js` | D-038 上朝一屏覆蓋層 UI（單行派系著色表態名單＋點開理由） |
| `ui/panel_relations_cols.js` | D-039 朝廷分欄與外交五欄 UI（中立／不詳採精簡國色標籤網格；取代 `ui/graph_svg.js` 引用） |
| `ui/panel_diplomacy_cards.js` | D-040 / D-043 外交國家資訊卡 UI（含叛變出處與遠方國家一行精簡卡） |
| `ui/panel_assault_advisor.js` | D-042 軍事面板勝算估計／推薦武將與點地圖敵城出兵小窗 UI |
| `ui/panel_court_situation.js` | D-047 朝堂局勢摘要與彈劾／舉報卡純繪製 |
| `ui/panel_war_settlement.js` | D-059 破城戰後結算卡（安撫／劫掠）與戰役戰報總結 UI |
| `ui/panel_coalition.js` | D-062～D-064 合縱發起表單（含純感知預估與分城指定）、聯軍進度與合縱耳目傳聞 UI |
| `ui/experience_4app.css` | 4A++ / 4A+++ 專用樣式表（零動畫、1280×800 一屏、大地圖朝廷卡防截斷） |
| `logic/assault_intel.js` | D-042 玩家認知城防與守軍情報初始化與月度刷新（零真相鍵） |
| `logic/assault_sim.js` | 從 `assault_estimate.js` 拆出之單次攻城／野戰模擬與公開資訊武將分布抽樣 |
| `logic/assault_estimate.js` | D-042 純函式 `estimateAssault`（沿用實際戰鬥公式、純認知輸入、獨立 `rng.fork`） |
| `logic/assault_general_eval.js` | 4B-1.5 B 回合（D-053）：與朝堂統一的出兵異動警告（≤2 人）與純公開資訊選將白話長短處 |
| `logic/assault_recommend.js` | D-042 建議兵力（500 一級）、統一推薦武將排序與地圖敵城小窗資料 |
| `ui/map_svg_layers.js` | 從 `ui/map_svg.js` 拆出之道路、節點、軍隊、來犯敵軍預警與行軍預覽 SVG 圖層建構 |
| `ui/panel_military_tab.js` | 從 `ui/screen_state_ops.js` 拆出之軍事分頁與地圖出兵聯動 |
| `logic/diplomacy_rebel.js` | D-043 承認叛變新國得失說明預覽與實際關係數值同步 |
| `logic/diplomacy_call_ally.js` | 4B-1.5 B 回合（D-054）：玩家約盟共伐按鈕清單與純感知三段成功機會預覽（零真相讀取） |
| `logic/clarity_const.js` | D-044～D-048 資訊清楚化顯示常數與白話文案（深凍結，不改既有公式） |
| `logic/clarity_text.js` | D-045 兵力上限拆解、D-046 效果白話估算、D-048 他國城池資訊列（只用於顯示） |
| `logic/garrison_advice.js` | D-044 守城建議兵力（只讀感知守軍與已抵達傳報，沿用攻城模擬，快取） |
| `logic/court_situation.js` | D-047／D-049 朝堂局勢摘要（同宗分群）、彈劾證據與處置白話（不改朝堂機制） |
| `tests/test_phase4appp.js` | 4A+++ 測試 50～53（真相隔離、無副作用可重現、建議兵力最小檔位、承認新國數值一致） |
| `tests/test_phase4appp_sim.js` | 4A+++ 測試 54（新鮮情報勝算校準與貼近真人 50×120 上朝模擬，僅回報） |
| `tests/test_phase4b1_clarity.js` | 4B-1 測試 55～61（守軍感知隔離、上限拆解、效果估算、證據強弱、資訊列、朝堂同宗摘要） |
| `tests/tests_runner_4b1.js` | 測試 55～61 串接（不改既有測試判定） |
| `tests/test_phase4b15_round_a.js` | 4B-1.5 A 回合測試 62～65（回師卡死回歸、輾轉歸國與讀檔修復、在外軍隊真月數與地圖標籤、攻城半損停下） |
| `tests/test_phase4b15_round_b.js` | 4B-1.5 B 回合測試 66～69（國情總覽掛回、異動一致與公開選將理由、約盟共伐純感知預覽、斥候來犯預警與地圖繪製） |
| `tests/tests_runner_4b15.js` | 測試 62～69 串接（不改既有測試判定） |
| `tests/test_phase4b15_round_c.js` | 4B-1.5 C 回合測試 70～72（AI 求和不代決、附條件和談、戰利品與安撫／劫掠） |
| `tests/test_phase4b15_round_c_b.js` | 4B-1.5 C 回合測試 73～75（選將適任分與真相隔離、叛心區間與賞罰預覽、戰役戰報與舊存檔） |
| `tests/test_phase4b3_coalition.js` | 4B-3 合縱外交測試 76～79（玩家合縱與預覽隔離、盟軍出兵與地圖進度、背約嫌隙、AI 頻率上限與傳聞隔離） |
| `tests/tests_runner_4b15c_4b3.js` | 測試 70～79 串接（不改既有測試判定） |
| `tests/node_run.js` | Node 無頭執行既有測試頁的輔助（需本機 jsdom；不改測試判定） |
| `tests/tests_runner_phase4a.js` | 測試 29～44 串接與報表渲染器 |
| `tests/headless_boot.js` | JavaScriptCore 無頭邏輯層載入器（終端機驗證輔助） |
| `tests/headless_worldhash.js` | JavaScriptCore 200 種子 `worldHash` 重算驗證腳本 |
| `tests/tests_runner.js` | 測試 1～38 主執行器 |
| `tests/scan.sh` | 純 `bash` 與 `grep` 實作的 S1~S7 原始碼靜態掃描腳本 |

---

## 四、設計文件（`/docs/`）

| 檔案路徑 | 維護者與權限說明 |
|---|---|
| `docs/PROJECT_BRIEF.md` | **由主設計維護**（總綱 v1.1，實作者不可自行修改） |
| `docs/PLAYABILITY_CHECK.md` | **由主設計維護**（可玩性檢查規格 v0.3，實作者不可自行修改） |
| `docs/DECISIONS.md` | **由主設計維護**（設計決定紀錄，實作者不可自行修改） |
| `docs/DATA_FORMAT.md` | 由 Antigravity 依實際程式碼撰寫、主設計（Grok）審查 |
| `docs/FILES.md` | 由 Antigravity 撰寫並隨各階段檔案增減同步更新 |
| `docs/PLAN_4B15C_4B3.md` | 4B-1.5 C 回合與 4B-3 合縱外交合併實作計畫書 |
| `docs/PLAN_4B4_PRESSURE_NEGOTIATION.md` | 4B-4「壓迫感與談判」實作計畫書 |
| `logic/pressure_const.js` | 4B-4 亂世程度、覬覦分數、屯兵預警與勒索專用常數表（深凍結） |
| `logic/pressure_covet.js` | D-066 鄰國覬覦分數六因子計算與同時對玩家開戰／威脅上限控管 |
| `logic/pressure_ultimatum.js` | D-068 從 `pressure_engine.js` 拆出之勒索條件生成、條款執行與開戰派兵 |
| `logic/pressure_engine.js` | D-067 邊境屯兵預警（2–4 月、情報誤差／漏報、玩家增防重評撤兵）引擎 |
| `logic/pressure_view.js` | 4B-4 純感知壓迫感視圖、地圖屯兵投影與本月要事匯入 |
| `logic/negotiation_const.js` | 4B-4 通用談判回合、五行動、虛張聲勢與估計區間常數表（深凍結） |
| `logic/negotiation_templates.js` | D-070 春秋口吻談判與勒索純資料台詞模板庫（依性格 × 場合 × 階段，深凍結） |
| `logic/negotiation_resolve.js` | D-069 從 `negotiation_engine.js` 拆出之談判結案後果執行與使臣選取 |
| `logic/negotiation_engine.js` | D-069／D-070 通用談判引擎（勒索／議和／結盟、五行動、耐心歸零與虛張聲勢扣信） |
| `logic/negotiation_view.js` | D-069 純感知談判視圖（AI 耐心估計區間、底牌提示與風險提示） |
| `ui/panel_pressure.js` | D-067／D-068 醒目屯兵預警卡、勒索使者卡與頂部緊急警報條 UI |
| `ui/panel_negotiation.js` | D-069 談判一屏覆蓋層 UI（台詞、耐心估計條、底牌提示、風險提示、五行動按鈕） |
| `ui/screen_select_profile.js` | D-071 從 `ui/screen_select.js` 拆出之公開背景檔案檢視與開局佔位卡 |
| `tests/test_phase4b4_pressure.js` | 4B-4 測試 80～83（覬覦排序、屯兵誤差與重評、勒索流程、開戰上限與存讀往返） |
| `tests/test_phase4b4_negotiation.js` | 4B-4 測試 84～86（通用談判、虛張聲勢與 C-1 逾期、三種亂世程度 10 年統計） |
| `tests/tests_runner_4b4.js` | 4B-4 測試 80～86 串接器（不改既有測試判定） |
| `docs/PLAN_4B5_SUMMIT_COURT.md` | 4B-5「會盟與廷議」實作計畫書 |
| `logic/summit_const.js` | 4B-5 會盟間隔、盤算、暗盤、議程表決與背盟專用常數表（深凍結） |
| `logic/summit_templates.js` | D-074 春秋口吻會盟台詞模板庫（純資料，深凍結） |
| `logic/summit_engine.js` | D-072／D-073 會盟排程、真實盤算與感知推測 |
| `logic/summit_step.js` | D-072 從 `summit_engine.js` 拆出之盟約成立、AI 背景結算、歲貢與背盟月結 |
| `logic/summit_dark_deal.js` | D-073 從 `summit_resolve.js` 拆出之盟主加權計票、議程發言與暗盤四行動 |
| `logic/summit_resolve.js` | D-074 三議程表決、退席、盟主號召出兵與背盟處理 |
| `logic/summit_view.js` | 4B-5 純感知會盟視圖與本月要事匯入（零真相鍵） |
| `logic/court_debate_const.js` | 4B-5 廷議五類議題、派系、頻率上限與忠誠怨氣常數表（深凍結） |
| `logic/court_debate_templates.js` | D-076 廷議四角色台詞、派系互駁與事後回顧模板庫（純資料，深凍結） |
| `logic/court_debate_engine.js` | D-075／D-076 廷議觸發、真實利弊計分、大臣發言與互駁 |
| `logic/court_debate_step.js` | D-075／D-077 從 `court_debate_engine.js` 拆出之月度觸發與事後事實回顧追蹤 |
| `logic/court_debate_resolve.js` | D-077 廷議採納／乾綱獨斷、忠誠怨氣叛變連動、操作帶入與純感知視圖 |
| `ui/experience_4b5.css` | 4B-5 會盟與廷議醒目卡片、覆蓋層、派系標籤與對話氣泡樣式 |
| `ui/panel_summit.js` | D-074／D-078 會盟卡片與覆蓋層（盤算推測、暗盤、三議程與盟主號召出兵） |
| `ui/panel_court_debate.js` | D-076／D-078 廷議卡片與對話覆蓋層（派系＋官職＋姓名＋感知評等、互駁、拍板） |
| `tests/test_phase4b5_summit.js` | 4B-5 測試 87～90（會盟頻率／盤算隔離／暗盤四行動／投票與背盟） |
| `tests/test_phase4b5_court_debate.js` | 4B-5 測試 91～94（廷議觸發與立場／統計檢定／怨氣叛變連動／存讀與 10 年統計） |
| `tests/tests_runner_4b5.js` | 4B-5 測試 87～94 串接器（不改既有測試判定） |
| `docs/PLAN_4B6_TUNING.md` | 4B-6「體感加強與數值調整」實作計畫與調校紀錄 |
| `tests/test_phase4b6_tuning.js` | 4B-6 測試 95～98（受邀模型與首次會盟、賞罰倍率與 AI 原值、感知回饋與台詞、歲貢盟約疊加上限） |
| `tests/tests_runner_4b6.js` | 4B-6 測試 95～98 串接器（不改既有測試判定） |
