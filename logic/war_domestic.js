/**
 * logic/war_domestic.js
 * 4A 內政命令：徵兵、遣散、徵稅、賑災、勸農、修築守備（玩家選單與 AI 方針共用同一套可行性與效果）。
 * evalDomestic 回傳可行性、代價、預估結果與 apply()；預覽時不呼叫 apply。
 * 另含內政月結算（府庫收支、士氣民心趨勢、築城完工、信用回復）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  var U = function () { return Game.War._util; };

  function no(code, message) { return { ok: false, code: code, message: message, cost: {}, preview: '' }; }

  function evalDomestic(world, state, cid, cmd, B, T, W) {
    var u = U();
    var cd = state.countries[cid];
    if (!cd || cd.eliminated) { return no('NO_COUNTRY', '該國已不存在。'); }
    var pop = cd.population;
    var flags = state.monthFlags;
    var c;

    if (cmd.type === 'CONSCRIPT') {
      var cap = Math.floor(pop * W.MAX_TROOPS_PER_POP) - cd.troops;
      var amount = Math.min(cmd.amount > 0 ? Math.round(cmd.amount) : Math.round(pop * W.CONSCRIPT_BATCH_RATIO * W.CONSCRIPT_TROOPS_PER_POP), cap);
      if (amount < 1) { return no('TROOPS_CAP', '兵力已達人口可承擔上限，無法再徵。'); }
      var cost = Math.ceil(amount / 1000 * W.CONSCRIPT_TREASURY_COST_PER_1K);
      if (cd.treasury < cost) { return no('NO_TREASURY', '府庫不足（需 ' + cost + '，現有 ' + cd.treasury + '）。'); }
      var busy = Boolean(flags && flags.isFarmBusy);
      var orderLoss = busy ? W.CONSCRIPT_BUSY_ORDER_LOSS : W.CONSCRIPT_ORDER_LOSS;
      var busyPlain = (busy && Game.ClarityText)
        ? Game.ClarityText.harvestPlain(state, cid, -W.CONSCRIPT_BUSY_HARVEST_PENALTY).text
        : ('當年秋收將打折 ' + Math.round(W.CONSCRIPT_BUSY_HARVEST_PENALTY * 100) + '%');
      c = {
        ok: true, code: 'OK', cost: { treasury: cost },
        preview: '徵兵約 ' + amount + ' 人，府庫 -' + cost + '，民心 -' + orderLoss +
          (busy ? ('；' + busyPlain) : ''),
        apply: function () {
          cd.troops += amount;
          cd.treasury -= cost;
          cd.publicOrder = Math.max(0, cd.publicOrder - orderLoss);
          if (busy) { cd.pendingHarvestPenalty = Math.min(1, cd.pendingHarvestPenalty + W.CONSCRIPT_BUSY_HARVEST_PENALTY); }
          return '已徵兵 ' + amount + ' 人。';
        }
      };
      c.message = c.preview;
      return c;
    }

    if (cmd.type === 'DISBAND') {
      var home = u.homeTroops(state, cid);
      var want = cmd.amount > 0 ? Math.round(cmd.amount) : Math.round(home * W.DISBAND_BATCH_RATIO);
      var maxOk = Math.min(home, cd.troops - W.DISBAND_MIN_TROOPS);
      var n = Math.min(want, maxOk);
      if (n < 1) { return no('DISBAND_MIN', '留守兵力不足以遣散（至少須保留 ' + W.DISBAND_MIN_TROOPS + ' 人，出征軍不可遣散）。'); }
      c = {
        ok: true, code: 'OK', cost: {},
        preview: '遣散 ' + n + ' 人，每月軍費減少約 ' + (n / 1000 * W.ARMY_UPKEEP_TREASURY_PER_1K).toFixed(1) + '，士氣 -' + W.DISBAND_MORALE_LOSS,
        apply: function () {
          cd.troops -= n;
          cd.morale = Math.max(0, cd.morale - W.DISBAND_MORALE_LOSS);
          return '已遣散 ' + n + ' 人。';
        }
      };
      c.message = c.preview;
      return c;
    }

    if (cmd.type === 'TAX') {
      if (cd.lastTaxAbs !== null && state.absMonth - cd.lastTaxAbs < W.TAX_COOLDOWN_MONTHS) {
        return no('TAX_COOLDOWN', '上次加徵未滿 ' + W.TAX_COOLDOWN_MONTHS + ' 個月。');
      }
      var gain = Math.round(pop * W.TAX_GAIN_PER_POP);
      c = {
        ok: true, code: 'OK', cost: {},
        preview: '加徵賦稅，府庫 +' + gain + '，民心 -' + W.TAX_ORDER_LOSS,
        apply: function () {
          cd.treasury += gain;
          cd.publicOrder = Math.max(0, cd.publicOrder - W.TAX_ORDER_LOSS);
          cd.lastTaxAbs = state.absMonth;
          return '已加徵賦稅，府庫 +' + gain + '。';
        }
      };
      c.message = c.preview;
      return c;
    }

    if (cmd.type === 'RELIEF') {
      var mode = cmd.mode === 'food' ? 'food' : 'treasury';
      if (mode === 'treasury') {
        var buy = Math.ceil(pop * W.RELIEF_BUY_COST_PER_POP);
        if (cd.treasury < buy) { return no('NO_TREASURY', '府庫不足（需 ' + buy + '，現有 ' + cd.treasury + '）。'); }
        var food = Math.round(pop * W.RELIEF_BUY_FOOD_MONTHS);
        c = {
          ok: true, code: 'OK', cost: { treasury: buy },
          preview: '花府庫 ' + buy + ' 購糧，糧倉 +' + food + '（約 ' + W.RELIEF_BUY_FOOD_MONTHS + ' 月口糧），民心 +' + W.RELIEF_ORDER_GAIN,
          apply: function () {
            cd.treasury -= buy;
            cd.foodStock += food;
            cd.publicOrder = Math.min(100, cd.publicOrder + W.RELIEF_ORDER_GAIN);
            return '已購糧賑災。';
          }
        };
      } else {
        var spend = Math.round(pop * W.RELIEF_GRANARY_FOOD_MONTHS);
        if (cd.foodStock < spend * 2) { return no('NO_FOOD', '存糧過薄，不宜開倉（需保留餘糧）。'); }
        c = {
          ok: true, code: 'OK', cost: { food: spend },
          preview: '開倉放糧 ' + spend + '，民心 +' + W.RELIEF_ORDER_GAIN + '（不增加糧倉）',
          apply: function () {
            cd.foodStock -= spend;
            cd.publicOrder = Math.min(100, cd.publicOrder + W.RELIEF_ORDER_GAIN);
            return '已開倉賑災。';
          }
        };
      }
      c.message = c.preview;
      return c;
    }

    if (cmd.type === 'ENCOURAGE_FARM') {
      var year = state.year;
      var used = cd.farmYear === year ? cd.farmCount : 0;
      if (used >= W.ENCOURAGE_FARM_MAX_PER_YEAR) { return no('FARM_LIMIT', '本年勸農已達 ' + W.ENCOURAGE_FARM_MAX_PER_YEAR + ' 次上限。'); }
      if (cd.pendingHarvestBonus >= W.ENCOURAGE_FARM_BONUS_CAP) { return no('FARM_CAP', '勸農加成已達上限。'); }
      if (cd.treasury < W.ENCOURAGE_FARM_COST) { return no('NO_TREASURY', '府庫不足（需 ' + W.ENCOURAGE_FARM_COST + '）。'); }
      c = {
        ok: true, code: 'OK', cost: { treasury: W.ENCOURAGE_FARM_COST },
        preview: '府庫 -' + W.ENCOURAGE_FARM_COST + '，' +
          (Game.ClarityText ? Game.ClarityText.harvestPlain(state, cid, W.ENCOURAGE_FARM_BONUS).text
            : ('下次收成 +' + Math.round(W.ENCOURAGE_FARM_BONUS * 100) + '%')),
        apply: function () {
          cd.treasury -= W.ENCOURAGE_FARM_COST;
          cd.pendingHarvestBonus = Math.min(W.ENCOURAGE_FARM_BONUS_CAP, u.r2(cd.pendingHarvestBonus + W.ENCOURAGE_FARM_BONUS));
          cd.farmCount = used + 1;
          cd.farmYear = year;
          return '已勸農。';
        }
      };
      c.message = c.preview;
      return c;
    }

    if (cmd.type === 'FORTIFY') {
      var nid = cmd.nodeId;
      if (!nid || state.nodeOwners[nid] !== cid) { return no('NOT_OWN_NODE', '只能修築本國節點。'); }
      var ongoing = state.war.fortify.filter(function (f) { return f.nodeId === nid; })[0];
      if (ongoing) { return no('FORTIFY_BUSY', '該節點已有工程進行中。'); }
      if (state.war.nodeDefenses[nid] >= W.NODE_DEFENSE_MAX) { return no('DEFENSE_MAX', '該節點守備已達上限。'); }
      if (cd.treasury < W.FORTIFY_COST) { return no('NO_TREASURY', '府庫不足（需 ' + W.FORTIFY_COST + '）。'); }
      c = {
        ok: true, code: 'OK', cost: { treasury: W.FORTIFY_COST },
        preview: '府庫 -' + W.FORTIFY_COST + '，工期 ' + W.FORTIFY_MONTHS + ' 個月，守備係數 +' + W.FORTIFY_DEFENSE_GAIN,
        apply: function () {
          cd.treasury -= W.FORTIFY_COST;
          state.war.fortify.push({
            id: 'FT_' + state.war.nextSeq.fort, countryId: cid, nodeId: nid,
            startAbsMonth: state.absMonth, completeAbsMonth: state.absMonth + W.FORTIFY_MONTHS, bonus: W.FORTIFY_DEFENSE_GAIN
          });
          state.war.nextSeq.fort += 1;
          return '已動工修築守備。';
        }
      };
      c.message = c.preview;
      return c;
    }
    return no('UNKNOWN_CMD', '不支援的內政命令。');
  }

  /** 內政月結算：各城月稅收支、士氣民心趨勢、築城完工（含 D-034 見效事件）、信用回復、兵力上限 */
  function stepDomesticMonth(world, state, W, B, T, playerCountryId, evCtx) {
    var u = U();
    var Ec = Game.War._economy;
    var ids = u.activeIds(world, state);
    var completedCmds = [];
    var i;
    for (i = 0; i < ids.length; i += 1) {
      var cid = ids[i];
      var cd = state.countries[cid];
      if (!cd || cd.eliminated) { continue; }
      var income = Ec ? Ec.countryMonthlyTax(state, cid, W) : Math.round(cd.population * W.MONTHLY_TAX_PER_POP * u.clamp(cd.publicOrder / W.INIT_PUBLIC_ORDER, 0.5, 1.2));
      var upkeep = Math.round(cd.troops / 1000 * W.ARMY_UPKEEP_TREASURY_PER_1K);
      if (income > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'treasury', income, '各城月稅總收入'); }
      var prevTre = cd.treasury;
      var newTre = prevTre + income - upkeep;
      if (newTre < 0) {
        if (upkeep > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'treasury', -(prevTre + income), '常備軍月費（府庫見底）'); }
        cd.treasury = 0;
        var mDrop = Math.min(cd.morale, 2);
        cd.morale -= mDrop;
        if (mDrop > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'morale', -mDrop, '府庫見底欠餉'); }
      } else {
        if (upkeep > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'treasury', -upkeep, '常備軍月費'); }
        cd.treasury = newTre;
      }

      if (cd.inFamine) {
        var oDrop = Math.min(cd.publicOrder, W.ORDER_FAMINE_DECAY);
        cd.publicOrder -= oDrop;
        if (oDrop > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'publicOrder', -oDrop, '境內糧荒民怨'); }
        var fmDrop = Math.min(cd.morale, 1);
        cd.morale -= fmDrop;
        if (fmDrop > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'morale', -fmDrop, '糧荒影響軍心'); }
      } else if (cd.publicOrder < W.ORDER_REST_TARGET) {
        var oUp = Math.min(W.ORDER_REST_TARGET - cd.publicOrder, W.ORDER_NATURAL_DRIFT);
        cd.publicOrder += oUp;
        if (oUp > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'publicOrder', oUp, '承平休養民心回穩'); }
      } else if (cd.publicOrder > W.ORDER_REST_TARGET) {
        var oDn = Math.min(cd.publicOrder - W.ORDER_REST_TARGET, W.ORDER_NATURAL_DRIFT);
        cd.publicOrder -= oDn;
        if (oDn > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'publicOrder', -oDn, '民心回歸常態'); }
      }

      if (cd.morale < W.MORALE_REST_TARGET) {
        var mUp = Math.min(W.MORALE_REST_TARGET - cd.morale, W.MORALE_PEACE_RECOVERY);
        cd.morale += mUp;
        if (mUp > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'morale', mUp, '休整回復士氣'); }
      } else if (cd.morale > W.MORALE_REST_TARGET) {
        var mDn = Math.min(cd.morale - W.MORALE_REST_TARGET, W.MORALE_PEACE_RECOVERY);
        cd.morale -= mDn;
        if (mDn > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'morale', -mDn, '士氣回歸常態'); }
      }

      if (cd.credit < W.CREDIT_REST_TARGET) {
        var cNext = Math.min(W.CREDIT_REST_TARGET, u.r2(cd.credit + W.CREDIT_RECOVER_PER_MONTH));
        var cGain = u.r2(cNext - cd.credit);
        cd.credit = cNext;
        if (cGain > 0 && Ec) { Ec.recordLedger(state, cid, playerCountryId, 'credit', cGain, '歲月推移信用漸復'); }
      }
      var capT = Math.floor(cd.population * W.MAX_TROOPS_PER_POP);
      if (cd.troops > capT) {
        var excess = Math.min(cd.troops - capT, Math.round(cd.troops * 0.02) + 1, u.homeTroops(state, cid));
        if (excess > 0) {
          cd.troops = Math.max(1, cd.troops - excess);
          if (Ec) { Ec.recordLedger(state, cid, playerCountryId, 'troops', -excess, '人口縮減常備軍自然減員'); }
        }
      }
    }
    var keep = [];
    for (i = 0; i < state.war.fortify.length; i += 1) {
      var f = state.war.fortify[i];
      if (state.nodeOwners[f.nodeId] !== f.countryId) {
        if (f.countryId === playerCountryId) {
          completedCmds.push({ kind: 'FORTIFY_CANCELLED', nodeId: f.nodeId, reason: '城邑已失守，修築守備工程中斷。' });
        }
        continue;
      }
      if (f.completeAbsMonth <= state.absMonth) {
        state.war.nodeDefenses[f.nodeId] = Math.min(W.NODE_DEFENSE_MAX, u.r2(state.war.nodeDefenses[f.nodeId] + f.bonus));
        if (f.countryId === playerCountryId) {
          completedCmds.push({ kind: 'FORTIFY_DONE', nodeId: f.nodeId, reason: '修築守備完工，城防更加堅固。' });
        }
      } else { keep.push(f); }
    }
    state.war.fortify = keep;
    return completedCmds;
  }

  Game.War._domestic = { evalDomestic: evalDomestic, stepDomesticMonth: stepDomesticMonth };
})(window.Game);
