# 4B-1.5 試玩小修 規格（給 Antigravity，2026-12-08）

基準版本：main 1031f6c（4B-1 已合併，由雲端代理在 GitHub 上完成，不是 Antigravity 做的；動手前先讀 docs/DECISIONS.md 的 D-044～D-049 與 docs/FILES.md 了解 4B-1 新增的檔案）。
新增 DECISIONS 從 D-050 起，日期 2026-12-08。下列行號以 1031f6c 為準，屬「推測」，請自行查證。
分兩回合：A 回合做 1＋2；B 回合做 3＋4＋5。一回合只做該回合的項目。

## A-1　BUG：軍隊回師永久卡死（最優先）
症狀：某將 2000 人在敵城原地數年不動，「命回師」按鈕灰掉。
推測原因：
- RECALL_ARMY 找不到回國都的路仍回 ok:true，並寫入 route=[]（logic/war_armies.js 約 131-148）。
- 歸建要同時符合 returning、無 edgePos、所在城為己城、route 為空（約 261-265）；行軍只在 edgePos 或 route.length>0 時走（約 232）→ 停在敵城的 returning＋空路線永遠不動。
- canRecall = status !== 'returning'（logic/state_view_4a.js 約 204）→ 按鈕被鎖。
- 戰敗自動回師（logic/war_battle_step.js 約 76-80）、中途斷邊清路（war_armies.js 約 240）、國都在途中易手，都會落入同一狀態。
重現：種子 AUDIT_STUCK_1，把 2000 人軍隊設 status=returning、route=[]、停在鄰近國都的敵城 N009，推 36 個月仍 2000 人原地。
要求：
1. 回師找不到路不可當成功（回傳失敗並給白話原因，或改找任一己城）。
2. returning 但無有效路線時，每月重尋回國都或最近己城的路。
3. 連續數月（常數，放 const 檔）仍無路，就「輾轉歸國」：兵併入最近己城守軍，可有折損，並出一則白話奏報。
4. 玩家永遠有可操作的按鈕，不能被鎖死。
5. 既有存檔讀檔後要自動修好（使用者存檔裡就有一支卡住的軍隊）。
6. 新增回歸測試重現上述卡死情況並驗證修好。

## A-2　在外軍隊資訊
現況：在外軍隊只顯示將名、兵數、所在城、英文 status（marching/sieging/returning/garrison）（ui/panel_military_tab.js 約 101）。
要求：
- 狀態改中文；顯示目的地、剩餘月數（真月數；buildDashboardView 的「餘 N 月」誤用 route.length，state_view_4a.js 約 143-144，一併修）、現兵／出發兵、補給白話。
- 卡住或重尋中顯示「歸途受阻」並說明正在做什麼。
- 地圖上己方軍隊標記加小標籤：兵數，行軍中加剩餘月（ui/map_svg_layers.js 約 144-156）。
- 攻城中顯示已圍月數與白話戰況（只用己方資訊）。攻城兵損達出發兵力一半時，快轉停下並出奏報讓玩家決定撤不撤（必須守住測試 16）。

## B-3　掛回國情總覽
ui/screen_city_panel.js 的 renderDashboardPanel（約 44-91：外交威望、隱患徵兆數、交戰／盟國、執行中軍務、府庫／兵冊／存糧趨勢）從未被 ui/screen_game.js 呼叫。掛到顯眼處（例如城池分頁最上方或新分頁），感知值照舊標 *，讓玩家一眼看出這幾個月是變好還是變壞。

## B-4　「有異動」誤報
logic/assault_recommend.js 約 133：arrivedSignCount>0 就加「已有異動傳聞，授以兵權宜慎」，中後期幾乎人人中標；朝堂標籤（logic/character_tags.js 約 125-127）是計分、最多標 2 人。改成跟朝堂標籤一致，只標真正可疑的少數；每位推薦將領附白話的長處／短處（只用公開資訊，不洩漏真實能力值）。
assault_recommend.js 已 339 行，不准再加長，新邏輯放新檔。

## B-5　外交
(a) 玩家主動「約盟共伐〇〇」：CALL_ALLY 已存在（logic/diplomacy.js 約 226-256，AI 已在用），玩家只能回應別人。對「已結盟、且我方正與某國交戰」的盟國加按鈕，附白話預覽（依感知資訊估對方答應機會），沿用既有 AI 回應邏輯。
(b) 敵軍來犯預警：外國軍隊朝玩家領土行軍時，在接觸前出斥候急報，例如「斥候急報：〇國大軍約〇〇人，預計〇月內抵達〇〇城」。數字模糊、來自感知層（可延遲、可不準），絕不讀真相。回報後在地圖上畫出該敵軍。

## 這輪不做
AI 侵略／互打頻率常數（war_const.js 1.90 兵力倍數、滾雪球權重等）不准改；4B-2 戰鬥分工與戰報、合縱談判、兵團拖曳都不做。

## 鐵則
- 純 HTML/CSS/JS、window.Game 命名空間、不用 import/export。
- 邏輯檔不碰 DOM；常數放 const 檔；真相與感知資料嚴格分離。
- 單檔 ≤400 行（≥380 先拆；拆後 ≤340）；第一階段凍結檔不動；不放寬任何既有測試；不新增 4B-2 以後的功能。
- 專案內絕不寫入任何 API 金鑰。
- 錨點全部守住：worldHash C19D4BCC；測試 16（每年事件 ≤18、平均快轉 ≥2.0 月）；測試 25（玩家被動叛亂 ≤2、單國 ≤3）；測試 28（0 重疊）；測試 43；存檔 ≤600,000 B；tests/scan.sh 通過。
- 這台 Mac 沒有 Node，tests/node_run.js 不能用；照原本 jsc 方式跑全測（含 4B-1 新增的 tests/tests_runner_4b1.js），新測試也要接進 jsc 跑法，回報每個錨點的實際數字。
- 每項改動在 docs/DECISIONS.md 加一列（D-050 起），更新 docs/FILES.md。
- 完成後不要 git commit / push，留給使用者確認。
