# docs/PLAYABILITY_CHECK.md：利弊平衡與可玩性檢查（v0.4）

> 狀態：v0.4（v0.3 加上第 11 節敏感度測試判定修訂），為第一階段可玩性檢查的正式規格。
> 標記說明：【v0.2-n】是 v0.2 依審閱八項修正所改；【v0.3-n】是 v0.3 依使用者五點意見所改。
> 原則：每一條檢查都由程式直接算出「數值、門檻、通過或失敗」。所有門檻放在常數表 `CONST`，由參數傳入，邏輯程式裡不得出現寫死的門檻。

---

## 0. 前提

### 0.1 世界資料需要的欄位（名稱以 DATA_FORMAT.md 為準，概念不可少）

| 概念 | 假設欄位 | 說明 |
|---|---|---|
| 國力級別 | `country.tier` | 1=霸主級、2=大國、3=中等、4=小國、5=彈丸 |
| 兵力 | `country.troops` | 可動員兵力（整數） |
| 糧倉存量 | `country.foodStock` | 單位：人月口糧 |
| 年產糧 | `country.foodYield` | 全年收成總量，於收成月一次入倉 |
| 人口 | `country.population` | 決定每月糧食消耗 |
| 節點 | `node.owner`、`node.type`（都／邑／關）、`node.defense` | 守備係數 |
| 連線 | `edge.distance`、`edge.terrain`、`edge.ford` | 地形：平原／丘陵／山地／河川／關隘 |
| 關係（真相） | `truth.relations` | 敵對、中立、友好、盟約（有效或名存實亡）、藩屬、婚姻、質子 |
| 關係（公開） | `public.relations` | 公開檔案的說法 |
| 世仇與擴張 | `truth.feuds`、`truth.expansionist` | 誰仇視誰、誰有擴張野心 |
| 內部隱憂 | `truth.internalRisks[]` | 每項含 `severity`（1~3）與 `clueTag` |

### 0.2 判定依據
- **過關與否一律按隱藏真相計算**（名存實亡的盟約不算活路）。
- 第 6 節另外檢查「公開檔案有沒有留線索」，確保玩家查得到致命威脅。

### 0.3【v0.2-新】世界生成不得呼叫 AI
世界生成、公開檔案文字、檢查器全部由種子與模板決定，不得呼叫任何 AI 服務。否則「同種子同開局」不成立，第一階段也會在沒填金鑰時無法開局。

---

## 1. 衍生量（所有檢查共用）

1. **行軍月數** `T(a→b)`：國 a 任一節點到 b 國都的最短路徑，每段連線的月數是 `distance × TERRAIN_COEF[terrain] × SEASON_COEF[REF_SEASON]`，渡口再加 `FORD_PENALTY`。
2. **可及**：`T(a→b) ≤ THREAT_REACH_MONTHS` 時，a 可以觸及 b。
3. **【v0.3-1】敵國集合（有方向性）** `Enemies(x) = { a ： 真相中 a 對 x 敵對，或 a 把 x 列為世仇，且 T(a→x) ≤ THREAT_REACH_MONTHS }`
   只看「a 怎麼看 x」。a 單方面仇視 x，就算 x 不在乎 a，a 仍然對 x 構成威脅，計入 `Enemies(x)`；反過來，x 單方面仇視 a，不會讓 a 計入 `Enemies(x)`。
4. **【v0.2-2】a 對 c 的可投入兵力** `C(a|c)`：
   `C(a|c) = max( troops(a) × MIN_COMMIT_RATE , troops(a) − Σ_{f ∈ Enemies(a), f ≠ c} RESERVE_RATE × troops(f) )`
   計算 a 要預留多少兵防自己的敵人時，**排除 c 本身**，因為 c 正是 a 要攻打的對象。盟友支援 c 時也用同一公式，算 `C(ally|c)`。
5. **險要度** `Fort(c)`：從每個 `Enemies(c)` 到 c 國都的最短路徑上，山地與關隘路段所佔的距離比例，取平均（0~1）。
6. **本國防禦力** `D(c) = troops(c) × capitalDefense(c) × (1 + TERRAIN_DEFENSE_BONUS × Fort(c))`
7. **【v0.2-1】盟友分兩類**（都以真相為準，且須在 `ALLY_REACH_MONTHS` 內能抵達 c 國都）：
   - **真實盟友** `TrueAllies(c)`：有實際有效的盟約，或是真心庇護 c 的宗主國。
   - **可拉攏對象** `Potential(c)`：目前沒結盟、真相中不敵對，而且與 c 有共同敵人；或者與 c 有婚姻、質子關係，且真相中不敵對。
8. **【v0.2-1】盟友支援力**
   `A(c) = Σ_{TrueAllies} C(x|c) × ALLY_CONTRIB_RATE + Σ_{Potential} C(x|c) × ALLY_CONTRIB_RATE × POTENTIAL_ALLY_RATE`
   可拉攏對象只是「也許會來」，所以要乘上折扣常數 `POTENTIAL_ALLY_RATE`。

---

## 2. 單國檢查（每個主要國家都要算；任一國的任一條失敗，整個世界就判定失敗）

| 編號 | 檢查 | 公式 | 通過條件 |
|---|---|---|---|
| C1 | 單一強敵壓力 | `max_{e∈Enemies(c)} C(e|c) / (D(c) + A(c))`；沒有敵國時為 0 | `≤ THREAT_RATIO_MAX` |
| C2 | 四面受敵 | `Σ_{e} C(e|c) × COMBINED_DISCOUNT / (D(c) + A(c))` | `≤ COMBINED_THREAT_MAX` |
| C3 | 【v0.2-3】首年糧食模擬 | 見下方 | 模擬期間最低存量 `≥ FOOD_BUFFER_MONTHS × 每月消耗` |
| C4 | 年度糧食平衡 | `foodYield / (population × FOOD_PER_CAPITA × MONTHS_PER_YEAR)`【v0.3-2】 | `≥ ANNUAL_FOOD_MIN` |
| C5 | 活路數量 | 第 3 節命中的活路類型數 | `≥ MIN_PATHS`；夾縫小邦用 `MIN_PATHS_WEDGE` |
| C6 | 至少一項優勢 | 第 4 節優勢命中數 | `≥ 1` |
| C7 | 至少一項劣勢 | 第 4 節劣勢命中數 | `≥ 1`；`tier ≤ STRONG_TIER_MAX` 的國家用 `MIN_DISADV_STRONG` |
| C8 | 【v0.2-5】平衡帶 | `score = 優勢加權總分 − 劣勢加權總分` | 落在 `BALANCE_BAND_BY_TIER[tier]` 之內；夾縫小邦用 `BALANCE_BAND_WEDGE` |
| C9 | 不孤立 | 可觸及的國家數（含背景小邦，不分敵友） | `≥ MIN_INTERACTIONS` |

**【v0.2-3】C3 首年糧食模擬（取代 v0.1 的「撐過冬天」）**
- 開局月份固定為 `START_MONTH`，收成月固定為 `HARVEST_MONTH`，冬季月份固定為 `WINTER_MONTHS`（常數陣列）。
- 模擬範圍：從 `START_MONTH` 那個月起，到「開局後第一段連續冬季月份」的最後一個月為止（含）。以預設值來說，是三月到隔年一月，共 11 個月。月份超過 `MONTHS_PER_YEAR` 就從 1 重新算。
- 起始存量 = `foodStock`。
- **【v0.3-5】月內順序固定為：① 收成入倉 → ② 扣當月口糧 → ③ 記錄月底存量。**
  - ① 若當月是 `HARVEST_MONTH`，存量加上 `foodYield`。
  - ② 存量減去 `population × FOOD_PER_CAPITA`。
  - ③ 記下扣完之後的月底存量。
- 通過條件：所有月底存量的最小值 `≥ FOOD_BUFFER_MONTHS × population × FOOD_PER_CAPITA`。
- 這樣一次就涵蓋「收成前青黃不接」和「冬天」兩種斷糧。v0.1 的「冬季前剩餘收成」不再單獨計算，已經包含在逐月模擬裡。
- 第一階段的模擬不計戰爭、災荒與賑災，只看結構上能不能活。
- 開局月份與收成月份會一併寫入 DECISIONS.md，第二階段的回合系統必須沿用同一組常數，不可自行另訂。

---

## 3. 活路類型（C5 用；每一類命中就算 1 條，同類只算一次）

| 編號 | 活路 | 判定 |
|---|---|---|
| P1 | 有真實盟友 | `TrueAllies(c)` 不為空 |
| P2 | 有可拉攏對象 | `Potential(c)` 的國家數 `≥ MIN_RECRUITABLE` |
| P3 | 有可併吞的小邦 | 存在可觸及的背景小邦，或 `tier ≥ MINOR_TIER_MIN` 的國家 m，`troops(c) ≥ D(m) × ANNEX_RATIO`，且 m 沒有被比 c 更強的國家真心庇護 |
| P4 | 天險固守 | `Fort(c) ≥ FORTRESS_MIN`，而且 `D(c) ≥ max C(e|c) × FORTRESS_HOLD_RATIO` |
| P5 | 強敵互相牽制 | c 的兩個最強敵國在真相中彼此敵對，且兩國兵力比落在 `[1/MUTUAL_DETER_RATIO, MUTUAL_DETER_RATIO]` |
| P6 | 依附大國 | 存在可觸及、`tier ≤ STRONG_TIER_MAX` 的國家，真相中與 c 不敵對，而且沒有吞併 c 的擴張野心 |

---

## 4. 優勢與劣勢（C6、C7、C8 用；權重放在 `CONST.W`）

**優勢**：A1 糧食充裕（C4 數值 `≥ FOOD_SURPLUS_MIN`）；A2 易守難攻（`Fort ≥ FORTRESS_MIN`）；A3 有真實盟友（P1）；A4 有可併吞目標（P3）；A5 底下有真心服從的藩屬；A6 人口多於同級平均 `× POP_ADV_RATIO`；A7 兵力多於最強敵國 `× TROOP_ADV_RATIO`。

**劣勢**：D1 強敵在側（C1 數值 `≥ THREAT_WARN_RATIO`）；D2 糧食吃緊（C4 數值 `< FOOD_TIGHT_MAX`）；D3 假盟約（公開說有，真相是名存實亡或盟友私通敵國）；D4 嚴重內憂（`severity ≥ RISK_SEVERE`）；D5 四戰之地（可觸及國家數 `≥ CROWDED_MIN`）；D6 宗主有吞併野心；D7 有世仇在側。

---

## 5. 世界層級檢查

| 編號 | 檢查 | 通過條件 |
|---|---|---|
| W0 | 【v0.2-4】主要國家總數 | 在 `[MAJOR_COUNT_MIN, MAJOR_COUNT_MAX]`（15~25） |
| W1 | 地圖連通 | 所有節點同屬一個連通圖 |
| W2 | 無重名 | 國名、君主名、節點名全世界不重複 |
| W3 | 國力級別分佈 | 每一級的國家數都在 `TIER_COUNT_RANGE[tier]` 之內 |
| W4 | 夾縫小邦 | `tier ≥ WEAK_TIER_MIN`、且 `Enemies` 或可觸及國家中有 `≥ WEDGE_STRONG_NEIGHBORS_MIN` 個 `tier ≤ STRONG_TIER_MAX` 國家的國家數，在 `[WEDGE_MIN, WEDGE_MAX]`。被判定為夾縫小邦的國家，標記 `wedge: true`，C5、C8 改用夾縫門檻 |
| W5 | 沒有開局霸主 | 最強國兵力 ÷ 主要國家兵力總和 `≤ HEGEMON_SHARE_MAX` |
| W6 | 世界有衝突 | 至少有一方敵對或列為世仇的「無序國家對」數量（A 仇 B 和 B 仇 A 只算一對） `≥ MIN_HOSTILE_PAIRS` |
| W7 | 世界不是火藥桶 | 每國 `Enemies` 數的平均 `≤ MAX_AVG_ENEMIES` |
| W8 | 有擴張者 | 有擴張野心的國家數在 `[EXPANSIONIST_MIN, EXPANSIONIST_MAX]` |
| W9 | 【v0.2-新】常數自洽 | `TIER_COUNT_RANGE` 各級下限總和 `≤ MAJOR_COUNT_MAX`，上限總和 `≥ MAJOR_COUNT_MIN`。這條在檢查器啟動時先驗證常數表本身；不成立就直接回報「常數表錯誤」，不跑任何世界 |

W6 和 W7 一起防兩種失敗：W6 防「世界跑死」（完全和平），W7 防「世界自我毀滅」（人人皆敵）。

---

## 6. 公開檔案的線索檢查

| 編號 | 檢查 | 通過條件 |
|---|---|---|
| V1 | 致命威脅要有線索 | 每項命中的 D1、D4、D6，公開檔案中都有對應的 `clueTag` |
| V2 | 公開檔案不說謊 | 公開檔案的每一項陳述在真相中都有「相同或更完整」的對應，不得有相反陳述 |
| V3 | 隱藏真相不外洩 | 畫面層取得的公開資料，序列化後不含任何真相欄位名稱，也不含真相專屬的值（例如隱藏野心等級） |

---

## 7. 常數表（初始值全部是猜測，待模擬調整）

```js
Game.Balance.DEFAULT_CONST = {
  // 時間（第二階段必須沿用）
  MONTHS_PER_YEAR: 12,            // 【v0.3-2】
  START_MONTH: 3,                 // 開局在春季三月
  HARVEST_MONTH: 9,               // 秋收九月
  WINTER_MONTHS: [11, 12, 1],

  // 行軍
  TERRAIN_COEF: { 平原: 1.0, 丘陵: 1.4, 山地: 2.0, 河川: 1.6, 關隘: 2.5 },
  SEASON_COEF:  { 春: 1.0, 夏: 1.2, 秋: 1.0, 冬: 1.8 },
  REF_SEASON: '春',
  FORD_PENALTY: 0.5,
  THREAT_REACH_MONTHS: 3,
  ALLY_REACH_MONTHS: 4,

  // 兵力
  MIN_COMMIT_RATE: 0.35,
  RESERVE_RATE: 0.30,
  ALLY_CONTRIB_RATE: 0.40,
  POTENTIAL_ALLY_RATE: 0.40,      // 【v0.2-1】
  TERRAIN_DEFENSE_BONUS: 0.6,
  COMBINED_DISCOUNT: 0.7,

  // 單國檢查
  THREAT_RATIO_MAX: 2.5,
  COMBINED_THREAT_MAX: 3.5,
  THREAT_WARN_RATIO: 1.2,
  FOOD_PER_CAPITA: 1,
  FOOD_BUFFER_MONTHS: 0.5,        // 【v0.2-3】最低存量至少半個月口糧
  ANNUAL_FOOD_MIN: 0.9,
  FOOD_SURPLUS_MIN: 1.25,
  FOOD_TIGHT_MAX: 1.0,
  MIN_PATHS: 1,
  MIN_PATHS_WEDGE: 2,
  MIN_INTERACTIONS: 2,
  MIN_DISADV_STRONG: 2,
  BALANCE_BAND_BY_TIER: {         // 【v0.2-5】[下限, 上限]
    1: [-2, 2], 2: [-2, 3], 3: [-3, 3], 4: [-4, 2], 5: [-5, 1]
  },
  BALANCE_BAND_WEDGE: [-6, 1],    // 夾縫小邦可以偏劣勢，但 C5 要 2 條活路

  // 級別界線【v0.3-2】（檢查器內不得寫 tier 數字）
  STRONG_TIER_MAX: 2,             // tier ≤ 2 視為強國
  WEAK_TIER_MIN: 4,               // tier ≥ 4 視為弱國（夾縫小邦候選）
  MINOR_TIER_MIN: 5,              // tier ≥ 5 視為可併吞的彈丸
  WEDGE_STRONG_NEIGHBORS_MIN: 2,

  // 活路
  MIN_RECRUITABLE: 1,
  ANNEX_RATIO: 2.0,
  FORTRESS_MIN: 0.5,
  FORTRESS_HOLD_RATIO: 0.6,
  MUTUAL_DETER_RATIO: 1.5,

  // 優劣勢
  POP_ADV_RATIO: 1.2,
  TROOP_ADV_RATIO: 1.2,
  RISK_SEVERE: 3,
  CROWDED_MIN: 5,
  W: { A1:1, A2:1, A3:2, A4:1, A5:1, A6:1, A7:2, D1:2, D2:1, D3:1, D4:2, D5:1, D6:2, D7:1 },

  // 世界層級
  MAJOR_COUNT_MIN: 15, MAJOR_COUNT_MAX: 25,   // 【v0.2-4】
  TIER_COUNT_RANGE: { 1:[1,2], 2:[3,5], 3:[4,8], 4:[3,6], 5:[2,4] },
  WEDGE_MIN: 3, WEDGE_MAX: 4,
  HEGEMON_SHARE_MAX: 0.20,
  MIN_HOSTILE_PAIRS: 6,
  MAX_AVG_ENEMIES: 2.5,
  EXPANSIONIST_MIN: 2, EXPANSIONIST_MAX: 5,

  // 重生【v0.2-7】
  MAX_REGEN_ATTEMPTS: 50,
  REGEN_AVG_WARN: 10
};
```

---

## 8. 檢查器規格【v0.2-8】

```js
Game.Balance.check(world, CONST) → {
  pass: false,
  constError: null,               // W9 不成立時為錯誤說明，其餘欄位為空
  world: [ { id:'W5', value:0.27, threshold:0.20, pass:false }, ... ],
  countries: {
    '<國家id>': {
      pass: true,
      wedge: false,
      checks: [ { id:'C1', value:1.8, threshold:2.5, pass:true }, ... ],
      paths: ['P1','P5'],
      advantages: ['A2','A3'], disadvantages: ['D1','D5'],
      score: 0
    }
  },
  failedIds: ['W5']               // 不重複、依編號排序
}
```
- **純函式**：不讀全域狀態、不用 `Math.random`、不讀時間、**不修改傳入的 world 與 CONST**。同一份輸入一定得到同一份輸出。
- `CONST` 一律由參數傳入；**不得**在檢查器內寫 `CONST = CONST || DEFAULT_CONST` 這種偷偷補預設值的寫法。預設值只能由呼叫端（世界生成器、測試頁）傳入 `DEFAULT_CONST`。
- 所有浮點比較都用常數表的門檻，不得在程式內另外寫容差數字。
- 【v0.3-2】**檢查器原始檔（balance 相關檔案）除了 `0`、`1`、`-1` 以外，不得出現任何數字字面值**（註解與字串除外）。月份數、級別界線、權重、門檻，全部來自 `CONST`。由 `tests/scan.sh` 檢查（見第 13 節）。

---

## 9. 重生規則【v0.2-7】

- 不合格就換整個種子重生；目前**不允許**局部重抽（第一階段測試報告出來後再議）。
- 種子推導必須是決定性的：`actualSeed = hashSeed(inputSeed + ':' + attempt)`，attempt 從 0 起算。
- 世界資料保存 `inputSeed`、`actualSeed`、`attempt` 三者；選國畫面顯示輸入種子，並註明「第幾次重生」。
- 超過 `MAX_REGEN_ATTEMPTS` 就回報錯誤，不可無限重試。
- 200 個種子的平均重生次數超過 `REGEN_AVG_WARN` 時，測試頁標紅並註明「生成器問題，應修生成邏輯，不得放寬檢查」。

---

## 10. 測試頁要求

**A. 200 個種子報告**：通過數、失敗數、平均與最大重生次數；國力級別分佈；各檢查編號的失敗次數排行（含重生過程中被淘汰的世界）；每條數值檢查的最小、中位數、最大值。

**B. 壞世界（手工固定資料，不經亂數）**【v0.2-6】
每筆壞世界附上 `expect: { mode: 'any' | 'all', ids: [...] }`：
- `any`：`failedIds` 至少包含 ids 其中一個。
- `all`：`failedIds` 必須包含 ids 全部。
- 判定失敗但原因不符合 expect，**一樣算測試失敗**。

| 壞世界 | 構造 | expect |
|---|---|---|
| B1 斷糧 | 某國 foodStock=0、foodYield 極低 | all: C3, C4 |
| B2 四面楚歌 | 小國被三個互不敵對的強國包圍，沒有盟友、天險或小邦 | all: C2, C5 |
| B3 單一巨獸 | 鄰國兵力是本國 10 倍，沒有牽制者 | all: C1 |
| B4 純好牌 | 大國糧多、險要、有盟友、無強敵、無內憂 | any: C7, C8 |
| B5 孤島 | 某國周圍無任何可觸及國家 | all: C9 |
| B6 假盟約 | 唯一的「盟友」在真相中名存實亡，其他條件不足 | all: C5 |
| B7 開局霸主 | 一國兵力佔主要國家 40% | all: W5 |
| B8 太平盛世 | 沒有任何敵對關係 | all: W6 |
| B9 隱形殺機 | 嚴重內憂在公開檔案中毫無線索 | all: V1 |
| B10 公開說謊 | 公開說有盟約，真相中完全沒有 | all: V2 |
| B11 國家太少 | 只有 10 個主要國家 | all: W0 |
| B12 真相外洩 | 公開資料夾帶真相欄位 | all: V3 |
| B13 自己算自己 | 見下方【v0.3-4】，邊界構造 | all: C1 |

**【v0.3-4】B13 的邊界構造（用預設常數）**
- 只有兩個主要國家互相觸及：強國 a 與小國 c。真相中 a 敵視 c，c 也敵視 a，所以 `Enemies(a) = {c}`，`Enemies(c) = {a}`。
- a：`troops = 10000`。
- c：`troops = 3800`，`capitalDefense = 1`，`Fort(c) = 0`（到國都全是平原），沒有任何盟友或可拉攏對象，所以 `D(c) = 3800`，`A(c) = 0`。
- **正確算法**：a 計算預留兵力時排除 c，預留為 0，`C(a|c) = max(3500, 10000) = 10000`，C1 = 10000 ÷ 3800 ≈ **2.632 > 2.5，失敗**。
- **錯誤算法**：誤把 c 算進預留，`C(a|c) = 10000 − 0.30 × 3800 = 8860`，C1 = 8860 ÷ 3800 ≈ **2.332 ≤ 2.5，通過**。
- 測試頁必須另外用錯誤算法再算一次，並**印出兩種算法的實際數值**，確認兩者分別落在門檻兩側。
- 如果之後調整了 `RESERVE_RATE` 或 `THREAT_RATIO_MAX` 等常數，B13 的兵力數字要依公式重新推導，讓它仍然卡在邊界上；測試頁要在兩個數值不再分居門檻兩側時直接報錯。

**C. 好世界對照組**：至少 3 個手工世界必須全部通過：一般中等國、靠 P5 存活的夾縫小邦、靠 P4 天險存活的小國。

**D. 常數敏感度**：見第 11 節第 2 點。

**E. 決定性**：見第 11 節第 3 點。

---

## 11. Antigravity 最容易做錯的三處，以及測試怎麼抓

### 1. 真相與公開共用同一個物件，或檢查器誤讀公開資料
**怎麼錯**：公開檔案直接引用真相裡的物件（例如 `public.relations = truth.relations`），或只複製一層。結果畫面層改到公開資料時，真相也跟著變；或者檢查器拿公開檔案來判定活路，讓假盟約被算成活路。
**怎麼抓**：
- B6、B10、B12 三個壞世界。
- **變更測試**：取得公開資料後故意改它，再比對真相的序列化結果，必須完全沒變。
- **掃描測試**：把公開資料 `JSON.stringify` 後，搜尋所有真相專屬欄位名稱，必須一個都找不到。

### 2. 常數沒有真的被讀取，或為了讓測試通過而放寬
**怎麼錯**：門檻寫死在程式裡、檢查器偷偷補預設值，或者壞世界失敗原因不對時，去改測試而不是改檢查器。
**怎麼抓**：
- **逐條敏感度測試（v0.4 修訂）**：對常數表中每一個常數各推兩次極端，兩端都必須成立：
  - 嚴格端：至少一個原本沒有該編號失敗的世界，`failedIds` 新增該常數對應的檢查編號。
  - 寬鬆端：至少一個原本在該編號失敗的世界，該編號從 `failedIds` 消失。整個世界是否改判通過不論，因為壞世界常同時有多條失敗。
  - 係數、權重類常數（例如 `TERRAIN_COEF`、`W`）沒有單一對應編號：兩端各使至少一個世界的任一檢查編號判定改變即可。
  - 現有世界池觸發不到時，必須新增「單因邊界世界」（只差這一個條件、剛好落在門檻附近，同 B13 做法），並印出推極端前後的數值；不得修改常數表，不得只做單邊。
  - `MAX_REGEN_ATTEMPTS`、`REGEN_AVG_WARN` 不是檢查器門檻，免測。
  - `REF_SEASON` 是「參考季節」選項，預設值已是 `SEASON_COEF` 的最小值，不存在更寬鬆的一端：只測嚴格端（推到係數最大的季節），寬鬆端免測。日後 `SEASON_COEF` 若改成預設值不是最小值，就恢復雙端測試。
- **字面數字掃描**：由 `tests/scan.sh` 掃描檢查器原始檔（見第 13 節）。
- 壞世界一律比對 `failedIds`，不只看 pass 或 fail。

### 3. 「同種子同世界」被看不見的不確定因素破壞
**怎麼錯**：在邏輯層用 `Math.random()` 或 `Date.now()`；共用一個全域亂數器，導致先生成種子 A 再生成 B，和先生成 B 再生成 A 的結果不同；排序時比較函式遇到同值沒有固定次序；用數字當物件鍵，造成迭代順序和預期不同；重生時用非決定性的方式產生下一個種子。
**怎麼抓**：
- 同一個種子連續生成 10 次，比對**標準化序列化**（物件鍵排序後再 `JSON.stringify`）的雜湊值，必須完全一致。
- **交錯測試**：依序生成種子 A、B、A，兩次 A 的結果必須一致；再依序生成 B、A，A 的結果也必須和前面一致。這能抓出全域亂數狀態外洩。
- 由 `tests/scan.sh` 掃描世界生成相關檔案，不得出現 `Math.random`、`Date.now`、`new Date`、`performance.now`（見第 13 節）。

---

## 12. 待模擬定案的數值
1. `RESERVE_RATE`、`MIN_COMMIT_RATE`：最敏感。太高，大國等於無害；太低，夾縫小邦過不了 C1。
2. `THREAT_RATIO_MAX`、`COMBINED_THREAT_MAX`：要等第四階段戰果公式出來後回頭校正。
3. `TERRAIN_COEF`、`SEASON_COEF`、`THREAT_REACH_MONTHS`：決定誰算鄰居，地圖密度一變就要整組重調。
4. `POTENTIAL_ALLY_RATE`：等第四階段的 AI 結盟行為出來後，用「可拉攏對象實際來援的比例」回頭校正。
5. `FOOD_BUFFER_MONTHS`、`START_MONTH`、`HARVEST_MONTH`：第二階段的收成與消耗規則定案後要再對齊。
6. `BALANCE_BAND` 與權重 `W`：要看實際生成的國家檔案，再由使用者判斷「這國感覺像不像好牌」來校正。
7. `TIER_COUNT_RANGE`：要跟主要國家總數一起調整。

---

## 13.【v0.3-3】程式碼掃描（tests/scan.sh）

瀏覽器的測試頁在 file:// 底下讀不到原始碼，所以原始碼層面的檢查改成終端機腳本。
- 腳本放在 `tests/scan.sh`，只用 bash 與 grep，不依賴 Node.js 或其他工具。
- **由 Antigravity 在終端機自己執行，並把完整輸出原樣貼進回報**，不得只寫「已通過」。
- 每一項列出「檢查名稱、命中檔案與行號、通過或失敗」，最後一行印出總結。

| 編號 | 掃描範圍 | 不得出現 |
|---|---|---|
| S1 | 整個專案 | 疑似 API 金鑰：`AIza` 開頭的長字串、`sk-` 開頭的長字串、40 字元以上連續英數字串（測試資料可列入白名單，白名單寫在腳本開頭並說明理由） |
| S2 | `/logic` 全部 | DOM 相關：`document`、`window.document`、`getElementById`、`querySelector`、`addEventListener`、`innerHTML`、`createElement`、`HTMLElement`、`alert(`、`console.log`（避免金鑰經主控台外洩） |
| S3 | 世界生成與檢查器相關檔案（rng、naming、worldgen、mapgen、stateprofile、balance） | 非決定性來源：`Math.random`、`Date.now`、`new Date`、`performance.now` |
| S4 | 檢查器原始檔 | 除 `0`、`1`、`-1` 以外的數字字面值（先去掉註解與字串） |
| S5 | `/logic` 全部 | `import `、`export `、`require(` |
| S6 | `/logic` 中 `localStorage` 的使用 | 只能出現在存檔層的 localStorage 實作檔，以及 `ai_client.js` 的金鑰與計數存取；其他檔案出現就失敗 |

`Date` 只允許出現在需要日期的檔案（每日請求計數、存檔時間戳記），這些檔案要列在腳本的白名單裡，而且不得被世界生成呼叫。

我（Grok）的掃描是第二道檢查，要等使用者用小檔案證明可行之後才採用。