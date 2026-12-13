#!/bin/bash
# tests/scan.sh
# 依 PLAYABILITY_CHECK.md 第 13 節實作原始碼靜態掃描（S1~S6）。
# 限制：僅使用 macOS / POSIX 相容之 bash 與 grep（無 Node.js 或外部工具）。
#
# === 白名單說明 ===
# 1. S1 API 金鑰掃描：
#    - 排除 .git/ 目錄與非文字檔。本專案無測試金鑰豁免字串，若有長識別碼字串亦須 <= 39 字元。
# 2. Date 允許出現白名單（需日期功能且絕不被世界生成呼叫）：
#    - logic/storage_interface.js（存檔時間戳記 savedAt）
#    - logic/ai_client.js（每日請求本機計數歸零日期）
# 3. localStorage 允許出現白名單（S6）：
#    - logic/storage_local.js（存檔層 localStorage 驅動實作）
#    - logic/ai_client.js（API 金鑰、模型設定與本機每日計數）

set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
LOGIC_DIR="$ROOT_DIR/logic"

TOTAL_FAIL=0

print_section_result() {
  local id="$1"
  local name="$2"
  local hits="$3"
  if [ -z "$hits" ]; then
    echo "[$id] $name -> 通過（無命中）"
  else
    echo "[$id] $name -> 失敗！命中清單："
    echo "$hits"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
  fi
}

# 以純 bash 狀態機去除 JS 單行註解、多行註解與單雙引號字串，保留行號，供 S4 使用
strip_js_comments_and_strings() {
  local file="$1"
  local line_no=0
  local in_block_comment=0
  local line=""
  local len=0
  local i=0
  local ch=""
  local next=""
  local out=""
  local in_sq=0
  local in_dq=0
  local escaped=0

  while IFS= read -r line || [ -n "$line" ]; do
    line_no=$((line_no + 1))
    out=""
    in_sq=0
    in_dq=0
    escaped=0
    len=${#line}
    i=0

    while [ $i -lt $len ]; do
      ch="${line:$i:1}"
      if [ $((i + 1)) -lt $len ]; then
        next="${line:$((i + 1)):1}"
      else
        next=""
      fi

      if [ $in_block_comment -eq 1 ]; then
        if [ "$ch" = "*" ] && [ "$next" = "/" ]; then
          in_block_comment=0
          i=$((i + 2))
          continue
        fi
        i=$((i + 1))
        continue
      fi

      if [ $in_sq -eq 1 ]; then
        if [ $escaped -eq 1 ]; then
          escaped=0
        elif [ "$ch" = "\\" ]; then
          escaped=1
        elif [ "$ch" = "'" ]; then
          in_sq=0
        fi
        i=$((i + 1))
        continue
      fi

      if [ $in_dq -eq 1 ]; then
        if [ $escaped -eq 1 ]; then
          escaped=0
        elif [ "$ch" = "\\" ]; then
          escaped=1
        elif [ "$ch" = '"' ]; then
          in_dq=0
        fi
        i=$((i + 1))
        continue
      fi

      if [ "$ch" = "/" ] && [ "$next" = "/" ]; then
        break
      fi

      if [ "$ch" = "/" ] && [ "$next" = "*" ]; then
        in_block_comment=1
        i=$((i + 2))
        continue
      fi

      if [ "$ch" = "'" ]; then
        in_sq=1
        out="${out} "
        i=$((i + 1))
        continue
      fi

      if [ "$ch" = '"' ]; then
        in_dq=1
        out="${out} "
        i=$((i + 1))
        continue
      fi

      out="${out}${ch}"
      i=$((i + 1))
    done

    printf "%d:%s\n" "$line_no" "$out"
  done < "$file"
}

echo "=== 春秋權謀模擬 原始碼靜態掃描（tests/scan.sh）==="

# S1：整個專案不可出現疑似 API 金鑰（AIza...、sk-...、sk-or-...、gsk_...、40字元以上連續英數字串）
S1_HITS=""
while IFS= read -r f; do
  # 排除 scan.sh 本身說明註解與文件裡的長說明無關字串
  case "$f" in
    "$ROOT_DIR/tests/scan.sh") continue ;;
  esac
  H="$(grep -nE 'AIza[0-9A-Za-z_-]{16,}|sk-or-[0-9A-Za-z_-]{16,}|sk-[0-9A-Za-z_-]{16,}|gsk_[0-9A-Za-z_-]{16,}|[A-Za-z0-9]{40,}' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S1_HITS="${S1_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done < <(find "$ROOT_DIR" -type f \( -name "*.js" -o -name "*.html" -o -name "*.css" -o -name "*.md" -o -name "*.sh" \))
print_section_result "S1" "全專案疑似 API 金鑰掃描" "$S1_HITS"

# S2：/logic 全部不可接觸 DOM 與 console.log / alert(
S2_HITS=""
for f in "$LOGIC_DIR"/*.js; do
  H="$(grep -nE '\b(document|getElementById|querySelector|addEventListener|innerHTML|createElement|HTMLElement)\b|window\.document|alert\(|console\.log' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S2_HITS="${S2_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S2" "/logic DOM 存取與 console.log / alert 掃描" "$S2_HITS"

# S3：世界生成與檢查器相關檔案不可使用非決定性來源
S3_HITS=""
S3_TARGETS=(
  "$LOGIC_DIR/rng.js"
  "$LOGIC_DIR/naming.js"
  "$LOGIC_DIR/mapgen_layout.js"
  "$LOGIC_DIR/mapgen.js"
  "$LOGIC_DIR/worldgen_internal.js"
  "$LOGIC_DIR/worldgen_diplomacy.js"
  "$LOGIC_DIR/worldgen.js"
  "$LOGIC_DIR/stateprofile.js"
  "$LOGIC_DIR/balance_const.js"
  "$LOGIC_DIR/balance_travel.js"
  "$LOGIC_DIR/balance_metrics.js"
  "$LOGIC_DIR/balance_public.js"
  "$LOGIC_DIR/balance_paths.js"
  "$LOGIC_DIR/balance_country.js"
  "$LOGIC_DIR/balance_check.js"
  "$LOGIC_DIR/turn_const.js"
  "$LOGIC_DIR/turn_calendar.js"
  "$LOGIC_DIR/turn_events_helpers.js"
  "$LOGIC_DIR/turn_events.js"
  "$LOGIC_DIR/turn_food_pop.js"
  "$LOGIC_DIR/court_const.js"
  "$LOGIC_DIR/court_init_helpers.js"
  "$LOGIC_DIR/court_init.js"
  "$LOGIC_DIR/court_reports.js"
  "$LOGIC_DIR/court_succession.js"
  "$LOGIC_DIR/court_rebel_split.js"
  "$LOGIC_DIR/court_rebel.js"
  "$LOGIC_DIR/court_recruit.js"
  "$LOGIC_DIR/court_commands.js"
  "$LOGIC_DIR/court_ai.js"
  "$LOGIC_DIR/court_view.js"
  "$LOGIC_DIR/turn_intel_text.js"
  "$LOGIC_DIR/turn_intel.js"
  "$LOGIC_DIR/turn_stops.js"
  "$LOGIC_DIR/turn_triggers.js"
  "$LOGIC_DIR/turn_validate_4a.js"
  "$LOGIC_DIR/turn_validate.js"
  "$LOGIC_DIR/war_const.js"
  "$LOGIC_DIR/war_routes.js"
  "$LOGIC_DIR/war_util.js"
  "$LOGIC_DIR/war_economy.js"
  "$LOGIC_DIR/war_domestic.js"
  "$LOGIC_DIR/war_combat.js"
  "$LOGIC_DIR/war_conquest.js"
  "$LOGIC_DIR/war_battle_step.js"
  "$LOGIC_DIR/war_army_recall.js"
  "$LOGIC_DIR/war_scout_warning.js"
  "$LOGIC_DIR/war_armies.js"
  "$LOGIC_DIR/war_reports.js"
  "$LOGIC_DIR/diplomacy.js"
  "$LOGIC_DIR/directive_score.js"
  "$LOGIC_DIR/directive_engine.js"
  "$LOGIC_DIR/command_preview.js"
  "$LOGIC_DIR/state_view_4a.js"
  "$LOGIC_DIR/turn_engine.js"
  "$LOGIC_DIR/session_helpers.js"
  "$LOGIC_DIR/session_turn.js"
  "$LOGIC_DIR/session_court.js"
  "$LOGIC_DIR/session_state.js"
  "$LOGIC_DIR/map_view.js"
  "$LOGIC_DIR/map_labels_geom.js"
  "$LOGIC_DIR/map_plates.js"
  "$LOGIC_DIR/map_geom.js"
  "$LOGIC_DIR/serialize_fast.js"
  "$LOGIC_DIR/exp4ap_const.js"
  "$LOGIC_DIR/memorial_templates_a.js"
  "$LOGIC_DIR/memorial_templates_b.js"
  "$LOGIC_DIR/memorial_select.js"
  "$LOGIC_DIR/memorial_engine.js"
  "$LOGIC_DIR/memorial_resolve.js"
  "$LOGIC_DIR/event_rank.js"
  "$LOGIC_DIR/character_tags.js"
  "$LOGIC_DIR/relations_graph.js"
  "$LOGIC_DIR/turn_engine_helpers.js"
  "$LOGIC_DIR/session_4ap.js"
  "$LOGIC_DIR/exp4app_const.js"
  "$LOGIC_DIR/audience_templates.js"
  "$LOGIC_DIR/audience_resolve.js"
  "$LOGIC_DIR/audience_engine.js"
  "$LOGIC_DIR/audience_session.js"
  "$LOGIC_DIR/relations_columns.js"
  "$LOGIC_DIR/diplomacy_rebel.js"
  "$LOGIC_DIR/diplomacy_call_ally.js"
  "$LOGIC_DIR/diplomacy_cards.js"
  "$LOGIC_DIR/assault_intel.js"
  "$LOGIC_DIR/assault_sim.js"
  "$LOGIC_DIR/assault_estimate.js"
  "$LOGIC_DIR/assault_general_eval.js"
  "$LOGIC_DIR/assault_recommend.js"
  "$LOGIC_DIR/exp4b15c_const.js"
  "$LOGIC_DIR/diplomacy_peace.js"
  "$LOGIC_DIR/war_loot_report.js"
  "$LOGIC_DIR/court_rebel_est.js"
  "$LOGIC_DIR/coalition_const.js"
  "$LOGIC_DIR/coalition_engine.js"
  "$LOGIC_DIR/coalition_view.js"
  "$LOGIC_DIR/pressure_const.js"
  "$LOGIC_DIR/pressure_covet.js"
  "$LOGIC_DIR/pressure_ultimatum.js"
  "$LOGIC_DIR/pressure_engine.js"
  "$LOGIC_DIR/pressure_view.js"
  "$LOGIC_DIR/negotiation_const.js" "$LOGIC_DIR/negotiation_templates.js" "$LOGIC_DIR/negotiation_resolve.js"
  "$LOGIC_DIR/negotiation_engine.js" "$LOGIC_DIR/negotiation_view.js" "$LOGIC_DIR/session_4app.js"
  "$LOGIC_DIR/summit_const.js" "$LOGIC_DIR/summit_templates.js" "$LOGIC_DIR/summit_engine.js" "$LOGIC_DIR/summit_step.js"
  "$LOGIC_DIR/summit_dark_deal.js" "$LOGIC_DIR/summit_resolve.js" "$LOGIC_DIR/summit_view.js" "$LOGIC_DIR/court_debate_const.js"
  "$LOGIC_DIR/court_debate_templates.js" "$LOGIC_DIR/court_debate_engine.js" "$LOGIC_DIR/court_debate_step.js" "$LOGIC_DIR/court_debate_resolve.js"
)
for f in "${S3_TARGETS[@]}"; do
  [ -f "$f" ] || continue
  H="$(grep -nE 'Math\.random|Date\.now|new[[:space:]]+Date|performance\.now|\bDate\b' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S3_HITS="${S3_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S3" "世界生成與檢查器非決定性來源掃描" "$S3_HITS"

# 額外確認 /logic 中 Date 只出現在白名單檔案（storage_interface.js、ai_client.js）
DATE_WHITE_HITS=""
for f in "$LOGIC_DIR"/*.js; do
  case "$f" in
    "$LOGIC_DIR/storage_interface.js"|"$LOGIC_DIR/ai_client.js") continue ;;
  esac
  H="$(grep -nE '\bDate\b' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      DATE_WHITE_HITS="${DATE_WHITE_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S3-Date白名單" "/logic 非白名單檔案之 Date 使用掃描" "$DATE_WHITE_HITS"

# S4：檢查器原始檔（balance_metrics.js, balance_country.js, balance_check.js）除 0、1、-1 外不得出現任何數字字面值
S4_HITS=""
S4_TARGETS=(
  "$LOGIC_DIR/balance_travel.js"
  "$LOGIC_DIR/balance_metrics.js"
  "$LOGIC_DIR/balance_public.js"
  "$LOGIC_DIR/balance_paths.js"
  "$LOGIC_DIR/balance_country.js"
  "$LOGIC_DIR/balance_check.js"
)
for f in "${S4_TARGETS[@]}"; do
  [ -f "$f" ] || continue
  STRIPPED="$(strip_js_comments_and_strings "$f")"
  # 抓出除 0、1、-1 以外的數字字面值（例如 2、0.5、1.0、10、-2）
  # 先將開頭行號前綴拆開，再針對程式碼區段檢查所有數字標記
  while IFS= read -r sline; do
    lno="${sline%%:*}"
    code="${sline#*:}"
    # 移除允許的 0、1、-1（須為獨立 token，前後不可是字母數字底線或小數點）
    # 改用直接找出所有獨立數字 token，過濾掉純 0、1、-1
    tokens="$(printf "%s\n" "$code" | grep -oE '(^|[^A-Za-z0-9_$.])-?[0-9]+(\.[0-9]+)?' || true)"
    if [ -n "$tokens" ]; then
      while IFS= read -r tok; do
        # 去掉前導非數字/負號字元
        num="$(printf "%s" "$tok" | grep -oE -- '-?[0-9]+(\.[0-9]+)?$' || true)"
        if [ -n "$num" ] && [ "$num" != "0" ] && [ "$num" != "1" ] && [ "$num" != "-1" ]; then
          S4_HITS="${S4_HITS}  ${f#$ROOT_DIR/}:$lno -> 發現非允許數字字面值「$num」：$code"$'\n'
        fi
      done <<< "$tokens"
    fi
  done <<< "$STRIPPED"
done
print_section_result "S4" "檢查器原始檔數字字面值掃描（僅允許 0, 1, -1）" "$S4_HITS"

# S5：/logic 全部不可出現 import / export / require(
S5_HITS=""
for f in "$LOGIC_DIR"/*.js; do
  H="$(grep -nE '(^|[^A-Za-z0-9_$])(import|export)[[:space:]]|require\(' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S5_HITS="${S5_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S5" "/logic ES module / CommonJS 禁止掃描" "$S5_HITS"

# S6：/logic 中 localStorage 只能出現在 storage_local.js 與 ai_client.js
S6_HITS=""
for f in "$LOGIC_DIR"/*.js; do
  case "$f" in
    "$LOGIC_DIR/storage_local.js"|"$LOGIC_DIR/ai_client.js") continue ;;
  esac
  H="$(grep -nE 'localStorage' "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S6_HITS="${S6_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S6" "/logic localStorage 白名單限制掃描" "$S6_HITS"

# S7：ui/map_*.js 與 logic/map_geom.js、logic/map_labels_geom.js 不可出現任何第一／三／四階段真相專用鍵
S7_HITS=""
S7_KEYS='truth|troops|foodStock|foodYield|population|expansionist|expansionTargetId|expansionTargets|feuds|effective|sincere|sincereSuzerain|secretCollusion|annexAmbition|loyalty|ambitionLevel|hiddenMotives|internalRisks|severity|secretTokens|defense|ability|ambition|integrity|troopShare|grievance|ties|foreignTie|trueArchetype|rebelPressure|trueIdentity|isLie|distortionType|beneficiaryId|trueMotive|isAccurate|isFalseAccusation|isTruthful|nodeDefenses|treasury|morale|publicOrder|credit|personality|directives|directiveHistory|supplyMonths|commandingArmyId|trueCasualties|trueOutcome|prestigeShare|warReports|fieldShareGain|hiddenMotive|hiddenBeneficiaryId|isSchemerVariant|schemerEffect|secretDelayedSpec|isTrueSpy|isFalseCharge'
for f in "$ROOT_DIR"/ui/map_*.js "$LOGIC_DIR/map_geom.js" "$LOGIC_DIR/map_labels_geom.js" "$LOGIC_DIR/map_plates.js"; do
  [ -f "$f" ] || continue
  H="$(grep -nE "\b(${S7_KEYS})\b" "$f" || true)"
  if [ -n "$H" ]; then
    while IFS= read -r hline; do
      S7_HITS="${S7_HITS}  ${f#$ROOT_DIR/}:$hline"$'\n'
    done <<< "$H"
  fi
done
print_section_result "S7" "地圖模組（ui/map_*.js、logic/map_geom.js）真相專用鍵掃描" "$S7_HITS"

echo "----------------------------------------"
if [ $TOTAL_FAIL -eq 0 ]; then
  echo "掃描總結：全部通過（0 項失敗）"
  exit 0
else
  echo "掃描總結：共 $TOTAL_FAIL 項檢查失敗"
  exit 1
fi
