resource "google_service_account" "sharedbrain" {
  account_id   = "sharedbrain-runtime"
  display_name = "SharedBrain runtime"
}

resource "google_project_service" "services" {
  for_each = toset([
    "compute.googleapis.com",
    "secretmanager.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com"
  ])
  service = each.value
  disable_on_destroy = false
}

resource "google_secret_manager_secret" "runtime_env" {
  secret_id = "sharedbrain-runtime-env"
  replication {
    auto {}
  }
  depends_on = [google_project_service.services]
}

resource "google_secret_manager_secret_iam_member" "runtime_access" {
  secret_id = google_secret_manager_secret.runtime_env.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.sharedbrain.email}"
}

resource "google_compute_firewall" "ssh" {
  name    = "sharedbrain-ssh"
  network = "default"
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
  source_ranges = [var.admin_ssh_cidr]
  target_tags   = ["sharedbrain"]
}

resource "google_compute_instance" "sharedbrain" {
  name         = "sharedbrain"
  machine_type = var.machine_type
  zone         = var.zone
  tags         = ["sharedbrain"]

  boot_disk {
    initialize_params {
      image = "projects/debian-cloud/global/images/family/debian-12"
      size  = 80
      type  = "pd-balanced"
    }
  }

  network_interface {
    network = "default"
    access_config {}
  }

  service_account {
    email = google_service_account.sharedbrain.email
    scopes = ["cloud-platform"]
  }

  metadata = {
    enable-oslogin = "TRUE"
    startup-script = templatefile("${path.module}/startup.sh.tftpl", {
      project_id     = var.project_id
      repository_url = var.repository_url
    })
  }

  depends_on = [
    google_project_service.services,
    google_secret_manager_secret_iam_member.runtime_access
  ]
}

