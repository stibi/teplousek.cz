output "zone_id" {
  description = "The teplousek.cz zone."
  value       = local.zone_id
}

output "dnssec_ds_record" {
  description = "The DS record, for the registrar (README.md, Bootstrap, DNSSEC)."
  value       = cloudflare_zone_dnssec.site.ds
}
