/**
 * logic/summit_templates.js
 * 4B-5「諸侯會盟」春秋口吻台詞模板庫（純資料、深凍結）。
 * 嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    Object.keys(obj).forEach(function (k) { deepFreeze(obj[k]); });
    return Object.freeze(obj);
  }

  var DATA = {
    INVITE_BY_PERSONALITY: {
      雄猜好戰: [
        '天下久無盟主，寡人願於{place}築壇會盟，凡不至者，視同不臣！',
        '群雄並立而禮樂崩，今邀諸君會於{place}，共定尊卑。'
      ],
      老成持重: [
        '列邦多故，兵連禍結。謹訂於{place}會盟，願與諸君修好息兵。',
        '昔先王定盟以安諸侯，今請諸君赴{place}之會，共議安邦之道。'
      ],
      深沉多謀: [
        '時局將變，獨木難支。誠邀貴國使節赴{place}之會，自有大計相商。',
        '列國勝負未分，不如先定盟約於{place}，再圖後舉。'
      ],
      剛愎自用: [
        '寡人主持{place}之盟，諸侯宜依期赴會，毋負盟約之重！',
        '中原之主豈可久虛？{place}會盟在即，望貴國早決去從。'
      ],
      仁厚守禮: [
        '念及生民塗炭，謹邀列國諸君會於{place}，歃血息爭、共護社稷。',
        '以禮相會、以信相守，寡人敬邀貴國蒞臨{place}之盟。'
      ],
      陰鷙善斷: [
        '{place}盟會將啟，誰為盟主、誰為魚肉，屆時自見分曉。',
        '奉天子之名召會{place}，諸君若欲自保，切莫缺席。'
      ]
    },
    STAGE1_BY_AGENDA: {
      SEEK_HEGEMONY: [
        '{speaker}國君撫劍而言：「當今之世，非兵強馬壯不足以服眾！寡人願執牛耳，護衛列邦。」',
        '{speaker}使者環視四座：「論疆域、論兵威，唯我{speaker}國足為盟主！」'
      ],
      COVE_CITY: [
        '{speaker}國使微哂曰：「盟主須能裁斷疆界爭端，昔日邊城舊賬，亦當於盟上理清。」',
        '{speaker}君主頷首：「誰能主持公道、重劃封疆，我{speaker}國便推誰為盟主。」'
      ],
      AVENGE_FOE: [
        '{speaker}國君目露寒光：「宿怨未報，何以言和？推舉盟主，首重能助我討不義！」',
        '{speaker}使臣朗聲：「唯望新盟主不徇私情，敢向橫暴之邦問罪！」'
      ],
      SEEK_PROTECTION: [
        '{speaker}國使謙恭拱手：「敝邑力微，唯願依附德高望重之大國，以求保境安民。」',
        '{speaker}使者附議：「但得強邦為盟主、垂顧小邦，我{speaker}國必唯命是從。」'
      ],
      WEAKEN_PLAYER: [
        '{speaker}使者冷言：「近年{target}國勢漸盛，諸侯不可不防，盟主當以制衡為先！」',
        '{speaker}國君側目而言：「若任{target}國坐大，恐非諸侯之福，宜推能遏之者執牛耳。」'
      ]
    },
    STAGE2_BY_CLAUSE: {
      NON_AGGRESSION: [
        '{speaker}使者進言：「兵革連年，民力已竭，宜立『互不侵犯之盟』，彼此休養三年！」',
        '{speaker}國君舉爵：「願以載書為憑，同盟之國互不加兵，違者共棄之！」'
      ],
      TRIBUTE_TO_HEGEMON: [
        '{speaker}使臣高聲：「盟主總攝會盟、勞苦功高，諸侯自當歲貢財糧以奉霸府。」',
        '{speaker}國使曰：「既尊盟主，豈可空言？當定歲貢之禮，以彰尊卑！」'
      ],
      JOINT_WAR: [
        '{speaker}國君拍案：「{target}國驕橫不法，若不合諸侯之兵共伐之，將無寧日！」',
        '{speaker}使者切齒：「請盟主發兵符，合眾國之師問罪{target}國！」'
      ]
    },
    STAGE3_SIGN_OR_WALK: {
      SIGN_SUPPORT: [
        '{speaker}使臣執牛耳歃血：「今日之盟，天地共鑒；若有背違，神明殛之！」',
        '{speaker}國君點首落印：「既定載書，當守盟信，不敢先背！」'
      ],
      SIGN_RELUCTANT: [
        '{speaker}使者眉頭微蹙，終究押印：「大勢所趨，姑且從議，但望盟主公允行事。」',
        '{speaker}國使緩緩落墨：「條款雖重，念在同盟大義，暫且簽署。」'
      ],
      REFUSE_SIGN: [
        '{speaker}使者拂袖而起：「此約偏私太甚，敝國斷難從命，告辭！」',
        '{speaker}國君冷笑：「欲以此紙束縛寡人？恕不奉陪！」'
      ]
    },
    DARK_DEAL_LINES: {
      LOBBY_OK: ['{target}國使臣沉吟良久，終點首應允：「貴使言之有理，屆時我邦必投贊成一票。」'],
      LOBBY_FAIL: ['{target}國使者婉拒：「茲事體大，寡君另有計較，恕難從命。」'],
      BRIBE_OK: ['{target}使者袖手收下禮單，低聲道：「盛意難卻，壇上自當全力相助。」'],
      BRIBE_EXPOSED: ['「好大膽！竟敢私行賄賂以亂盟規！」{target}使臣當眾揭發，四座譁然！'],
      BRIBE_FAIL: ['{target}使臣將禮單退回：「區區薄禮，豈能買我社稷大計？」'],
      DISCORD_OK: ['流言既散，{target}國使節果對他邦生疑，會前氣氛頓時緊繃。'],
      DISCORD_FAIL: ['{target}使者冷笑：「此等離間之計，豈能瞞過老夫耳目？」'],
      PROBE_OK: ['密探回報：席間酒酣耳熱之際，已探得{target}國真實意圖乃「{agenda}」。'],
      PROBE_FAIL: ['{target}使館防範甚嚴，探子無功而返，仍難窺其底牌。']
    },
    SUMMIT_PLACES: ['葵丘', '踐土', '召陵', '首止', '柯邑', '黃池', '弭兵壇', '鄹邑']
  };

  function fillVars(tpl, vars) {
    var out = String(tpl || '');
    if (!vars) { return out; }
    Object.keys(vars).forEach(function (k) {
      out = out.split('{' + k + '}').join(String(vars[k] !== undefined && vars[k] !== null ? vars[k] : ''));
    });
    return out;
  }

  function pickLine(group, key, vars, rng) {
    var box = DATA[group];
    var list = (box && Array.isArray(box[key])) ? box[key] : null;
    if (!list || !list.length) {
      if (box && typeof box === 'object') {
        var ks = Object.keys(box);
        if (ks.length && Array.isArray(box[ks[0]])) { list = box[ks[0]]; }
      }
    }
    if (!list || !list.length) { return '諸侯各抒己見，壇上議聲不絕。'; }
    var idx = rng ? rng.int(0, list.length - 1) : 0;
    return fillVars(list[idx], vars);
  }

  function pickPlace(rng) {
    var list = DATA.SUMMIT_PLACES;
    var idx = rng ? rng.int(0, list.length - 1) : 0;
    return list[idx];
  }

  Game.Summit._templates = {
    DATA: deepFreeze(DATA),
    pickLine: pickLine,
    pickPlace: pickPlace
  };
})(window.Game);
