#!/bin/sh
set -eu
umask 077
cd /opt/vanishr
test "$(id -u)" = 0
test -f cloud-config.json
hostname=$(jq -er '.hostname' cloud-config.json)
email=$(jq -er '.notificationEmail' cloud-config.json)
printf '%s' "$hostname" | grep -Eq '^[a-z0-9.-]+\.cloudapp\.azure\.com$'
printf '%s' "$email" | grep -Eq '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
test "$(wc -l < /proc/swaps)" -eq 1
# Ubuntu's crash reporter re-enables dumps of privileged processes at every boot, and they could hold secrets.
if systemctl is-enabled --quiet apport.service 2>/dev/null; then systemctl disable --now --quiet apport.service; fi
sysctl -q -w fs.suid_dumpable=0
test "$(cat /proc/sys/fs/suid_dumpable)" -eq 0
mkdir -p .secrets
chmod 700 .secrets

renew_certificates=
if [ ! -f .secrets/local.env ]; then
    if [ -f .secrets/ca.key ] || [ -f .secrets/relay.p12 ]; then
        printf '%s\n' 'Incomplete private configuration exists; refusing to overwrite it.' >&2
        exit 1
    fi
    openssl rand -base64 32 > .secrets/tls-password
    openssl rand -base64 32 > .secrets/redis-password
    openssl rand -base64 32 > .secrets/postgres-password
    redis_password=$(cat .secrets/redis-password)
    database_password=$(cat .secrets/postgres-password)
    tls_password=$(cat .secrets/tls-password)
    printf 'bind 0.0.0.0\nport 0\ntls-port 6379\ntls-cert-file /tls/redis.crt\ntls-key-file /tls/redis.key\ntls-ca-cert-file /tls/ca.crt\ntls-auth-clients no\nrequirepass %s\nsave ""\nappendonly no\nmaxmemory 24mb\nmaxmemory-policy noeviction\nslowlog-log-slower-than -1\nslowlog-max-len 0\ndir /data\nloglevel warning\n' "$redis_password" > .secrets/redis.conf
    printf 'PORT=8443\nDATABASE_PASSWORD=%s\nREDIS_PASSWORD=%s\nTLS_KEYSTORE_PASSWORD=%s\nFCM_ENABLED=false\nVANISHR_HOSTNAME=%s\nVANISHR_CERT_EMAIL=%s\n' \
        "$database_password" "$redis_password" "$tls_password" "$hostname" "$email" > .secrets/local.env
    chmod 644 .secrets/redis.conf
    rm -f .secrets/*-password
    unset redis_password database_password tls_password
    renew_certificates=1
elif ! openssl x509 -checkend $((400 * 86400)) -noout -in .secrets/redis.crt >/dev/null; then
    renew_certificates=1
fi

# Internal certificates between the relay, Redis and PostgreSQL, valid ten years so the server needs no yearly upkeep.
# The CA key is deleted after signing, so renewing replaces the whole internal set.
if [ -n "$renew_certificates" ]; then
    sed -n 's/^TLS_KEYSTORE_PASSWORD=//p' .secrets/local.env > .secrets/tls-password
    openssl req -x509 -newkey rsa:3072 -nodes -days 3650 -subj '/CN=Vanishr Internal CA' \
        -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
        -keyout .secrets/ca.key -out .secrets/ca.crt >/dev/null 2>&1
    for service in relay redis postgres; do
        openssl req -new -newkey rsa:3072 -nodes -subj "/CN=$service" \
            -keyout ".secrets/$service.key" -out ".secrets/$service.csr" >/dev/null 2>&1
        printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:%s,DNS:localhost,IP:127.0.0.1\n' "$service" > ".secrets/$service.ext"
        openssl x509 -req -in ".secrets/$service.csr" -CA .secrets/ca.crt -CAkey .secrets/ca.key \
            -CAcreateserial -days 3650 -sha256 -extfile ".secrets/$service.ext" -out ".secrets/$service.crt" >/dev/null 2>&1
    done
    openssl pkcs12 -export -name relay -inkey .secrets/relay.key -in .secrets/relay.crt \
        -certfile .secrets/ca.crt -out .secrets/relay.p12 -passout file:.secrets/tls-password >/dev/null 2>&1
    chmod 644 .secrets/ca.crt .secrets/redis.crt .secrets/redis.key .secrets/postgres.crt .secrets/postgres.key .secrets/relay.p12
    rm -f .secrets/ca.key .secrets/ca.srl .secrets/relay.key .secrets/relay.crt .secrets/*.csr .secrets/*.ext .secrets/tls-password
fi

mkdir -p .secrets/caddy-data
chown 10002:10002 .secrets/caddy-data
chmod 700 .secrets/caddy-data
set -- --env-file .secrets/local.env
if [ -e .secrets/google.env ] || [ -e .secrets/firebase/fcm-sender.json ]; then
    test -f .secrets/google.env
    test -f .secrets/firebase/fcm-sender.json
    test "$(stat -c '%u:%g:%a' .secrets/google.env)" = '0:0:600'
    test "$(stat -c '%u:%g:%a' .secrets/firebase/fcm-sender.json)" = '10001:10001:400'
    set -- "$@" --env-file .secrets/google.env
fi
set -- "$@" -f infra/compose.yml -f infra/compose.low-memory.yml -f infra/azure/compose.public.yml
if [ -f .secrets/google.env ]; then
    set -- "$@" -f infra/compose.google.yml
fi
wait_seconds=240
# Written by infra/postgres-postgis/migrate.sh. Once the database lives in the PostGIS volume, this overlay must always be last.
if [ -f .secrets/irl-enabled ]; then
    test "$(stat -c '%u:%g:%a' .secrets/ota/private-key.pem)" = '10001:10001:400'
    set -- "$@" -f infra/compose.irl.yml
    # The first start loads the places for every city before the relay reports healthy, which is slow on a small burstable VM.
    wait_seconds=900
fi
docker compose "$@" config --quiet

# Installed before the containers start, so a slow or failed start cannot skip them. The host has systemd timers, not cron.
# Nightly database dump kept for a week, so a bad change can be undone.
mkdir -p backups
chmod 700 backups
cat > /usr/local/sbin/vanishr-db-backup <<'EOF'
#!/bin/sh
set -eu
umask 077
database=$(docker ps -q --filter label=com.docker.compose.service=postgres | head -n 1)
[ -n "$database" ] || { printf '%s\n' 'No running database to back up.' >&2; exit 1; }
dump=/opt/vanishr/backups/db-$(date +%F-%H%M%S).dump
docker exec "$database" pg_dump -U vanishr -d vanishr --format=custom > "$dump.part"
test -s "$dump.part"
mv "$dump.part" "$dump"
find /opt/vanishr/backups -name 'db-*.dump*' -mtime +6 -delete
EOF
chmod 755 /usr/local/sbin/vanishr-db-backup
cat > /etc/systemd/system/vanishr-db-backup.service <<'EOF'
[Unit]
Description=Database dump
Requires=docker.service
After=docker.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/vanishr-db-backup
EOF
cat > /etc/systemd/system/vanishr-db-backup.timer <<'EOF'
[Unit]
Description=Nightly database dump
[Timer]
OnCalendar=*-*-* 21:30:00 UTC
RandomizedDelaySec=15min
Persistent=true
[Install]
WantedBy=timers.target
EOF
# Docker restarts a crashed relay but not a hung one that stops answering; restart it when its health check keeps failing.
cat > /etc/systemd/system/vanishr-relay-watchdog.service <<'EOF'
[Unit]
Description=Restart the relay if it stops answering
Requires=docker.service
After=docker.service
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'docker ps -q --filter label=com.docker.compose.service=relay --filter health=unhealthy | xargs -r docker restart'
EOF
cat > /etc/systemd/system/vanishr-relay-watchdog.timer <<'EOF'
[Unit]
Description=Check the relay every five minutes
[Timer]
OnBootSec=5min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
EOF
chmod 644 /etc/systemd/system/vanishr-*.service /etc/systemd/system/vanishr-*.timer
systemctl daemon-reload
systemctl enable --now vanishr-db-backup.timer vanishr-relay-watchdog.timer

# The unprivileged relay reads the shipped public data (places, suggestions, photos); unpacking under umask 077 hides its folders.
[ ! -d data ] || chmod -R a+rX data
# Running containers only read new certificates when recreated.
docker compose "$@" up --build --wait --wait-timeout "$wait_seconds" ${renew_certificates:+--force-recreate}
docker compose "$@" ps --format '{{.Service}} {{.State}} {{.Health}}'
printf 'Public relay configured: https://%s\n' "$hostname"