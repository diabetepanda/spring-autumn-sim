/**
 * logic/command_preview.js
 * D-034 下令前預覽與下令後回執（純邏輯、零 DOM、零真相鍵外洩）：
 * - 支援第三階段 7 類朝廷命令與 4A 全部內政／軍事／外交命令。
 * - 風險提示僅依公開帳面規則推導，絕不洩漏隱藏忠誠／野心／間諜身分。
 * - 大臣反應語句僅依公開形象（publicImage）生成。
 */
(function (Game) {
  'use strict';

  var QUOTES_BY_IMAGE = {
    忠直之臣: { pos: '臣敢不竭忠盡力，以報君恩。', neg: '臣雖受責，亦不敢忘公室大義。', mil: '臣當整飭三軍，誓不辱命。' },
    圓滑老臣: { pos: '君侯聖明，臣自當妥為料理。', neg: '臣年邁多疏，願遵君命省察。', mil: '臣必審時度勢，穩慎行師。' },
    權重名臣: { pos: '既蒙委重，臣必不負朝野所望。', neg: '君侯既有此意，臣姑且奉命。', mil: '大軍交予臣手，必為公室拓土。' },
    公室宗親: { pos: '同氣連枝，臣自當為宗廟效力。', neg: '宗室之議，望君侯日後三思。', mil: '臣領宗室子弟，願為前驅。' },
    深謀之士: { pos: '此策合乎時局，臣即刻籌畫。', neg: '得失自在天時，臣謹受教。', mil: '兵者詭道，臣當詳察地利而行。' },
    幹練近臣: { pos: '君侯明察秋毫，臣這便去辦！', neg: '臣誠惶誠恐，必速加改過。', mil: '軍務繁重，臣定全力督辦。' },
    驍勇武將: { pos: '得令！末將這便披甲點兵！', neg: '末將粗人，既降君命自當領罰。', mil: '末將願提三尺劍，為君侯破陣！' }
  };

  function pickQuote(minister, tone) {
    if (!minister) { return { ministerName: '內史', quote: '君命已頒，有司即刻奉行。' }; }
    var pool = QUOTES_BY_IMAGE[minister.publicImage] || QUOTES_BY_IMAGE['忠直之臣'];
    return { ministerName: minister.title + ' ' + minister.name, quote: pool[tone] || pool.pos };
  }

  function findMin(state, cid, mid) {
    var cc = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!cc || !mid) { return null; }
    var i;
    for (i = 0; i < cc.ministers.length; i += 1) { if (cc.ministers[i].id === mid) { return cc.ministers[i]; } }
    return null;
  }

  function sumActiveShares(courtC) {
    var s = 0;
    courtC.ministers.forEach(function (m) { if (m.status === 'active') { s += m.troopShare; } });
    return s;
  }

  function previewCourtCommand(world, state, cid, cmd, CT) {
    if (!cmd || !cmd.type) { return { ok: false, code: 'INVALID_CMD', message: '未指定命令。', changes: [], risks: [], effectMonths: 0 }; }
    var courtC = state.court && state.court.countries ? state.court.countries[cid] : null;
    if (!courtC) { return { ok: false, code: 'NO_COURT', message: '找不到朝廷資料。', changes: [], risks: [], effectMonths: 0 }; }
    var m = findMin(state, cid, cmd.ministerId);
    var changes = [];
    var risks = [];

    if (cmd.type === 'SET_TROOPS') {
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。', changes: [], risks: [], effectMonths: 0 }; }
      var d = Math.max(-CT.CMD_TROOPS_STEP_MAX, Math.min(CT.CMD_TROOPS_STEP_MAX, Math.round(Number(cmd.deltaShare || 0))));
      if (d === 0) { return { ok: false, code: 'INVALID_ARG', message: '兵權調整量不得為零。', changes: [], risks: [], effectMonths: 0 }; }
      if (d < 0 && m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，短期內無法削減其兵權。', changes: [], risks: [], effectMonths: 0 };
      }
      var curSum = sumActiveShares(courtC);
      var after = Math.max(0, Math.min(100, m.troopShare + d));
      if (after - m.troopShare + curSum > 100) { after = m.troopShare + Math.max(0, 100 - curSum); }
      changes.push({ label: m.name + '帳面兵權', before: m.troopShare + '%', after: after + '%', direction: after > m.troopShare ? 'up' : (after < m.troopShare ? 'down' : 'flat') });
      if (after >= CT.SIGN_TROOPS_MIN) { risks.push('兵權過重可能催生「麾下兵馬日增」異動徵兆。'); }
      if (after < m.troopShare) { risks.push('收減兵權可能引起該臣不滿。'); }
      return { ok: true, code: 'OK', message: m.name + '帳面兵權 ' + m.troopShare + '% → ' + after + '%', changes: changes, risks: risks, effectMonths: 0 };
    }

    if (cmd.type === 'REWARD') {
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。', changes: [], risks: [], effectMonths: 0 }; }
      var rpR = (Game.Exp4b15c && Game.Exp4b15c._rebelEst)
        ? Game.Exp4b15c._rebelEst.previewRebelAndLoyaltyChange(world, state, cid, m, cmd, CT)
        : null;
      if (cmd.mode === 'fief') {
        changes.push({ label: m.name + '封地數', before: String(m.fiefNodeIds.length), after: String(m.fiefNodeIds.length + 1), direction: 'up' });
        risks.push('加封城邑將擴大其封地規模，可能引發「封邑漸廣」徵兆。');
      } else {
        changes.push({ label: m.name + '恩賞安撫', before: '常態', after: '獲賜安撫', direction: 'up' });
        risks.push('頻繁厚賞可能助長臣下氣勢。');
      }
      if (rpR) {
        changes.push({ label: m.name + '忠誠變化', before: '現行', after: rpR.loyaltyChangeText, direction: 'up' });
        if (rpR.grievanceChangeText) {
          changes.push({ label: m.name + '怨氣變化', before: '現行', after: rpR.grievanceChangeText, direction: 'up' });
        }
        changes.push({ label: m.name + '叛心估計', before: rpR.rebelBefore.text, after: rpR.rebelAfterText + '（' + rpR.rebelTrendLabel + '）', direction: rpR.rebelDirection });
      }
      return { ok: true, code: 'OK', message: '預計賞賜' + m.name + (rpR ? ('（叛心估計 ' + rpR.rebelBefore.text + ' → ' + rpR.rebelAfterText + '）') : ''), changes: changes, risks: risks, effectMonths: 0, rebelPreview: rpR };
    }

    if (cmd.type === 'STRIP_POWER') {
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。', changes: [], risks: [], effectMonths: 0 }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法削權。', changes: [], risks: [], effectMonths: 0 };
      }
      var sAfter = Math.max(0, m.troopShare + CT.CMD_STRIP_TROOPS_DELTA);
      var rpS = (Game.Exp4b15c && Game.Exp4b15c._rebelEst)
        ? Game.Exp4b15c._rebelEst.previewRebelAndLoyaltyChange(world, state, cid, m, cmd, CT)
        : null;
      changes.push({ label: m.name + '帳面兵權', before: m.troopShare + '%', after: sAfter + '%', direction: sAfter < m.troopShare ? 'down' : 'flat' });
      if (rpS) {
        changes.push({ label: m.name + '忠誠變化', before: '現行', after: rpS.loyaltyChangeText, direction: 'down' });
        changes.push({ label: m.name + '叛心估計', before: rpS.rebelBefore.text, after: rpS.rebelAfterText + '（' + rpS.rebelTrendLabel + '）', direction: rpS.rebelDirection });
      }
      risks.push('削權將明顯增加該臣怨望，須留意朝堂異動。');
      return { ok: true, code: 'OK', message: '削減' + m.name + '兵權 ' + m.troopShare + '% → ' + sAfter + '%', changes: changes, risks: risks, effectMonths: 0, rebelPreview: rpS };
    }

    if (cmd.type === 'PUNISH') {
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。', changes: [], risks: [], effectMonths: 0 }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法處罰。', changes: [], risks: [], effectMonths: 0 };
      }
      var rpP = (Game.Exp4b15c && Game.Exp4b15c._rebelEst)
        ? Game.Exp4b15c._rebelEst.previewRebelAndLoyaltyChange(world, state, cid, m, cmd, CT)
        : null;
      changes.push({ label: m.name + '處分', before: '在職', after: cmd.includeClan ? '受罰並波及宗族' : '受罰貶斥', direction: 'down' });
      if (rpP) {
        changes.push({ label: m.name + '忠誠變化', before: '現行', after: rpP.loyaltyChangeText, direction: 'down' });
        if (rpP.grievanceChangeText) {
          changes.push({ label: m.name + '怨氣變化', before: '現行', after: rpP.grievanceChangeText, direction: 'down' });
        }
        changes.push({ label: m.name + '叛心估計', before: rpP.rebelBefore.text, after: rpP.rebelAfterText + '（' + rpP.rebelTrendLabel + '）', direction: rpP.rebelDirection });
      }
      risks.push('處罰大臣將引發強烈怨望；若波及宗族，同氏諸臣皆可能生怨。');
      return { ok: true, code: 'OK', message: '處罰' + m.name + (rpP ? ('（叛心估計 ' + rpP.rebelBefore.text + ' → ' + rpP.rebelAfterText + '）') : ''), changes: changes, risks: risks, effectMonths: 0, rebelPreview: rpP };
    }

    if (cmd.type === 'DISMISS') {
      if (!m || m.status !== 'active') { return { ok: false, code: 'INVALID_TARGET', message: '指定大臣不在職。', changes: [], risks: [], effectMonths: 0 }; }
      if (m.coupLockUntilAbsMonth !== null && state.absMonth < m.coupLockUntilAbsMonth) {
        return { ok: false, code: 'COUP_LOCKED', message: m.name + '方才逼宮專權，數月內無法罷免。', changes: [], risks: [], effectMonths: 0 };
      }
      changes.push({ label: m.name + '官職', before: '在職（兵權 ' + m.troopShare + '%）', after: '罷免離朝（兵權 0%）', direction: 'down' });
      risks.push('罷免將收回其全部兵權與封地，但同宗族諸臣將心生怨懟。');
      return { ok: true, code: 'OK', message: '罷免' + m.name, changes: changes, risks: risks, effectMonths: 0 };
    }

    if (cmd.type === 'DECIDE_CANDIDATE') {
      var cand = state.court.candidates.filter(function (c) { return c.candidateId === cmd.candidateId && c.countryId === cid && c.status === 'pending'; })[0];
      if (!cand) { return { ok: false, code: 'INVALID_CANDIDATE', message: '找不到待審候選人。', changes: [], risks: [], effectMonths: 0 }; }
      changes.push({ label: '在職大臣數', before: String(courtC.ministers.filter(function (x) { return x.status === 'active'; }).length), after: String(courtC.ministers.filter(function (x) { return x.status === 'active'; }).length + (cmd.accept ? 1 : 0)), direction: cmd.accept ? 'up' : 'flat' });
      if (cmd.accept) { risks.push('新進客卿虛實未明，宜觀察其後續奏報戰績或派員暗訪。'); }
      return { ok: true, code: 'OK', message: (cmd.accept ? '錄用' : '婉拒') + cand.name, changes: changes, risks: risks, effectMonths: 0 };
    }

    if (cmd.type === 'INVESTIGATE') {
      var tm = findMin(state, cid, cmd.targetMinisterId);
      var im = findMin(state, cid, cmd.investigatorMinisterId);
      if (!tm || !im || tm.status !== 'active' || im.status !== 'active' || tm.id === im.id) {
        return { ok: false, code: 'INVALID_TARGET', message: '請選擇兩位不同的在職大臣。', changes: [], risks: [], effectMonths: 0 };
      }
      changes.push({ label: '進行中調查', before: '啟動暗訪', after: '由' + im.name + '查核' + tm.name, direction: 'up' });
      risks.push('調查結論仰賴調查官誠信，事後不會自動驗證。');
      return { ok: true, code: 'OK', message: '暗訪' + tm.name + '（需 ' + CT.INVESTIGATE_MONTHS + ' 月）', changes: changes, risks: risks, effectMonths: CT.INVESTIGATE_MONTHS };
    }
    return { ok: false, code: 'UNKNOWN_CMD', message: '不支援的朝廷命令。', changes: [], risks: [], effectMonths: 0 };
  }

  function previewStateCommand(world, state, cid, cmd, B, T, W) {
    if (!cmd || !cmd.type) { return { ok: false, code: 'INVALID_CMD', message: '未指定命令。', changes: [], risks: [], effectMonths: 0 }; }
    var cd = state.countries[cid];
    if (!cd || cd.eliminated) { return { ok: false, code: 'NO_COUNTRY', message: '本國已無法下令。', changes: [], risks: [], effectMonths: 0 }; }
    var ev;
    var changes = [];
    var risks = [];
    var effM = 0;

    if (['CONSCRIPT', 'DISBAND', 'TAX', 'RELIEF', 'ENCOURAGE_FARM', 'FORTIFY'].indexOf(cmd.type) !== -1) {
      ev = Game.War._domestic.evalDomestic(world, state, cid, cmd, B, T, W);
      if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, changes: [], risks: [], effectMonths: 0 }; }
      if (ev.cost && ev.cost.treasury) {
        changes.push({ label: '府庫', before: String(cd.treasury), after: String(cd.treasury - ev.cost.treasury), direction: 'down' });
      }
      if (cmd.type === 'CONSCRIPT') {
        changes.push({ label: '常備兵冊', before: String(cd.troops), after: '增加', direction: 'up' });
        if (state.monthFlags && state.monthFlags.isFarmBusy) { risks.push('正值農忙月，徵兵將使當年秋收打折並加重民怨。'); }
        else { risks.push('徵兵會略降民心並提高每月常備軍費。'); }
      } else if (cmd.type === 'DISBAND') {
        changes.push({ label: '常備兵冊', before: String(cd.troops), after: '減少', direction: 'down' });
        risks.push('裁兵可省軍費，但會微降士氣。');
      } else if (cmd.type === 'TAX') {
        changes.push({ label: '府庫', before: String(cd.treasury), after: String(cd.treasury + Math.round(cd.population * W.TAX_GAIN_PER_POP)), direction: 'up' });
        risks.push('加徵賦稅會降低民心，且 ' + W.TAX_COOLDOWN_MONTHS + ' 個月內不可再徵。');
      } else if (cmd.type === 'RELIEF') {
        changes.push({ label: '民生賑濟', before: '待賑', after: '民心回升', direction: 'up' });
      } else if (cmd.type === 'ENCOURAGE_FARM') {
        var farmPlain = Game.ClarityText ? Game.ClarityText.harvestPlain(state, cid, W.ENCOURAGE_FARM_BONUS) : null;
        changes.push({
          label: '下次秋收', before: '基準',
          after: farmPlain ? farmPlain.text : ('提升 +' + Math.round(W.ENCOURAGE_FARM_BONUS * 100) + '%'),
          effectAmount: farmPlain ? farmPlain.amount : null, effectKind: 'harvestBonus', direction: 'up'
        });
        effM = Math.max(1, ((B.HARVEST_MONTH - state.month + B.MONTHS_PER_YEAR) % B.MONTHS_PER_YEAR) || B.MONTHS_PER_YEAR);
      } else if (cmd.type === 'FORTIFY') {
        var fortPlain = Game.ClarityText ? Game.ClarityText.fortifyPlain(state, cmd.nodeId, W.FORTIFY_DEFENSE_GAIN) : null;
        if (fortPlain) {
          changes.push({ label: '守備係數', before: fortPlain.before.toFixed(2), after: fortPlain.text, effectAmount: fortPlain.amount, effectKind: 'fortify', direction: 'up' });
        }
        changes.push({ label: '城防工程', before: '未動工', after: '築城中（' + W.FORTIFY_MONTHS + ' 月完工）', direction: 'up' });
        effM = W.FORTIFY_MONTHS;
      }
      return { ok: true, code: 'OK', message: ev.preview, changes: changes, risks: risks, effectMonths: effM };
    }

    if (['DISPATCH_ARMY', 'RECALL_ARMY', 'FORCE_RETURN_ARMY', 'GARRISON_ARMY'].indexOf(cmd.type) !== -1) {
      ev = Game.War._armies.evalMilitary(world, state, cid, cmd, B, T, W);
      if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, changes: [], risks: [], effectMonths: 0 }; }
      if (cmd.type === 'DISPATCH_ARMY') {
        var gm = findMin(state, cid, cmd.generalMinisterId);
        changes.push({ label: '留守兵力', before: String(Game.War._util.homeTroops(state, cid)), after: String(Game.War._util.homeTroops(state, cid) - Math.round(cmd.troops || 0)), direction: 'down' });
        if (gm) {
          changes.push({ label: gm.name + '帳面兵權', before: gm.troopShare + '%', after: Math.min(100, gm.troopShare + (ev.shareGain || 0)) + '%', direction: 'up' });
        }
        risks.push('出征在外每月消耗額外糧草，超出補給線 ' + W.SUPPLY_RANGE_MONTHS + ' 月將斷糧減員；領兵將領兵權上升。');
        effM = Math.max(1, Math.round(ev.estimatedMonths || 1));
      } else if (cmd.type === 'RECALL_ARMY') {
        changes.push({ label: '軍隊動向', before: '在外作戰', after: ev.estimatedMonths === 0 ? '就地歸建' : '奉命回師', direction: 'down' });
        effM = typeof ev.estimatedMonths === 'number' ? ev.estimatedMonths : 1;
      } else if (cmd.type === 'FORCE_RETURN_ARMY') {
        changes.push({ label: '軍隊動向', before: '歸途受阻', after: '突圍歸國併入守軍', direction: 'down' });
        risks.push('強行突圍將折損約 ' + Math.round(W.FALLBACK_RETURN_LOSS_RATE * 100) + '% 兵力，殘部立即歸入本土守軍。');
        effM = 0;
      } else {
        changes.push({ label: '軍隊狀態', before: '行軍／待機', after: '就地駐守', direction: 'flat' });
      }
      return { ok: true, code: 'OK', message: ev.preview, changes: changes, risks: risks, effectMonths: effM, routes: ev.routes || null };
    }

    if (cmd.type === 'RESOLVE_BATTLE_LOOT' && Game.Exp4b15c && Game.Exp4b15c._warLoot) {
      ev = Game.Exp4b15c._warLoot.evalResolveBattleLoot(world, state, cid, cmd, T, W);
      if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, changes: [], risks: [], effectMonths: 0 }; }
      changes.push({ label: '戰後處置', before: '待決', after: ev.preview, direction: cmd.mode === 'plunder' ? 'down' : 'up' });
      if (cmd.mode === 'plunder') { risks.push('劫掠所得較豐，但會使民心與新佔城池治安／戶口明顯下降。'); }
      return { ok: true, code: 'OK', message: ev.preview, changes: changes, risks: risks, effectMonths: 0 };
    }

    ev = Game.Diplomacy.evalDiplomacy(world, state, cid, cmd, B, T, W);
    if (!ev.ok) { return { ok: false, code: ev.code, message: ev.message, changes: [], risks: [], effectMonths: 0 }; }
    changes.push({ label: '外交局勢', before: '現行', after: ev.preview, direction: cmd.type === 'DECLARE_WAR' ? 'down' : 'up' });
    if (ev.wasBetrayal) { risks.push('背盟宣戰將重創外交信用（-' + W.CREDIT_BETRAY_PENALTY + '），日後難以與諸侯結盟。'); }
    return { ok: true, code: 'OK', message: ev.preview, changes: changes, risks: risks, effectMonths: 0 };
  }

  /** 建構下令後回執（比對執行前後帳面差值＋大臣公開形象語錄／賞罰即時感知回饋） */
  function buildReceipt(beforeState, afterState, cid, cmd, resultMessage, world) {
    var bCd = beforeState.countries[cid];
    var aCd = afterState.countries[cid];
    var changes = [];
    var costPaid = [];
    if (bCd && aCd) {
      if (aCd.treasury !== bCd.treasury) {
        changes.push({ label: '府庫', before: String(bCd.treasury), after: String(aCd.treasury), delta: aCd.treasury - bCd.treasury });
        if (aCd.treasury < bCd.treasury) { costPaid.push('府庫 -' + (bCd.treasury - aCd.treasury)); }
      }
      if (aCd.foodStock !== bCd.foodStock) {
        changes.push({ label: '存糧', before: String(bCd.foodStock), after: String(aCd.foodStock), delta: aCd.foodStock - bCd.foodStock });
        if (aCd.foodStock < bCd.foodStock) { costPaid.push('糧食 -' + (bCd.foodStock - aCd.foodStock)); }
      }
      if (aCd.troops !== bCd.troops) {
        changes.push({ label: '常備兵冊', before: String(bCd.troops), after: String(aCd.troops), delta: aCd.troops - bCd.troops });
      }
      var bHome = Game.War._util.homeTroops(beforeState, cid);
      var aHome = Game.War._util.homeTroops(afterState, cid);
      if (aHome !== bHome && aCd.troops === bCd.troops) {
        changes.push({ label: '留守兵力', before: String(bHome), after: String(aHome), delta: aHome - bHome });
      }
    }
    var targetMinId = cmd.ministerId || cmd.generalMinisterId || cmd.investigatorMinisterId || null;
    var bMin = findMin(beforeState, cid, targetMinId);
    var aMin = findMin(afterState, cid, targetMinId);
    var perceivedFeedback = null;
    if (bMin && aMin) {
      if (aMin.troopShare !== bMin.troopShare) {
        changes.push({ label: aMin.name + '帳面兵權', before: bMin.troopShare + '%', after: aMin.troopShare + '%', delta: aMin.troopShare - bMin.troopShare });
      }
      if (aMin.fiefNodeIds.length !== bMin.fiefNodeIds.length) {
        changes.push({ label: aMin.name + '封地數', before: String(bMin.fiefNodeIds.length), after: String(aMin.fiefNodeIds.length), delta: aMin.fiefNodeIds.length - bMin.fiefNodeIds.length });
      }
      if (aMin.status !== bMin.status) {
        changes.push({ label: aMin.name + '狀態', before: bMin.status, after: aMin.status, delta: 0 });
      }
      if (cmd && (cmd.type === 'REWARD' || cmd.type === 'PUNISH') && Game.Exp4b15c && Game.Exp4b15c._rebelEst && Game.Exp4b15c._rebelEst.buildRewardPunishFeedback) {
        perceivedFeedback = Game.Exp4b15c._rebelEst.buildRewardPunishFeedback(world, beforeState, afterState, cid, cmd, bMin, aMin);
        changes.push({ label: aMin.name + '忠誠動向', before: '原有態度', after: perceivedFeedback.loyaltyChangeText });
        changes.push({ label: aMin.name + '怨氣動向', before: '原有心境', after: perceivedFeedback.grievanceChangeText });
        if (perceivedFeedback.rebelBeforeText && perceivedFeedback.rebelAfterText) {
          changes.push({ label: aMin.name + '叛心估計', before: perceivedFeedback.rebelBeforeText, after: perceivedFeedback.rebelAfterText });
        }
      }
    }
    var speaker = aMin || bMin || (afterState.court && afterState.court.countries[cid] && afterState.court.countries[cid].ministers.filter(function (x) { return x.status === 'active'; })[0]) || null;
    var tone = (cmd.type === 'PUNISH' || cmd.type === 'STRIP_POWER' || cmd.type === 'DISMISS') ? 'neg'
      : (cmd.type === 'DISPATCH_ARMY' || cmd.type === 'DECLARE_WAR' ? 'mil' : 'pos');
    var reaction = pickQuote(speaker, tone);
    if (perceivedFeedback && perceivedFeedback.reactionQuote && speaker) {
      reaction = { ministerName: speaker.title + ' ' + speaker.name, quote: perceivedFeedback.reactionQuote };
    }
    return {
      ok: true,
      summary: resultMessage,
      costPaid: costPaid.length ? costPaid.join('、') : '無直接財糧支出',
      changes: changes,
      perceivedFeedback: perceivedFeedback,
      reaction: reaction,
      highlightTargetId: targetMinId
    };
  }

  Game.War._preview = {
    previewCourtCommand: previewCourtCommand,
    previewStateCommand: previewStateCommand,
    buildReceipt: buildReceipt
  };
})(window.Game);
