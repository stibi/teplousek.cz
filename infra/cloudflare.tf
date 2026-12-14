# The teplousek.cz zone on Cloudflare. The zone itself is added by hand and only looked up
# here, so Terraform can never delete it. The registrar and the nameserver delegation live
# outside Cloudflare. The Worker, its custom domain (and that domain's DNS record) belong
# to wrangler (wrangler.jsonc), not to Terraform. Access to the site before launch is the
# Worker's job too (worker/gate.ts).

locals {
  zone_name = "teplousek.cz"
  zone_id   = data.cloudflare_zone.site.id

  # Zone settings with a plain value. HSTS (security_header) is an object, below.
  zone_settings = {
    always_use_https = "on"
    min_tls_version  = "1.2"
    tls_1_3          = "on"
  }

  # The domain sends and receives no mail. These records say so, so nobody can send mail
  # in its name: a null MX, an SPF that allows no sender, and a DMARC policy that rejects.
  # TXT contents are quoted, as Cloudflare recommends.
  no_mail_records = {
    null_mx = {
      type     = "MX"
      name     = local.zone_name
      content  = "."
      priority = 0
    }
    spf = {
      type    = "TXT"
      name    = local.zone_name
      content = "\"v=spf1 -all\""
    }
    dmarc = {
      type    = "TXT"
      name    = "_dmarc.${local.zone_name}"
      content = "\"v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s\""
    }
  }
}

data "cloudflare_zone" "site" {
  filter = {
    name    = local.zone_name
    account = { id = var.cloudflare_account_id }
  }
}

# --- TLS and HTTPS --------------------------------------------------------------------

resource "cloudflare_zone_setting" "site" {
  for_each = local.zone_settings

  zone_id    = local.zone_id
  setting_id = each.key
  value      = each.value
}

# HSTS: six months, subdomains included, not preloaded (preload is hard to undo).
resource "cloudflare_zone_setting" "hsts" {
  zone_id    = local.zone_id
  setting_id = "security_header"
  value = {
    strict_transport_security = {
      enabled            = true
      max_age            = 15552000
      include_subdomains = true
      preload            = false
      nosniff            = false
    }
  }
}

# Signs the zone. The DS record has to reach the .cz registry separately (README.md,
# Bootstrap, DNSSEC). Until it does, Cloudflare reports DNSSEC as pending and resolvers
# don't validate; nothing breaks.
resource "cloudflare_zone_dnssec" "site" {
  zone_id = local.zone_id
  status  = "active"
}

# --- www redirect -----------------------------------------------------------------------

# www only exists to be redirected: the redirect rule acts on proxied traffic only, and
# 100:: is a placeholder origin that is never reached.
resource "cloudflare_dns_record" "www" {
  zone_id = local.zone_id
  name    = "www.${local.zone_name}"
  type    = "AAAA"
  content = "100::"
  proxied = true
  ttl     = 1
}

# The zone's single-redirect ruleset (one per zone and phase). www → apex with a 301,
# keeping the path and the query string (so a shared link with an access key survives).
resource "cloudflare_ruleset" "redirects" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_request_dynamic_redirect"

  rules = [
    {
      description = "www to apex"
      expression  = "(http.request.full_uri wildcard r\"https://www.${local.zone_name}/*\")"
      action      = "redirect"
      action_parameters = {
        from_value = {
          status_code           = 301
          preserve_query_string = true
          target_url = {
            expression = "wildcard_replace(http.request.full_uri, r\"https://www.${local.zone_name}/*\", r\"https://${local.zone_name}/$${1}\")"
          }
        }
      }
    },
  ]
}

# --- No mail ----------------------------------------------------------------------------

resource "cloudflare_dns_record" "no_mail" {
  for_each = local.no_mail_records

  zone_id  = local.zone_id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  priority = try(each.value.priority, null)
  proxied  = false
  ttl      = 1
}

# --- Analytics ------------------------------------------------------------------------

# Cloudflare Web Analytics: page views and visits without cookies. Cloudflare adds the
# measuring script to the pages itself (auto_install), so the site's code has no part in
# it. Visitors from the EU are measured too (lite = false): the audience is Czech.
# The numbers are in the dashboard: Analytics & Logs → Web Analytics.
resource "cloudflare_web_analytics_site" "site" {
  account_id   = var.cloudflare_account_id
  zone_tag     = local.zone_id
  auto_install = true
  lite         = false
}
