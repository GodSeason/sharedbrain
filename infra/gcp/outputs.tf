output "instance_name" {
  value = google_compute_instance.sharedbrain.name
}

output "instance_external_ip" {
  value = google_compute_instance.sharedbrain.network_interface[0].access_config[0].nat_ip
}

output "runtime_service_account" {
  value = google_service_account.sharedbrain.email
}

output "runtime_secret" {
  value = google_secret_manager_secret.runtime_env.secret_id
}

