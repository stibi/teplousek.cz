variable "cloudflare_account_id" {
  description = "Cloudflare account that holds the teplousek.cz zone (TF_VAR_cloudflare_account_id)."
  type        = string
  # Kept out of plan output: plans are posted on pull requests of a public repository.
  sensitive = true
}
