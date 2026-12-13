/**
 * logic/court_debate_templates.js
 * 4B-5「廷議」春秋口吻對話模板庫（忠臣直言、佞臣迎合、能臣、庸臣、派系互駁、事後回顧）。
 * 純資料、深凍結；嚴禁使用非決定性來源或接觸 DOM。
 */
(function (Game) {
  'use strict';

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') { return obj; }
    Object.keys(obj).forEach(function (k) { deepFreeze(obj[k]); });
    return Object.freeze(obj);
  }

  var DATA = {
    SPEECH_BY_ROLE_STANCE: {
      loyal_blunt: {
        HAWK: [
          '臣敢犯顏直諫：{target}國欺凌日甚，若再示弱退讓，社稷必危，唯有備戰決斷！',
          '君上勿聽苟安之言！今雖有險阻，然退一步即失寸土，臣請「{optLabel}」！'
        ],
        DOVE: [
          '臣雖愚直，不得不言：連年兵革、倉廩未實，此時實不宜輕啟邊釁，當「{optLabel}」。',
          '忠言逆耳，今我軍力糧儲皆非萬全，硬撐恐招大禍，伏望君上「{optLabel}」以保根本。'
        ],
        NEUTRAL: [
          '國事非一時意氣可決！臣請君上先審虛實、穩住大局，擇「{optLabel}」乃萬全策。',
          '臣直言無隱：偏執一端必致敗亡，此時正宜「{optLabel}」以待天時。'
        ]
      },
      flatterer: {
        HAWK: [
          '君上神武蓋世，列國莫敢正視！臣深體聖心，正當「{optLabel}」以揚我國威！',
          '微臣觀君上素有霸王之志，區區宵小何足掛齒？請即「{optLabel}」，臣願效犬馬！'
        ],
        DOVE: [
          '君上愛民如子、仁聞天下，此等紛爭自宜以和為貴，臣請「{optLabel}」順應聖意。',
          '臣體察君上欲息兵安民之苦心，今舉「{optLabel}」最合上意，百官當無異詞。'
        ],
        NEUTRAL: [
          '君上聖明洞燭機先，進退皆有法度！臣附議「{optLabel}」，靜候君上裁奪。',
          '凡君上所慮，臣無不深以為然；今行「{optLabel}」，正彰我君調停大度。'
        ]
      },
      capable: {
        HAWK: [
          '臣細考敵我兵糧與地形消長，彼雖張聲勢而實乏後勁，若採「{optLabel}」，反可奪其氣焰。',
          '依軍報糧冊推算，敵鋒雖銳而守備空虛，今「{optLabel}」正中其要害，利多於弊。'
        ],
        DOVE: [
          '臣察府庫戶口與鄰境態勢，此時消耗過劇恐生內變，當先「{optLabel}」爭取休養之期。',
          '綜觀全局，我方此際利在蓄銳而非硬碰；「{optLabel}」雖似退讓，實乃避實擊虛之策。'
        ],
        NEUTRAL: [
          '臣衡酌兩端利弊：急戰則糧絀，遽降則損威，唯「{optLabel}」可保留迴旋餘地，進退自如。',
          '據近月各方情報互證，局勢未明之際宜取「{optLabel}」，一面籌措、一面觀變。'
        ]
      },
      mediocre: {
        HAWK: [
          '夫兵者國之大事，先發者制人，後發者制於人！依古兵法所載，臣斷言必當「{optLabel}」，萬無一失！',
          '昔先王一怒而安天下！今眾口紛紜實屬多慮，只要「{optLabel}」，諸侯自當望風披靡！'
        ],
        DOVE: [
          '古語云「和氣致祥」，凡事讓三分則天下歸心！依臣之見，「{optLabel}」實乃千古不易之至理，無須多疑。',
          '兵凶戰危，聖人戒之！臣遍覽典籍，皆以寬容為本，行「{optLabel}」必能化干戈為玉帛！'
        ],
        NEUTRAL: [
          '凡事過猶不及，執中乃治國之本也。臣熟讀經傳，深覺「{optLabel}」四平八穩，絕無後患！',
          '天地之道在於調和陰陽，政事亦然。故臣力薦「{optLabel}」，此策看似尋常，實則妙用無窮！'
        ]
      }
    },

    REBUTTALS: {
      HAWK_VS_DOVE: [
        '{speaker}厲聲駁斥{target}：「{target}所言皆偷安之論！養癰遺患，他日城破宗廟墟時，誰負其責？」',
        '{speaker}冷笑駁{target}：「一味退讓只會長敵志氣，{target}豈不知割肉飼虎、肉盡虎猶噬人乎！」'
      ],
      DOVE_VS_HAWK: [
        '{speaker}搖首嘆駁{target}：「{target}徒知言戰之快，卻不顧倉廩與民力幾何！兵敗則國危矣。」',
        '{speaker}正色反駁{target}：「{target}逞一時之勇易，善後之難百倍！豈可拿社稷作孤注一擲？」'
      ],
      NEUTRAL_VS_OTHER: [
        '{speaker}起身折衝：「{target}所見雖各有據，然皆執於一偏；若不審時度勢，俱非久安之道。」',
        '{speaker}拱手向{target}：「{target}此論太急，國政牽一髮動全身，還請君上三思！」'
      ]
    },

    RETRO_LINES: {
      RIGHT: '{minister}於「{topic}」力主「{optLabel}」，事後局勢演變果如其料（所謀甚中）。',
      WRONG: '{minister}當日於「{topic}」力勸「{optLabel}」，事後驗證顯與時局不合（判斷失準）。'
    },

    REWARD_PUNISH_REACTIONS: {
      reward_loyal: [
        '微臣蒙君上厚賜，唯有竭盡忠誠、死而後已，不敢稍懈社稷之託！',
        '君上隆恩如此，臣感激涕零，必當益加清慎，以報公室知遇之恩。'
      ],
      reward_flatterer: [
        '君上恩澤如海、聖明過於先王！微臣沐此殊榮，願永效犬馬之勞！',
        '臣何德何能受此厚賞！全賴君上英明照臨，臣必唯君命是從！'
      ],
      reward_disgruntled: [
        '既蒙君上賞賜，臣謹謝領便是……朝中尚有庶務，臣且告退。',
        '君上此賜，臣收下了。只是朝局紛繁，非區區恩賞所能盡解。'
      ],
      reward_neutral: [
        '君上厚賞，臣謹拜受，自當益加勤勉以副所託。',
        '多謝君上恩典，臣敢不盡心料理國政。'
      ],
      punish_fearful: [
        '臣罪該萬死，誠惶誠恐！唯求君上寬宥，臣必痛改前非、兢兢業業！',
        '臣辦事不力致觸君怒，實屬惶愧萬分，甘領責罰以儆效尤！'
      ],
      punish_resentful: [
        '君上既執意降罪，臣無話可說……只是公道自在人心，望君上日後莫悔！',
        '臣為社稷奔走半生，今卻遭此嚴譴！罷了，既降君命，臣領罪便是！'
      ]
    }
  };

  function fillVars(tpl, vars) {
    var out = String(tpl || '');
    if (!vars) { return out; }
    Object.keys(vars).forEach(function (k) {
      out = out.split('{' + k + '}').join(String(vars[k] !== undefined && vars[k] !== null ? vars[k] : ''));
    });
    return out;
  }

  function pickSpeech(roleTruth, stance, vars, rng) {
    var byRole = DATA.SPEECH_BY_ROLE_STANCE[roleTruth] || DATA.SPEECH_BY_ROLE_STANCE.capable;
    var list = byRole[stance] || byRole.NEUTRAL;
    var idx = rng ? rng.int(0, list.length - 1) : 0;
    return fillVars(list[idx], vars);
  }

  function pickRebuttal(speakerStance, targetStance, vars, rng) {
    var key = 'NEUTRAL_VS_OTHER';
    if (speakerStance === 'HAWK' && targetStance === 'DOVE') { key = 'HAWK_VS_DOVE'; }
    else if (speakerStance === 'DOVE' && targetStance === 'HAWK') { key = 'DOVE_VS_HAWK'; }
    var list = DATA.REBUTTALS[key];
    var idx = rng ? rng.int(0, list.length - 1) : 0;
    return fillVars(list[idx], vars);
  }

  function formatRetro(isRight, vars) {
    return fillVars(DATA.RETRO_LINES[isRight ? 'RIGHT' : 'WRONG'], vars);
  }

  function pickRewardPunishReaction(category, vars, rng) {
    var list = DATA.REWARD_PUNISH_REACTIONS[category] || DATA.REWARD_PUNISH_REACTIONS.reward_neutral;
    var idx = rng ? rng.int(0, list.length - 1) : 0;
    return fillVars(list[idx], vars);
  }

  Game.CourtDebate._templates = {
    DATA: deepFreeze(DATA),
    pickSpeech: pickSpeech,
    pickRebuttal: pickRebuttal,
    formatRetro: formatRetro,
    pickRewardPunishReaction: pickRewardPunishReaction
  };
})(window.Game);
