#!/usr/bin/env bash
# Návštěvnost z Workers Analytics Engine (počítá brána, worker/stats.ts).
#
#   scripts/stats.sh [dní]        výchozí 7, nejvýš 90 (Analytics Engine drží data 3 měsíce)
#
# Potřebuje CLOUDFLARE_ACCOUNT_ID a CLOUDFLARE_STATS_TOKEN (token jen pro čtení: Account →
# Account Analytics → Read; infra/README.md, Návštěvnost). Roboti se nepočítají.
set -euo pipefail

days="${1:-7}"
if ! [[ "$days" =~ ^[0-9]+$ ]] || (( days < 1 || days > 90 )); then
  echo "Počet dní: 1–90" >&2
  exit 2
fi
: "${CLOUDFLARE_ACCOUNT_ID:?Chybí CLOUDFLARE_ACCOUNT_ID}"
: "${CLOUDFLARE_STATS_TOKEN:?Chybí CLOUDFLARE_STATS_TOKEN}"

where="timestamp > NOW() - INTERVAL '${days}' DAY AND blob4 != 'bot'"

query() {
  local title="$1" header="$2" sql="$3"
  printf '\n== %s ==\n' "$title"
  {
    printf '%s\n' "$header"
    curl -sS --fail-with-body \
      "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/analytics_engine/sql" \
      -H "Authorization: Bearer ${CLOUDFLARE_STATS_TOKEN}" \
      --data-binary "${sql} FORMAT TabSeparated"
  } | column -t -s $'\t'
}

echo "Posledních ${days} dní (bez robotů); počty jsou zobrazení, ne lidé."

query "Po dnech" "den	událost	počet" "
  SELECT toStartOfDay(timestamp) AS day, blob1 AS event, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where}
  GROUP BY day, event ORDER BY day, event"

query "Stránky" "stránka	zobrazení" "
  SELECT blob2 AS path, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 = 'page'
  GROUP BY path ORDER BY n DESC LIMIT 20"

query "Upozornění o zkušebním provozu" "událost	počet" "
  SELECT blob1 AS event, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 IN ('consent_shown', 'consent_accepted', 'locked')
  GROUP BY event ORDER BY event"

query "Zařízení" "zařízení	zobrazení" "
  SELECT blob4 AS device, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 = 'page'
  GROUP BY device ORDER BY n DESC"

query "Odkud přišli" "zdroj	počet" "
  SELECT blob5 AS source, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob5 != ''
  GROUP BY source ORDER BY n DESC LIMIT 15"

query "Co lidé dělají" "událost	údaj	údaj	počet" "
  SELECT blob6 AS action, blob7 AS d1, blob8 AS d2, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 = 'ui' AND blob6 != 'js_error'
  GROUP BY action, d1, d2 ORDER BY action, n DESC LIMIT 60"

query "Chyby v prohlížeči" "druh	soubor	řádek	stránka	počet" "
  SELECT blob7 AS type, blob8 AS file, blob9 AS line, blob2 AS page, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 = 'ui' AND blob6 = 'js_error'
  GROUP BY type, file, line, page ORDER BY n DESC LIMIT 20"

query "Země" "země	zobrazení" "
  SELECT blob3 AS country, SUM(_sample_interval) AS n
  FROM teplousek_stats WHERE ${where} AND blob1 = 'page'
  GROUP BY country ORDER BY n DESC LIMIT 10"
