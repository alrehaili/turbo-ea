"""Read-only metadata catalog integration (OpenMetadata first).

Layout: ``egress`` (operator origin allowlist, address checks), ``errors``
(one error taxonomy), ``normalized`` (the source-neutral physical contract),
``scope`` (FQN parsing and the scope allowlist), ``projection`` (normalized
tables -> the one graph contract the explorer renders), ``cursor`` (signed
paging cursors), ``service`` (orchestration, bounded), and the provider in
``openmetadata/`` (client + adapter).
"""
