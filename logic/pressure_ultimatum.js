/**
 * logic/pressure_ultimatum.js
 * 4B-4 勒索使者（從 pressure_engine.js 拆出以保單檔 ≤ 340 行）：
 * - 生成勒索條件（割城／納貢／質子／稱臣）與春秋開場詞
 * - 執行條款、開戰派兵、撤兵清除預警與玩家直接回應
 * 嚴禁接觸 DOM 或使用非決定性來源。
 */
(function (Game) {
  'use strict';

  function U() { return Game.War._util; }
  function PC() { return Game.Pressure.DEFAULT_CONST; }

  function nodeNameOf(world, nid) {
    var nodes = (world && world.map && world.map.nodes) ? world.map.nodes : [];
    var i;
    for (i = 0; i < nodes.length; i += 1) { if (nodes[i].id === nid) { return nodes[i].name; } }
    return nid || '';
  }

  function clearMassingAndAlert(state, massingId, nextStatus) {
    var pr = state.war && state.war.pressure ? state.war.pressure : null;
    if (pr) {
      pr.massings.forEach(function (m) { if (m.id === massingId) { m.status = nextStatus; } });
    }
    if (state.perception && Array.isArray(state.perception.massingWarnings)) {
      state.perception.massingWarnings = state.perception.massingWarnings.filter(function (w) {
        return w.massingId !== massingId;
      });
    }
  }

  function syncPerceivedUltimatums(state) {
    var pr = state.war && state.war.pressure ? state.war.pressure : null;
    if (!pr || !state.perception) { return; }
    state.perception.ultimatums = (pr.ultimatums || []).filter(function (ul) {
      return ul.status === 'pending' || ul.status === 'negotiating';
    }).slice(-PC().MAX_PERCEIVED_ULTIMATUMS).map(function (ul) {
      return {
        id: ul.id, massingId: ul.massingId, fromCountryId: ul.fromCountryId, fromName: ul.fromName,
        color: ul.color, toCountryId: ul.toCountryId, targetNodeId: ul.targetNodeId, targetNodeName: ul.targetNodeName,
        terms: Game.Serialize.deepClone(ul.terms), termSummary: ul.termSummary, openingQuote: ul.openingQuote,
        createdAbsMonth: ul.createdAbsMonth, expireAbsMonth: ul.expireAbsMonth,
        remainingMonths: Math.max(1, ul.expireAbsMonth - (state.absMonth || 1)),
        status: ul.status
      };
    });
  }

  function buildUltimatumDemand(world, state, aiCid, playerCid, massing, rng, W, pcOpt) {
    var pc = pcOpt || PC();
    var u = U();
    var aiCd = state.countries[aiCid];
    var pCd = state.countries[playerCid];
    var ratio = (aiCd.troops || 1) / Math.max(1, pCd.troops || 1);
    var pNodes = u.ownedNodes(state, playerCid);
    var cedeList = Game.Exp4b15c && Game.Exp4b15c._peace
      ? Game.Exp4b15c._peace.listCedeableNodes(world, state, playerCid, aiCid) : [];
    var terms = [];

    var roll = rng.int(1, 100);
    if (ratio >= pc.ULTIMATUM_VASSAL_MIN_RATIO && roll <= 28) {
      terms.push({ kind: 'VASSAL', label: '稱臣納貢（' + pc.ULTIMATUM_VASSAL_MONTHS + '月）', months: pc.ULTIMATUM_VASSAL_MONTHS });
    } else if (ratio >= pc.ULTIMATUM_CEDE_MIN_RATIO && pNodes.length >= 2 && cedeList.length > 0 && roll <= 62) {
      var nid = cedeList.indexOf(massing.targetNodeId) !== -1 ? massing.targetNodeId : cedeList[0];
      terms.push({ kind: 'CEDE_CITY', label: '割讓「' + nodeNameOf(world, nid) + '」', nodeId: nid, nodeName: nodeNameOf(world, nid) });
    } else if (roll <= 80) {
      var gold = u.clamp(Math.round((pCd.treasury || 0) * pc.ULTIMATUM_TRIBUTE_GOLD_RATIO), pc.ULTIMATUM_TRIBUTE_GOLD_MIN, pc.ULTIMATUM_TRIBUTE_GOLD_MAX);
      var food = u.clamp(Math.round((pCd.foodStock || 0) * pc.ULTIMATUM_TRIBUTE_FOOD_RATIO), pc.ULTIMATUM_TRIBUTE_FOOD_MIN, pc.ULTIMATUM_TRIBUTE_FOOD_MAX);
      gold = Math.min(Math.max(0, Math.round(pCd.treasury || 0)), gold);
      food = Math.min(Math.max(0, Math.round(pCd.foodStock || 0)), food);
      terms.push({ kind: 'TRIBUTE', label: '納貢 ' + gold + ' 金、' + food + ' 石糧', gold: gold, food: food });
    } else {
      terms.push({ kind: 'HOSTAGE', label: '送質子入質（' + pc.ULTIMATUM_HOSTAGE_MONTHS + '月）', months: pc.ULTIMATUM_HOSTAGE_MONTHS });
    }

    var summary = terms.map(function (t) { return t.label; }).join('＋');
    var pers = u.personalityOf(world, state, aiCid);
    var quote = (Game.Negotiation && Game.Negotiation._templates)
      ? Game.Negotiation._templates.pickLine(pers, 'ULTIMATUM', 'opening', {
          borderCity: nodeNameOf(world, massing.aiBorderNodeId),
          targetCity: nodeNameOf(world, massing.targetNodeId)
        }, rng)
      : '寡君之意已決，貴國若執意不從，願會獵於郊。';
    return { terms: terms, summary: summary, quote: quote };
  }

  function applyUltimatumTerms(ctx, ult, scaleFactor, B, T, W) {
    var state = ctx.state;
    var world = ctx.world;
    var u = U();
    var ec = Game.War._economy;
    var pr = state.war.pressure;
    var factor = typeof scaleFactor === 'number' ? scaleFactor : 1.0;
    var payer = ult.toCountryId;
    var recv = ult.fromCountryId;
    var pCd = state.countries[payer];
    var rCd = state.countries[recv];
    var applied = [];

    (ult.terms || []).forEach(function (t) {
      if (t.kind === 'TRIBUTE' && pCd && rCd) {
        var g = Math.min(Math.max(0, Math.round(pCd.treasury || 0)), Math.round((t.gold || 0) * factor));
        var f = Math.min(Math.max(0, Math.round(pCd.foodStock || 0)), Math.round((t.food || 0) * factor));
        pCd.treasury -= g; rCd.treasury += g;
        pCd.foodStock -= f; rCd.foodStock += f;
        ec.recordLedger(state, payer, ctx.playerCountryId, 'treasury', -g, '對外納貢');
        ec.recordLedger(state, payer, ctx.playerCountryId, 'foodStock', -f, '對外納糧');
        applied.push('納貢 ' + g + ' 金 ' + f + ' 石糧');
      } else if (t.kind === 'CEDE_CITY' && t.nodeId && state.nodeOwners[t.nodeId] === payer &&
          state.nodeTypes[t.nodeId] !== '都' && u.ownedNodes(state, payer).length >= 2) {
        state.nodeOwners[t.nodeId] = recv;
        var prevP = pCd ? pCd.population : 0;
        ec.recomputeCountryFromNodes(state, payer, T);
        ec.recomputeCountryFromNodes(state, recv, T);
        if (pCd) { ec.recordLedger(state, payer, ctx.playerCountryId, 'population', pCd.population - prevP, '割城屈從勒索'); }
        if (state.perception && state.perception.perceivedNodeOwners) { state.perception.perceivedNodeOwners[t.nodeId] = recv; }
        applied.push('割讓「' + nodeNameOf(world, t.nodeId) + '」');
      } else if (t.kind === 'HOSTAGE') {
        var hId = 'HS_' + pr.nextSeq.hostage;
        pr.nextSeq.hostage += 1;
        pr.hostages.push({
          id: hId, fromCountryId: payer, toCountryId: recv,
          startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + (t.months || 24), active: true
        });
        applied.push('送質子');
      } else if (t.kind === 'VASSAL') {
        var vId = 'VS_' + pr.nextSeq.vassal;
        pr.nextSeq.vassal += 1;
        pr.vassals.push({
          id: vId, vassalCid: payer, suzerainCid: recv, startAbsMonth: ctx.settledAbsMonth,
          expireAbsMonth: ctx.settledAbsMonth + (t.months || 36), monthlyGoldRatio: PC().ULTIMATUM_VASSAL_MONTHLY_GOLD_RATIO, active: true
        });
        applied.push('稱臣納貢');
      }
    });

    ult.status = 'accepted';
    clearMassingAndAlert(state, ult.massingId, 'settled');
    state.war.truces.push({
      id: 'TR_' + state.war.nextSeq.prop, countryA: recv, countryB: payer,
      startAbsMonth: ctx.settledAbsMonth, expireAbsMonth: ctx.settledAbsMonth + PC().ULTIMATUM_TRUCE_MONTHS, active: true
    });
    state.war.nextSeq.prop += 1;
    syncPerceivedUltimatums(state);
    return applied.length ? applied.join('、') : '依約屈從';
  }

  function launchWarFromMassing(ctx, aiCid, targetCid, targetNodeId, massingId, reason, W) {
    var state = ctx.state;
    var world = ctx.world;
    var u = U();
    clearMassingAndAlert(state, massingId, 'launched');
    if (!state.countries[aiCid] || state.countries[aiCid].eliminated || !state.countries[targetCid] || state.countries[targetCid].eliminated) {
      return;
    }
    if (!u.activeWar(state, aiCid, targetCid) && !u.activeTruce(state, aiCid, targetCid)) {
      Game.Diplomacy.createWarRecord(ctx, aiCid, targetCid, reason || '屯兵壓境開戰', Boolean(u.allianceBetween(state, aiCid, targetCid)), W);
    }
    if (u.activeWar(state, aiCid, targetCid) && u.armiesOf(state, aiCid).length === 0) {
      var cc = state.court && state.court.countries ? state.court.countries[aiCid] : null;
      var cands = cc ? cc.ministers.filter(function (m) { return m.status === 'active' && !m.commandingArmyId; }) : [];
      cands.sort(function (a, b) { return b.ability !== a.ability ? (b.ability - a.ability) : u.compareIds(a.id, b.id); });
      var gen = cands[0] || null;
      var profU = (Game.Pressure && Game.Pressure._covet) ? Game.Pressure._covet.getProfile(state) : null;
      var sendRatio = (profU && typeof profU.ultimatumWarSendRatio === 'number') ? profU.ultimatumWarSendRatio : PC().ULTIMATUM_WAR_SEND_RATIO;
      if (profU && profU.earlyCapUntilAbsMonth > 0 && ctx.settledAbsMonth < profU.earlyCapUntilAbsMonth && typeof profU.earlyWarSendRatio === 'number') {
        sendRatio = profU.earlyWarSendRatio;
      }
      var sendT = Math.round(u.homeTroops(state, aiCid) * sendRatio);
      var tNode = (targetNodeId && state.nodeOwners[targetNodeId] === targetCid) ? targetNodeId : u.capitalOf(state, targetCid);
      if (gen && tNode && sendT >= W.MIN_DISPATCH_TROOPS) {
        var evM = Game.War._armies.evalMilitary(world, state, aiCid, {
          type: 'DISPATCH_ARMY', generalMinisterId: gen.id, targetNodeId: tNode, troops: sendT
        }, ctx.B, ctx.T, W);
        if (evM.ok) { evM.apply(); }
      }
    }
  }

  function evalRespondUltimatum(world, state, cid, cmd, B, T, W) {
    Game.Pressure._engine.ensurePressureState(state);
    var ul = state.war.pressure.ultimatums.filter(function (x) {
      return x.id === cmd.ultimatumId && x.toCountryId === cid && x.status === 'pending';
    })[0];
    if (!ul) { return { ok: false, code: 'NO_ULTIMATUM', message: '找不到待決之勒索文書。' }; }
    var accept = Boolean(cmd.accept);
    return {
      ok: true, code: 'OK',
      preview: (accept ? '屈從接受' : '斷然拒絕') + ul.fromName + '國勒索【' + ul.termSummary + '】' + (accept ? '（對方撤兵並停戰）' : '（對方立即開戰進兵）'),
      apply: function (ctx) {
        if (accept) {
          var resTxt = applyUltimatumTerms(ctx, ul, 1.0, B, T, W);
          return '已接受' + ul.fromName + '國條件（' + resTxt + '），邊境大軍撤還。';
        }
        ul.status = 'rejected';
        launchWarFromMassing(ctx, ul.fromCountryId, cid, ul.targetNodeId, ul.massingId, '拒受勒索開戰', W);
        syncPerceivedUltimatums(ctx.state);
        return '已斷然拒絕' + ul.fromName + '國勒索，兩國正式開戰！';
      }
    };
  }

  /** 4B-6（D-079）：對玩家開戰後之續派偏師與久戰僵持自然休兵，解開多年假戰鎖死威脅上限 */
  function stepPlayerWarFollowupAndStale(ctx, W) {
    var state = ctx.state;
    var world = ctx.world;
    var u = U();
    var pCid = ctx.playerCountryId;
    var pCd = state.countries[pCid];
    if (!pCd || pCd.eliminated || !state.war || !Game.Pressure || !Game.Pressure._covet) { return; }
    var prof = Game.Pressure._covet.getProfile(state);
    var pWars = u.warsOf(state, pCid);
    var absM = ctx.settledAbsMonth;
    var i;
    for (i = 0; i < pWars.length; i += 1) {
      var w = pWars[i];
      var foe = w.sideA === pCid ? w.sideB : w.sideA;
      var fCd = state.countries[foe];
      if (!fCd || fCd.eliminated) { continue; }
      var foeArmies = u.armiesOf(state, foe);
      var dur = absM - (w.startAbsMonth || absM);
      // 1. 強敵於戰時定期續派第二波攻勢（防一次擊退後多年靜坐）
      if (prof.followupWaveIntervalMonths > 0 && dur > 0 && dur % prof.followupWaveIntervalMonths === 0 &&
          foeArmies.length === 0 && !fCd.inFamine) {
        var homeT = u.homeTroops(state, foe);
        if (homeT >= Math.max(W.MIN_DISPATCH_TROOPS, (pCd.troops || 1) * (prof.followupWaveTroopRatio || 1.1))) {
          var bp = Game.Pressure._covet.findBorderPair(world, state, foe, pCid, ctx.B);
          var tNode = (bp && bp.targetBorderNodeId && state.nodeOwners[bp.targetBorderNodeId] === pCid)
            ? bp.targetBorderNodeId : u.capitalOf(state, pCid);
          var cc = state.court && state.court.countries ? state.court.countries[foe] : null;
          var cands = cc ? cc.ministers.filter(function (m) { return m.status === 'active' && !m.commandingArmyId; }) : [];
          cands.sort(function (a, b) { return b.ability !== a.ability ? (b.ability - a.ability) : u.compareIds(a.id, b.id); });
          var sendRatio = typeof prof.ultimatumWarSendRatio === 'number' ? prof.ultimatumWarSendRatio : PC().ULTIMATUM_WAR_SEND_RATIO;
          var sendT = Math.round(homeT * sendRatio);
          if (cands[0] && tNode && sendT >= W.MIN_DISPATCH_TROOPS) {
            var evM = Game.War._armies.evalMilitary(world, state, foe, {
              type: 'DISPATCH_ARMY', generalMinisterId: cands[0].id, targetNodeId: tNode, troops: sendT
            }, ctx.B, ctx.T, W);
            if (evM.ok) { evM.apply(); continue; }
          }
        }
      }
      // 2. 久戰僵持自然休兵（對齊偶數月以合併停下）：無雙方行軍且歷時達門檻即短暫休兵，釋放威脅名額
      if (prof.staleWarCloseMonths > 0 && absM % 2 === 0 && dur >= prof.staleWarCloseMonths && foeArmies.length === 0) {
        var playerAgainstFoe = u.armiesOf(state, pCid).some(function (a) {
          return state.nodeOwners[a.nodeId] === foe || state.nodeOwners[a.destinationNodeId] === foe;
        });
        if (!playerAgainstFoe) {
          w.active = false;
          w.endAbsMonth = absM;
          var trDur = prof.staleWarTruceMonths || 6;
          state.war.truces.push({
            id: 'TR_' + state.war.nextSeq.prop, countryA: foe, countryB: pCid,
            startAbsMonth: absM, expireAbsMonth: absM + trDur, active: true
          });
          state.war.nextSeq.prop += 1;
        }
      }
    }
  }

  Game.Pressure._ultimatum = {
    nodeNameOf: nodeNameOf,
    clearMassingAndAlert: clearMassingAndAlert,
    syncPerceivedUltimatums: syncPerceivedUltimatums,
    buildUltimatumDemand: buildUltimatumDemand,
    applyUltimatumTerms: applyUltimatumTerms,
    launchWarFromMassing: launchWarFromMassing,
    stepPlayerWarFollowupAndStale: stepPlayerWarFollowupAndStale,
    evalRespondUltimatum: evalRespondUltimatum
  };
})(window.Game);
