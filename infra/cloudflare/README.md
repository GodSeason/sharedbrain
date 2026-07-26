# Cloudflare Tunnel

1. Create a named tunnel in Cloudflare Zero Trust.
2. Route a hostname such as `brain.example.com` to `http://gateway:8787`.
3. Store the tunnel token in Google Secret Manager as
   `CLOUDFLARE_TUNNEL_TOKEN`.
4. Do not open port 8787 in the Google Cloud firewall.
5. Add Access policies for the team and service-token policies for GitHub
   webhooks or machine clients.

