# GitHub setup

Create a dedicated GitHub organization, then create a private GitHub App using
`app-manifest.json`. Install it only on repositories managed by SharedBrain.

Recommended repositories:

- `shared-brain`: sanitized reusable knowledge and platform code.
- one private context repository per project;
- existing source repositories remain independent.

The local SharedBrain workspace aggregates only repositories explicitly
authorized by the user. Repository boundaries enforce project access; sparse
checkout alone is not a security boundary.
