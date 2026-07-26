variable "project_id" {
  type        = string
  description = "Google Cloud project id."
}

variable "region" {
  type    = string
  default = "southamerica-east1"
}

variable "zone" {
  type    = string
  default = "southamerica-east1-b"
}

variable "machine_type" {
  type    = string
  default = "e2-standard-4"
}

variable "repository_url" {
  type        = string
  description = "Private Git repository cloned by the deployment workflow."
}

variable "admin_ssh_cidr" {
  type        = string
  description = "Single trusted CIDR for SSH, for example 203.0.113.10/32."
}

